// Command fork-issue-host is the Chrome Native Messaging host for
// GitHub Fork & Issue. It reads length-prefixed JSON on stdin and writes
// length-prefixed JSON on stdout. Diagnostics go to stderr.
package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/tonbiattack/github-fork-issue/native-host/internal/clone"
)

// version is overridden at build time with -ldflags "-X main.version=...".
var version = "dev"

const (
	maxMessageBytes = 1 << 20
	cloneTimeout    = 10 * time.Minute
	progressEvery   = 10 * time.Second
	heartbeatEvery  = 15 * time.Second
)

type request struct {
	ID      string `json:"id"`
	Command string `json:"command"`
	URL     string `json:"url"`
	Root    string `json:"root"`
}

type response struct {
	ID        string `json:"id,omitempty"`
	OK        bool   `json:"ok"`
	Error     string `json:"error,omitempty"`
	Path      string `json:"path,omitempty"`
	Version   string `json:"version,omitempty"`
	Progress  string `json:"progress,omitempty"`
	Heartbeat bool   `json:"heartbeat,omitempty"`
}

type server struct {
	mu      sync.Mutex
	out     io.Writer
	version string
}

func main() {
	selftest := flag.Bool("selftest", false, "print the version and exit")
	flag.Parse()
	if *selftest {
		fmt.Println(version)
		return
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	s := &server{out: os.Stdout, version: version}
	if err := s.serve(ctx, os.Stdin); err != nil && !errors.Is(err, io.EOF) {
		fmt.Fprintf(os.Stderr, "host: %v\n", err)
		os.Exit(1)
	}
}

func (s *server) serve(ctx context.Context, stdin io.Reader) error {
	for {
		payload, err := readMessage(stdin)
		if err != nil {
			if errors.Is(err, io.EOF) {
				return nil
			}
			return err
		}
		var req request
		if err := json.Unmarshal(payload, &req); err != nil {
			if err := s.send(response{OK: false, Error: "リクエストを解析できません"}); err != nil {
				return err
			}
			continue
		}
		if err := s.handle(ctx, req); err != nil {
			return err
		}
	}
}

func (s *server) handle(parent context.Context, req request) error {
	switch req.Command {
	case "ping":
		return s.send(response{ID: req.ID, OK: true, Version: s.version})
	case "clone":
		return s.clone(parent, req)
	default:
		return s.send(response{
			ID:    req.ID,
			OK:    false,
			Error: fmt.Sprintf("未対応のコマンドです: %q", req.Command),
		})
	}
}

func (s *server) clone(parent context.Context, req request) error {
	if err := s.send(response{ID: req.ID, Progress: "clone を開始しています…"}); err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(parent, cloneTimeout)
	defer cancel()

	// A ticker keeps the service worker alive and gives the popup a sign of
	// life while git is silent. Progress is best-effort: a write failure only
	// stops the ticker, not the clone itself.
	stop := make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		progress := time.NewTicker(progressEvery)
		heartbeat := time.NewTicker(heartbeatEvery)
		defer progress.Stop()
		defer heartbeat.Stop()
		start := time.Now()
		for {
			select {
			case <-stop:
				return
			case <-ctx.Done():
				return
			case <-heartbeat.C:
				_ = s.send(response{ID: req.ID, Heartbeat: true})
			case <-progress.C:
				elapsed := int(time.Since(start).Seconds())
				if err := s.send(response{
					ID:       req.ID,
					Progress: fmt.Sprintf("clone を実行中です… (%d秒)", elapsed),
				}); err != nil {
					return
				}
			}
		}
	}()

	path, err := clone.Run(ctx, clone.Request{URL: req.URL, Root: req.Root}, os.Stderr)
	close(stop)
	wg.Wait()

	if err != nil {
		return s.send(response{ID: req.ID, OK: false, Error: err.Error()})
	}
	return s.send(response{ID: req.ID, OK: true, Path: path})
}

func (s *server) send(msg response) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return writeMessage(s.out, msg)
}

func readMessage(r io.Reader) ([]byte, error) {
	var length uint32
	if err := binary.Read(r, binary.LittleEndian, &length); err != nil {
		return nil, err
	}
	if length == 0 || length > maxMessageBytes {
		return nil, fmt.Errorf("メッセージ長が不正です: %d", length)
	}
	payload := make([]byte, length)
	if _, err := io.ReadFull(r, payload); err != nil {
		return nil, err
	}
	return payload, nil
}

func writeMessage(w io.Writer, msg response) error {
	payload, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	var length [4]byte
	binary.LittleEndian.PutUint32(length[:], uint32(len(payload)))
	if _, err := w.Write(length[:]); err != nil {
		return err
	}
	_, err = w.Write(payload)
	return err
}
