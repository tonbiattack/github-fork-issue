<div align="center">

<img src="extension/icons/icon-128.png" width="96" height="96" alt="GitHub Fork &amp; Issue" />

# GitHub Fork &amp; Issue

**Fork it. Enable Issues. Clone it. In one click.**

GitHub のリポジトリページから、**フォーク → Issues の有効化 → ローカルへ clone** までを 1 クリックで行う Chrome 拡張です。
フォークは `main` だけでなく、**すべてのブランチ**をコピーします。

[![CI](https://github.com/tonbiattack/github-fork-issue/actions/workflows/test.yml/badge.svg)](https://github.com/tonbiattack/github-fork-issue/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/tonbiattack/github-fork-issue?display_name=tag)](https://github.com/tonbiattack/github-fork-issue/releases/latest)
[![License: MIT](https://img.shields.io/github/license/tonbiattack/github-fork-issue)](LICENSE)
![Chrome](https://img.shields.io/badge/Chrome-116%2B-4285F4?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-2f81f7)

[使い方](#クイックスタート) · [仕組み](#仕組み) · [セキュリティ](#セキュリティとプライバシー) · [開発](#開発) · [Chrome Web Store 公開準備](docs/STORE.md) · [English](README.en.md)

</div>

> [!NOTE]
> 本拡張は GitHub, Inc. の公式ツールではありません。GitHub の商標・ロゴは GitHub, Inc. に帰属します。
> Chrome Web Store への公開を準備中です。ストア公開までは、下記の「ソースから使う」手順でインストールしてください。

![GitHub Fork & Issue のポップアップ](docs/screenshot-1280x800.png)

## なぜ作ったか

OSS を試したいとき、毎回同じ作業が発生します。

1. リポジトリをフォークする
2. フォークの Issues を有効にする（フォークでは既定で無効）
3. 手元に clone する

`GitHub Fork & Issue` は、この 3 つをリポジトリページの 1 ボタンにまとめます。保存先フォルダを一度決めれば、次回以降はフォルダ入力も不要です。

## 特徴

| | |
| --- | --- |
| **1 クリック** | リポジトリページ右下の **Fork & Clone**、ツールバーのポップアップ、右クリックメニューから実行 |
| **全ブランチ** | `default_branch_only: false` でフォークし、`main` 以外のブランチもコピー |
| **Issues を有効化** | フォーク直後に `has_issues` を有効化。Issue の作成は行いません |
| **保存先を記憶** | 親フォルダを `chrome.storage.local` に保存し、次回は 1 ボタンだけ |
| **二重フォークしない** | 既に自分のフォークがあれば再利用。同名の別リポジトリがあれば安全に停止 |
| **閉じても継続** | ジョブを service worker 側で管理。ポップアップを閉じても処理を続行 |
| **安全側の設計** | トークンはページに渡さない。ネイティブホストは URL・パス・junction を検証 |
| **依存ゼロ** | 拡張はビルド不要の Vanilla JS。ネイティブホストは Go の単一バイナリ |

## 必要なもの

| 用途 | 必要なもの |
| --- | --- |
| フォーク・Issues 有効化 | Google Chrome 116 以降（デスクトップ）、GitHub の Personal Access Token（classic） |
| ローカル clone | Windows 10/11、[Git for Windows](https://gitforwindows.org/)、本リポジトリのネイティブホスト |

> [!IMPORTANT]
> Chrome Web Store 版でも、`git clone` には **別途ネイティブホストのインストール**が必要です。Native Messaging はストアのパッケージだけでは完結しません。clone を使わない場合、ネイティブホストは不要です。

## クイックスタート

### 1. 拡張をインストールする

#### リリース ZIP から（推奨）

1. [Releases](https://github.com/tonbiattack/github-fork-issue/releases/latest) から `github-fork-issue-<version>.zip` をダウンロード
2. ZIP を展開する
3. Chrome で `chrome://extensions` を開く
4. 右上の **デベロッパーモード** をオンにする
5. **パッケージ化されていない拡張機能を読み込む** で、展開したフォルダを選ぶ

#### ソースから

```powershell
git clone https://github.com/tonbiattack/github-fork-issue.git
```

`chrome://extensions` → **デベロッパーモード** → **パッケージ化されていない拡張機能を読み込む** → `github-fork-issue\extension` を選択。

開発版（unpacked）は `manifest.json` の `key` により、拡張 ID が `neflkgjegfcbdcjpaoomhlcganegkefm` に固定されます（`store/extension-id.txt`）。Chrome Web Store 版はストアが割り当てた `ehpghgcbhmjfjhgdebndajepkahmfagj`（`store/store-extension-id.txt`）になります。`setup.ps1` は既定で両方の ID をネイティブホストに許可します。

### 2. ネイティブホストを登録する（clone を使う場合）

リリース ZIP を展開し、リポジトリのルートで:

```powershell
.\installer\setup.ps1
```

`setup.ps1` はホストをビルド（Go がある場合）または同梱の `bin\fork-issue-host.exe` を使い、`%LOCALAPPDATA%\GitHubForkIssue` に配置して、現在のユーザーのレジストリ（HKCU）に登録します。**管理者権限は不要**です。

- 既定で許可する ID: 開発版 `neflkgjegfcbdcjpaoomhlcganegkefm` とストア版 `ehpghgcbhmjfjhgdebndajepkahmfagj`
- 別の ID だけを許可する場合: `.\installer\setup.ps1 -ExtensionId <32文字のID>`
- アンインストール: `.\installer\setup.ps1 -Uninstall`

### 3. GitHub トークンを設定する

1. 拡張アイコン → **トークン設定**
2. [classic トークン作成画面](https://github.com/settings/tokens/new?scopes=public_repo&description=github-fork-issue) を開く
   - Public リポジトリのみ: `public_repo`
   - Private リポジトリも扱う: `repo`
3. トークンを貼り付けて **保存**（保存時に GitHub API で認証を確認します）

> [!TIP]
> classic トークンを推奨します。fine-grained トークンは fork 作成に必要な権限が煩雑で、本拡張では未検証です。有効期限を設定し、不要になったら GitHub 側で revoke してください。

### 4. 使う

1. GitHub のリポジトリページを開く
2. 右下の **Fork & Clone** を押す（または拡張アイコン / 右クリックメニュー）
3. 完了パネルに Issues へのリンクと clone 先が表示される

初回だけ、ポップアップで **保存先フォルダ**（例: `C:\src`）を入力して **保存** します。`<保存先>\<リポジトリ名>` に clone されます。保存先が無ければ親フォルダごと作成します。

## 使い方の詳細

### 3 つの実行方法

| 場所 | 操作 |
| --- | --- |
| リポジトリページ | 右下の **Fork & Clone** |
| ツールバー | 拡張アイコン → **フォークして Issues を有効化して Clone** |
| 右クリック | GitHub のリポジトリリンク → **Fork して Issues を有効化して Clone** |

### 処理の流れ

```text
GitHub API で認証ユーザーとリポジトリを確認
  ↓
自分のフォークがなければ作成（全ブランチ）
  ↓
フォークの準備を待つ
  ↓
Issues が無効なら有効化
  ↓
git clone <フォーク> <保存先>\<repo>
  ↓
完了パネルに Issues リンクと clone 先を表示
```

### うまくいかないとき

| 症状 | 確認すること |
| --- | --- |
| 「トークンが設定されていません」 | 拡張アイコン → トークン設定 → 保存 |
| 「ネイティブホストが見つかりません」 | `installer\setup.ps1` を実行し、`chrome://extensions` の ID と一致しているか確認 |
| clone だけ失敗する | 保存先の書き込み権限、Git for Windows、既存フォルダの有無を確認 |
| 二重フォークしたくない | 既存フォークがある場合は再利用されます。同名の別リポジトリがある場合はエラーになります |
| 古い UI が表示される | `chrome://extensions` で拡張を再読み込みし、GitHub のタブも再読み込み |

## 仕組み

```text
┌─────────────────────────────┐
│ GitHub リポジトリページ       │
│  Content Script             │
│  ・URL から owner/repo を解決 │
│  ・isTrusted なクリックだけ   │
└──────────────┬──────────────┘
               │ chrome.runtime.sendMessage
┌──────────────▼──────────────┐
│ Service Worker               │
│  ・メッセージ検証             │
│  ・ジョブ管理（排他・進捗）    │
│  ・GitHub API クライアント    │
│  ・ネイティブホストへの依頼    │
└───────┬─────────────┬────────┘
        │             │
┌───────▼──────┐  ┌───▼──────────────────┐
│ api.github.com│  │ Native Messaging Host │
│ fork / Issues │  │ Go / git clone        │
└──────────────┘  └───────────────────────┘
```

- Content Script は**トークンを持ちません**。ページからは「このリポジトリを処理して」と依頼するだけです。
- 依頼は送信元タブの URL と `owner/repo` が一致する場合だけ受理します。
- ジョブは `chrome.storage.local` に保存し、service worker が再起動した場合は中断として扱います（フォークだけ作られて clone されない状態を放置しないため、clone 前にホストの存在とバージョンを確認します）。

## セキュリティとプライバシー

- トークンは `chrome.storage.local` にのみ保存し、`TRUSTED_CONTEXTS` に制限して Content Script から読めないようにしています。
- 通信先は `https://api.github.com` とローカルのネイティブホストだけです。開発者のサーバー、解析、広告、トラッキングはありません。
- ネイティブホストは `https://github.com/<owner>/<repo>` 形式、絶対パス、Windows の予約名、symlink/junction を検証し、シェルを介さず `git` を直接起動します。
- リモートコードはありません。すべての JavaScript はパッケージに同梱されています。

詳細は [プライバシーポリシー](https://tonbiattack.github.io/github-fork-issue/privacy.html) を参照してください。脆弱性の報告は [SECURITY.md](SECURITY.md) へお願いします。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークン、保存先フォルダ、ジョブ状態の保存 |
| `activeTab` | ポップアップを開いたときの表示中タブ URL の取得 |
| `contextMenus` | 右クリックメニュー |
| `notifications` | 右クリック実行の結果通知 |
| `nativeMessaging` | ローカル clone のネイティブホスト呼び出し |
| `https://api.github.com/*` | フォーク作成、Issues 有効化、ユーザー確認 |
| `https://github.com/*`（Content Script） | リポジトリページへの **Fork & Clone** ボタン表示 |

## 制限

- GitHub.com のみ（GitHub Enterprise 非対応）
- Chrome デスクトップのみ（Firefox / Safari / モバイル非対応）
- clone は Windows + Git for Windows + ネイティブホスト登録が必要
- classic トークン前提（fine-grained は未検証）
- フォーク先に同名の別リポジトリがある場合はエラー
- clone 先は空きフォルダか存在しないパスに限る（既存フォルダは上書きしない）
- Private リポジトリの clone は、ローカルの Git Credential Manager など既存の認証に委ねる（ホストは対話プロンプトを無効にする）
- ブランチを選んで clone する UI はない（全ブランチを取得し、既定ブランチを checkout）
- Chrome Web Store 版でもネイティブホストは別途インストールが必要

## 開発

### 必要なもの

- Node.js 20 以降
- Go 1.24 以降（ネイティブホスト）
- Chrome 116 以降
- Windows 10/11（ネイティブホストのテスト）

### テスト

```powershell
# 拡張のユニットテスト
npm test

# ネイティブホスト
cd native-host
go test ./...
go vet ./...
```

### E2E

実際の Chrome とネイティブホスト、実際の `git clone` を使います。GitHub API は CDP でモックするため、実フォークや実トークンは使いません。

```powershell
# 前回のプロファイルが残っていると古い Content Script が使われるため、毎回消す
Remove-Item -Recurse -Force .chrome-e2e -ErrorAction SilentlyContinue

& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --headless=new --remote-debugging-port=9344 `
  --user-data-dir=.chrome-e2e --enable-unsafe-extension-debugging about:blank

node scripts/e2e.mjs
```

### ストア用 ZIP と画像

```powershell
npm run build:store    # dist/github-fork-issue-<version>.zip
npm run build:release  # dist/fork-issue-host-<version>-windows-amd64.zip + SHA256SUMS.txt
npm run build:assets   # docs/store/*.png（headless Chrome で再生成）
```

ZIP のルートに `manifest.json` が来るようにし、`extension/` フォルダごとは入れません。ストア用 ZIP では `manifest.json` から `key` を除去します（ソース側は開発版 ID の固定用に残します）。`store/extension-key.pem` は ZIP にもリポジトリにも含めません。

### リリース

1. `extension/manifest.json` と `package.json` の `version` を更新
2. `RELEASE_NOTES.md` を更新
3. `node --test test/*.test.js` / `go test ./...` / `go vet ./...` / E2E を実行
4. `.\scripts\build-store.ps1` と `.\scripts\build-release.ps1` を実行
5. `dist/` の ZIP と `SHA256SUMS.txt` を GitHub Releases に添付
6. Chrome Web Store の申請資料を更新（[docs/STORE.md](docs/STORE.md)）

## プロジェクト構成

```text
extension/
  manifest.json          # 固定 ID 用の key、権限
  background.js          # ジョブ管理、GitHub API、clone の段取り
  lib/github-api.js      # GitHub クライアントと fork → Issues 有効化
  lib/native.js          # ネイティブホスト（ping / clone ポート）
  lib/messages.js        # ページ・ポップアップからの依頼の検証
  lib/repo.js            # URL / owner/repo の解析
  popup/                 # ポップアップ UI（保存先・トークン・実行）
  content/               # リポジトリページの Fork & Clone ボタン
native-host/             # Go 製 Native Messaging ホスト
  cmd/host/              # フレーム読み書き、ping / clone、heartbeat
  internal/validate/     # GitHub URL・保存先・Windows 予約名の検証
  internal/clone/        # git clone（10 分タイムアウト）
installer/setup.ps1      # ホストのビルド・登録・解除
scripts/                 # E2E、アイコン生成、ストア ZIP、画像生成
store/                   # 拡張 ID の固定鍵（秘密鍵は gitignore）
docs/                    # プライバシーポリシー、ストア公開メモ、画像
test/                    # Node のユニットテスト
```

## コントリビューション

Issue・Pull Request を歓迎します。まず [CONTRIBUTING.md](CONTRIBUTING.md) と [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) をご確認ください。

- 不具合報告: [Bug report](https://github.com/tonbiattack/github-fork-issue/issues/new?template=bug_report.yml)
- 機能提案: [Feature request](https://github.com/tonbiattack/github-fork-issue/issues/new?template=feature_request.yml)
- セキュリティ: [SECURITY.md](SECURITY.md)（公開 Issue に秘密情報を書かない）

## 謝辞

- [GitHub](https://github.com/) の REST API と Native Messaging の仕組み
- [Shields.io](https://shields.io/) のバッジ
- テスト用リポジトリとして [octocat/Spoon-Knife](https://github.com/octocat/Spoon-Knife) を使用

## ライセンス

[MIT](LICENSE) © 2026 tonbiattack
