package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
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

func TestServePing(t *testing.T) {
	var stdout bytes.Buffer
	if err := serve(context.Background(), bytes.NewReader(frame(t, request{ID: "1", Command: "ping"})), &stdout); err != nil {
		t.Fatal(err)
	}
	var resp response
	if err := json.Unmarshal(stdout.Bytes()[4:], &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.OK || resp.ID != "1" || resp.Version != version {
		t.Fatalf("unexpected response: %+v", resp)
	}
}

func TestServeRejectsUnknownCommand(t *testing.T) {
	var stdout bytes.Buffer
	if err := serve(context.Background(), bytes.NewReader(frame(t, request{ID: "2", Command: "rm"})), &stdout); err != nil {
		t.Fatal(err)
	}
	var resp response
	if err := json.Unmarshal(stdout.Bytes()[4:], &resp); err != nil {
		t.Fatal(err)
	}
	if resp.OK || resp.Error == "" {
		t.Fatalf("unexpected response: %+v", resp)
	}
}

func TestServeRejectsBadURLBeforeGit(t *testing.T) {
	var stdout bytes.Buffer
	req := request{ID: "3", Command: "clone", URL: "https://example.com/a/b", Root: t.TempDir()}
	if err := serve(context.Background(), bytes.NewReader(frame(t, req)), &stdout); err != nil {
		t.Fatal(err)
	}
	var resp response
	if err := json.Unmarshal(stdout.Bytes()[4:], &resp); err != nil {
		t.Fatal(err)
	}
	if resp.OK || resp.Error == "" {
		t.Fatalf("unexpected response: %+v", resp)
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
