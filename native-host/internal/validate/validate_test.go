package validate

import "testing"

func TestRepoURL(t *testing.T) {
	tests := []struct {
		name     string
		raw      string
		wantURL  string
		wantName string
		wantErr  bool
	}{
		{"plain", "https://github.com/octocat/Spoon-Knife", "https://github.com/octocat/Spoon-Knife.git", "Spoon-Knife", false},
		{"git suffix", "https://github.com/octocat/Spoon-Knife.git", "https://github.com/octocat/Spoon-Knife.git", "Spoon-Knife", false},
		{"trailing slash", "https://github.com/octocat/Spoon-Knife/", "https://github.com/octocat/Spoon-Knife.git", "Spoon-Knife", false},
		{"host case", "https://GitHub.com/octocat/Spoon-Knife", "https://github.com/octocat/Spoon-Knife.git", "Spoon-Knife", false},
		{"empty", "", "", "", true},
		{"http", "http://github.com/a/b", "", "", true},
		{"other host", "https://example.com/a/b", "", "", true},
		{"no repo", "https://github.com/a", "", "", true},
		{"sub path", "https://github.com/a/b/tree/main", "", "", true},
		{"query", "https://github.com/a/b?x=1", "", "", true},
		{"traversal", "https://github.com/a/..", "", "", true},
		{"space", "https://github.com/a/b c", "", "", true},
		{"shell", "https://github.com/a/b;rm", "", "", true},
		{"reserved device", "https://github.com/a/con", "", "", true},
		{"reserved device extension", "https://github.com/a/COM1.txt", "", "", true},
		{"trailing dot", "https://github.com/a/repo.", "", "", true},
		{"trailing space", "https://github.com/a/repo%20", "", "", true},
		{"userinfo", "https://user@github.com/a/b", "", "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotURL, gotName, err := RepoURL(tt.raw)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if err == nil && (gotURL != tt.wantURL || gotName != tt.wantName) {
				t.Fatalf("got (%q, %q), want (%q, %q)", gotURL, gotName, tt.wantURL, tt.wantName)
			}
		})
	}
}

func TestRoot(t *testing.T) {
	tests := []struct {
		name    string
		raw     string
		want    string
		wantErr bool
	}{
		{"normal", `C:\src`, `C:\src`, false},
		{"trailing", `C:\src\`, `C:\src`, false},
		{"forward", `C:/src`, `C:\src`, false},
		{"relative", `src`, "", true},
		{"empty", "", "", true},
		{"drive root", `C:\`, "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Root(tt.raw)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if err == nil && got != tt.want {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}
