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
	"syscall"
	"time"

	"github.com/tonbiattack/github-fork-issue/native-host/internal/clone"
)

// version is overridden at build time with -ldflags "-X main.version=...".
var version = "dev"

const (
	maxMessageBytes = 1 << 20
	cloneTimeout    = 10 * time.Minute
)

type request struct {
	ID      string `json:"id"`
	Command string `json:"command"`
	URL     string `json:"url"`
	Root    string `json:"root"`
}

type response struct {
	ID      string `json:"id,omitempty"`
	OK      bool   `json:"ok"`
	Error   string `json:"error,omitempty"`
	Path    string `json:"path,omitempty"`
	Version string `json:"version,omitempty"`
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

	if err := serve(ctx, os.Stdin, os.Stdout); err != nil && !errors.Is(err, io.EOF) {
		fmt.Fprintf(os.Stderr, "host: %v\n", err)
		os.Exit(1)
	}
}

func serve(ctx context.Context, stdin io.Reader, stdout io.Writer) error {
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
			if writeErr := writeMessage(stdout, response{OK: false, Error: "リクエストを解析できません"}); writeErr != nil {
				return writeErr
			}
			continue
		}
		if err := writeMessage(stdout, handle(ctx, req)); err != nil {
			return err
		}
	}
}

func handle(parent context.Context, req request) response {
	switch req.Command {
	case "ping":
		return response{ID: req.ID, OK: true, Version: version}
	case "clone":
		ctx, cancel := context.WithTimeout(parent, cloneTimeout)
		defer cancel()
		path, err := clone.Run(ctx, clone.Request{URL: req.URL, Root: req.Root}, os.Stderr)
		if err != nil {
			return response{ID: req.ID, OK: false, Error: err.Error()}
		}
		return response{ID: req.ID, OK: true, Path: path}
	default:
		return response{ID: req.ID, OK: false, Error: fmt.Sprintf("未対応のコマンドです: %q", req.Command)}
	}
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
