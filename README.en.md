# GitHub Fork & Issue

**Fork it. Enable Issues. Clone it. In one click.**

A Chrome extension that turns a GitHub repository page into a one-click workflow:

1. Fork the repository (all branches, not just the default branch)
2. Enable Issues on your fork
3. Clone the fork into a folder you choose

> This is an unofficial tool. It is not affiliated with GitHub, Inc.

[日本語の README はこちら](README.md)

## Why

Trying an OSS project usually means repeating the same three steps: fork, enable Issues (forks have them disabled by default), and clone. This extension does all three from the repository page, remembers your clone folder, and keeps the job running even if you close the popup.

## Features

- **One click** from the repository page, toolbar popup, or context menu
- **All branches** are forked (`default_branch_only: false`)
- **Issues enabled** on the fork; no Issue is created
- **Folder remembered** in `chrome.storage.local`
- **No duplicate forks**: an existing fork is reused
- **Job survives popup close** and serializes work per repository
- **Token never reaches the page**: content scripts only ask the service worker
- **Zero runtime dependencies**; the native host is a single Go binary

## Requirements

| Purpose | Requirements |
| --- | --- |
| Fork / enable Issues | Chrome 116+ on desktop, GitHub classic PAT (`public_repo` or `repo`) |
| Local clone | Windows 10/11, Git for Windows, the native host installer |

Native Messaging is not bundled by the Chrome Web Store package; clone requires a separate installer. Fork and Issues work without it.

## Install

1. Download `github-fork-issue-<version>.zip` from [Releases](https://github.com/tonbiattack/github-fork-issue/releases/latest) and extract it.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select the extracted folder (or `extension/` when running from source).
4. For clone, run `installer\setup.ps1` from the extracted release. No administrator rights are required.
5. Open the extension popup, save a classic GitHub token, and save a clone folder such as `C:\src`.

The unpacked development build keeps the ID `neflkgjegfcbdcjpaoomhlcganegkefm` via `key` in `manifest.json` (`store/extension-id.txt`). The Chrome Web Store build has the store-assigned ID `ehpghgcbhmjfjhgdebndajepkahmfagj` (`store/store-extension-id.txt`). `setup.ps1` allows both by default; pass `-ExtensionId <id>` to allow only a different ID.

## Usage

Open a GitHub repository and press **Fork & Clone** in the bottom-right corner. The popup and the context menu offer the same action. The result panel links to the fork's Issues page and shows the clone path.

The clone target is `<folder>\<repository>`. Existing non-empty folders are never overwritten. Private repository clones use your local Git credentials; the extension token is not passed to `git`.

## Security and privacy

- The token is stored only in `chrome.storage.local`, restricted to `TRUSTED_CONTEXTS`, and sent only to `https://api.github.com`.
- The only other destination is the local native host, which runs `git clone`.
- No analytics, ads, tracking, or developer server.
- The host validates the GitHub URL, absolute paths, Windows reserved names, and symlinks/junctions before invoking `git` directly (no shell).
- No remote code; all JavaScript ships in the package.

See the [privacy policy](https://tonbiattack.github.io/github-fork-issue/privacy.html) and [SECURITY.md](SECURITY.md).

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save token, clone folder, and job state |
| `activeTab` | Read the current tab URL when the popup opens |
| `contextMenus` | Right-click action on repository links |
| `notifications` | Result notifications for context-menu runs |
| `nativeMessaging` | Ask the local host to run `git clone` |
| `https://api.github.com/*` | Fork, enable Issues, verify the token |
| `https://github.com/*` (content script) | Show the **Fork & Clone** button |

## Development

```powershell
npm test
cd native-host
go test ./...
go vet ./...
```

E2E uses real Chrome, the real native host, and a real `git clone`; GitHub API calls are mocked over CDP. See [CONTRIBUTING.md](CONTRIBUTING.md).

```powershell
npm run build:store
# dist/github-fork-issue-<version>.zip
```

## Limitations

- GitHub.com only (no GitHub Enterprise)
- Chrome desktop only
- Clone is Windows-only
- Classic tokens are recommended; fine-grained tokens are untested
- A same-named repository in your account causes a safe error
- No branch picker: all branches are fetched, the default branch is checked out

## License

[MIT](LICENSE) © 2026 tonbiattack
