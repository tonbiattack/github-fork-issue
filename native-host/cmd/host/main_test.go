package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"strings"
	"testing"
)

func frame(t *testing.T, value any) []byte {
	t.Helper()
	payload, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	out := make([]byte, 4+len(payload))
	binary.LittleEndian.PutUint32(out[:4], uint32(len(payload)))
	copy(out[4:], payload)
	return out
}

func responses(t *testing.T, out []byte) []response {
	t.Helper()
	var result []response
	for len(out) > 0 {
		if len(out) < 4 {
			t.Fatalf("truncated frame: %d bytes", len(out))
		}
		n := int(binary.LittleEndian.Uint32(out[:4]))
		if n <= 0 || len(out) < 4+n {
			t.Fatalf("bad frame length %d (remaining %d)", n, len(out))
		}
		var resp response
		if err := json.Unmarshal(out[4:4+n], &resp); err != nil {
			t.Fatal(err)
		}
		result = append(result, resp)
		out = out[4+n:]
	}
	return result
}

func runServe(t *testing.T, values ...any) []response {
	t.Helper()
	var input []byte
	for _, value := range values {
		input = append(input, frame(t, value)...)
	}
	var stdout bytes.Buffer
	s := &server{out: &stdout, version: version}
	if err := s.serve(context.Background(), bytes.NewReader(input)); err != nil {
		t.Fatal(err)
	}
	return responses(t, stdout.Bytes())
}

func TestServePingThenUnknownOnOnePort(t *testing.T) {
	got := runServe(t,
		request{ID: "1", Command: "ping"},
		request{ID: "2", Command: "rm"},
	)
	if len(got) != 2 {
		t.Fatalf("got %d responses: %+v", len(got), got)
	}
	if !got[0].OK || got[0].ID != "1" || got[0].Version != version {
		t.Fatalf("unexpected ping response: %+v", got[0])
	}
	if got[1].OK || got[1].ID != "2" || got[1].Error == "" {
		t.Fatalf("unexpected unknown-command response: %+v", got[1])
	}
}

func TestServeCloneSendsProgressBeforeValidationError(t *testing.T) {
	req := request{ID: "3", Command: "clone", URL: "https://example.com/a/b", Root: t.TempDir()}
	got := runServe(t, req)
	if len(got) != 2 {
		t.Fatalf("got %d responses: %+v", len(got), got)
	}
	if got[0].Progress == "" || got[0].OK {
		t.Fatalf("expected a progress frame first: %+v", got[0])
	}
	if got[1].OK || !strings.Contains(got[1].Error, "github.com") {
		t.Fatalf("unexpected error response: %+v", got[1])
	}
}

func TestServeRejectsOversizedFrame(t *testing.T) {
	var header [4]byte
	binary.LittleEndian.PutUint32(header[:], maxMessageBytes+1)
	_, err := readMessage(bytes.NewReader(header[:]))
	if err == nil {
		t.Fatal("expected an error")
	}
}
