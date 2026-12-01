//go:build windows

package clone

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestRunRejectsJunctionDestination(t *testing.T) {
	base := t.TempDir()
	root := filepath.Join(base, "root")
	target := filepath.Join(base, "target")
	if err := os.MkdirAll(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(target, 0o755); err != nil {
		t.Fatal(err)
	}
	dest := filepath.Join(root, "Spoon-Knife")
	cmd := exec.Command("cmd", "/c", "mklink", "/J", dest, target)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Skipf("cannot create a junction in this environment: %v (%s)", err, output)
	}

	_, err := Run(context.Background(), Request{
		URL:  "https://github.com/octocat/Spoon-Knife",
		Root: root,
	}, nil)
	if err == nil || !strings.Contains(err.Error(), "シンボリックリンク") {
		t.Fatalf("expected a junction rejection, got %v", err)
	}
}
