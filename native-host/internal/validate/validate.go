// Package validate contains the small, security-sensitive checks the native
// host performs before it starts git. Everything here is pure so it can be
// unit-tested without Chrome or git.
package validate

import (
	"fmt"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
)

var repoPart = regexp.MustCompile(`^[A-Za-z0-9_.-]+$`)

// RepoURL accepts a github.com repository URL and returns the canonical clone
// URL plus the repository name. Only https://github.com/owner/repo(.git) is
// accepted; nothing else is ever passed to git.
func RepoURL(raw string) (cloneURL string, name string, err error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", fmt.Errorf("リポジトリ URL がありません")
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" {
		return "", "", fmt.Errorf("https://github.com/owner/repo の形式で指定してください")
	}
	if !strings.EqualFold(parsed.Host, "github.com") {
		return "", "", fmt.Errorf("github.com 以外の URL は扱えません")
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", "", fmt.Errorf("URL に余分な要素が含まれています")
	}
	path := strings.Trim(parsed.Path, "/")
	path = strings.TrimSuffix(path, ".git")
	parts := strings.Split(path, "/")
	if len(parts) != 2 {
		return "", "", fmt.Errorf("リポジトリは owner/repo の形式で指定してください")
	}
	for _, part := range parts {
		if !repoPart.MatchString(part) || part == "." || part == ".." {
			return "", "", fmt.Errorf("リポジトリ名に使えない文字が含まれています: %q", part)
		}
	}
	if err := Name(parts[1]); err != nil {
		return "", "", err
	}
	return fmt.Sprintf("https://github.com/%s/%s.git", parts[0], parts[1]), parts[1], nil
}

// Name validates the directory name that is appended to the chosen root.
func Name(name string) error {
	if len(name) == 0 || len(name) > 100 {
		return fmt.Errorf("リポジトリ名の長さが不正です")
	}
	if !repoPart.MatchString(name) || name == "." || name == ".." {
		return fmt.Errorf("リポジトリ名に使えない文字が含まれています: %q", name)
	}
	return nil
}

// Root validates the user-chosen parent directory. It must be absolute and
// must not be a drive root, so a typo cannot clone straight into C:\.
func Root(raw string) (string, error) {
	root := strings.TrimSpace(raw)
	if root == "" {
		return "", fmt.Errorf("保存先フォルダを指定してください")
	}
	if !filepath.IsAbs(root) {
		return "", fmt.Errorf("保存先は絶対パスで指定してください: %q", raw)
	}
	root = filepath.Clean(root)
	if filepath.Dir(root) == root {
		return "", fmt.Errorf("ドライブ直下は保存先に指定できません")
	}
	return root, nil
}
