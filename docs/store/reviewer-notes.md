# Reviewer notes

Thank you for reviewing **GitHub Fork & Issue**.

## What the extension does

From a GitHub repository page, the extension performs three actions on the signed-in user's account:

1. Fork the repository (all branches, `default_branch_only: false`)
2. Enable Issues on the fork (`has_issues: true`)
3. Clone the fork into a local folder using a Native Messaging host

It does **not** create Issues, post to the upstream repository, or read page content. All JavaScript is packaged; there is no remote code.

## Test environment

- Chrome 116 or later on Windows 10/11 (clone requires Windows)
- Git for Windows
- A GitHub account and a classic Personal Access Token with `public_repo` (or `repo` for private repositories)
- The native host from the release assets: `fork-issue-host-<version>-windows-amd64.zip`

The extension is Windows-only **for clone**. Fork and Issues use the GitHub API and do not depend on the native host, but the current flow checks the host before starting, so a Windows test machine is recommended for the full flow.

## Setup

1. Install the extension from the Chrome Web Store review build. The store version ID is `ehpghgcbhmjfjhgdebndajepkahmfagj`.
   - If you instead load the store ZIP as an unpacked extension, Chrome derives a different ID from the folder path because the store manifest has no `key`. Pass that ID to `setup.ps1` in step 3.
2. Download and extract `fork-issue-host-<version>-windows-amd64.zip`.
3. In the extracted release folder, run:

   ```powershell
   .\installer\setup.ps1
   ```

   The script allows both the development ID `neflkgjegfcbdcjpaoomhlcganegkefm` and the store ID `ehpghgcbhmjfjhgdebndajepkahmfagj` by default. For an unpacked store ZIP with a path-derived ID, run `.\installer\setup.ps1 -ExtensionId <ID from chrome://extensions>`.
   No administrator rights are required. The script writes to `%LOCALAPPDATA%\GitHubForkIssue` and registers `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.tonbiattack.fork_issue`.
4. Open the extension popup, expand **トークン設定**, paste the classic PAT, and press **保存**. The popup verifies the token with `GET /user` and shows the login.
5. In **保存先フォルダ**, enter a writable parent folder such as `C:\Temp\fork-issue-review` and press **保存**.

## Test the main flow

1. Open `https://github.com/octocat/Spoon-Knife`.
2. Press the **Fork & Clone** button in the bottom-right corner.
3. Expected:
   - a fork is created under the reviewer's account (or reused if it already exists)
   - Issues are enabled on the fork
   - the repository is cloned to `C:\Temp\fork-issue-review\Spoon-Knife`
   - the popup/panel links to `https://github.com/<reviewer>/Spoon-Knife/issues`
4. Press the button again. Expected: the existing fork is reused; no duplicate fork or duplicate clone; the folder is not overwritten.
5. Open the toolbar popup and run the same flow from there. Expected: the repository field is prefilled from the active tab.
6. Right-click a repository link on a GitHub page and choose the context-menu action. Expected: the same flow runs and a notification is shown.

## Privacy / security checks

- Open DevTools → Application → Storage → Extension storage. The token and clone folder are stored locally.
- The extension makes network requests only to `https://api.github.com`. The content script never receives the token.
- The native host validates that the URL is `https://github.com/<owner>/<repo>`, that the destination is an absolute path, and that the destination is not an existing non-empty folder, a Windows reserved name, or a junction.
- No remote code, `eval`, or external script is used.

## Uninstall

```powershell
.\installer\setup.ps1 -Uninstall
```

This removes the registry key and `%LOCALAPPDATA%\GitHubForkIssue`.

## Notes

- A test GitHub account is not bundled. The reviewer's own account and PAT are required because the extension acts on the reviewer's GitHub account.
- If the native host is missing, the extension stops before forking, so it does not leave a fork without a clone.
- The extension is unofficial and not affiliated with GitHub, Inc.
