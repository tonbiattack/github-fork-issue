// Package clone runs git with fixed arguments. It never invokes a shell, so a
// hostile repository name or path cannot become a command.
package clone

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/tonbiattack/github-fork-issue/native-host/internal/validate"
)

// Request is one clone operation: the fork URL and the parent directory the
// user picked. The repository name comes from the URL and is re-validated.
type Request struct {
	URL  string
	Root string
}

// Run clones the repository into <root>/<repo>. It returns the destination.
// An existing non-empty directory is reported instead of overwritten.
func Run(ctx context.Context, req Request, log io.Writer) (string, error) {
	if log == nil {
		log = io.Discard
	}

	cloneURL, name, err := validate.RepoURL(req.URL)
	if err != nil {
		return "", err
	}
	root, err := validate.Root(req.Root)
	if err != nil {
		return "", err
	}
	dest := filepath.Join(root, name)

	if err := checkDestination(dest); err != nil {
		return "", err
	}
	if err := os.MkdirAll(root, 0o755); err != nil {
		return "", fmt.Errorf("保存先フォルダを作成できませんでした: %w", err)
	}

	git, err := exec.LookPath("git")
	if err != nil {
		return "", fmt.Errorf("git が見つかりません。Git for Windows をインストールしてください")
	}

	cmd := exec.CommandContext(ctx, git, "clone", "--", cloneURL, dest)
	// Never wait for an interactive credential prompt in a background process.
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0")
	var output bytes.Buffer
	cmd.Stdout = &output
	cmd.Stderr = &output
	fmt.Fprintf(log, "clone %s -> %s\n", cloneURL, dest)
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%s", failureMessage(output.String(), err))
	}
	return dest, nil
}

func checkDestination(dest string) error {
	info, err := os.Lstat(dest)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("保存先を確認できませんでした: %w", err)
	}
	// Refuse symlinks and junctions: cloning through a link would write to a
	// directory the user did not choose. Windows junctions are not always
	// reported as ModeSymlink, but os.Readlink resolves them.
	if _, err := os.Readlink(dest); err == nil || info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("保存先がシンボリックリンクまたはジャンクションです: %s", dest)
	}
	if !info.IsDir() {
		return fmt.Errorf("同名のファイルが既にあります: %s", dest)
	}
	entries, err := os.ReadDir(dest)
	if err != nil {
		return fmt.Errorf("保存先を確認できませんでした: %w", err)
	}
	if len(entries) > 0 {
		return fmt.Errorf("同名のフォルダが既にあります: %s", dest)
	}
	return nil
}

func failureMessage(output string, err error) string {
	output = strings.TrimSpace(output)
	if output == "" {
		return fmt.Sprintf("git clone に失敗しました: %v", err)
	}
	if len(output) > 1500 {
		output = output[len(output)-1500:]
	}
	return "git clone に失敗しました:\n" + output
}
