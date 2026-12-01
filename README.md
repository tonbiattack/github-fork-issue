# GitHub Fork & Issue

GitHub のリポジトリページから **1 クリックで、フォーク → Issues の有効化 → ローカルへ clone** まで行う Chrome 拡張です。フォークは main だけでなく **すべてのブランチ** をコピーします。

![ポップアップ](docs/popup.png)

## できること

- リポジトリページ右下の **Fork & Clone** ボタンで、フォーク・Issues 有効化・clone を一括実行
- ツールバーのポップアップでも同じ処理を 1 ボタンで実行（表示中のリポジトリを自動入力）
- リポジトリへのリンクを右クリック → **Fork して Issues を有効化して Clone**
- **保存先フォルダを記憶** し、次回以降はフォルダを入力せずに clone
- 既に自分のフォークがある場合は再利用（二重フォークしない）
- Issues が既に有効なら余計な API 呼び出しをしない
- フォーク先の Issues ページへのリンクを表示
- Issue の作成は行いません（Issues の有効化だけ）

## 必要なもの

- Google Chrome（デスクトップ）
- GitHub の Personal Access Token（classic、`public_repo` または `repo`）
- clone まで行う場合のみ: Windows、Git for Windows、Go 1.24+（ネイティブホストのビルド用）

## インストール

### 1. 拡張を読み込む

1. このリポジトリを取得する
2. Chrome で `chrome://extensions` を開く
3. 右上の **デベロッパーモード** をオンにする
4. **パッケージ化されていない拡張機能を読み込む** で `extension` フォルダを選ぶ

拡張のビルド作業はありません。表示された拡張 ID を控えておきます（ネイティブホストの登録に使います）。

### 2. ネイティブホストを登録する（clone を使う場合）

`git clone` はブラウザから直接実行できないため、小さなネイティブホストを使います。Windows 専用です。

```powershell
# リポジトリのルートで
.\installer\setup.ps1
```

`setup.ps1` はホストをビルドし、`%LOCALAPPDATA%\GitHubForkIssue` に配置して、現在のユーザーのレジストリ（HKCU）に Native Messaging ホストとして登録します。管理者権限は不要です。

- 既定の拡張 ID は、このリポジトリの `extension` フォルダを読み込んだときの ID です。
- 別の場所から読み込んでいる場合は、`chrome://extensions` で ID を確認して渡してください。

  ```powershell
  .\installer\setup.ps1 -ExtensionId <32文字のID>
  ```

- アンインストール:

  ```powershell
  .\installer\setup.ps1 -Uninstall
  ```

### 3. トークンを設定する

1. 拡張のアイコンを開き、**トークン設定** を開く
2. [classic トークン作成画面](https://github.com/settings/tokens/new?scopes=public_repo&description=github-fork-issue) を開く
   - Public リポジトリのみ: `public_repo`
   - Private リポジトリも扱う: `repo`
3. 生成したトークンを貼り付けて **保存**

トークンは `chrome.storage.local` にだけ保存され、`api.github.com` 以外へは送信しません。不要になったら GitHub 側で revoke してください。

## 使い方

### 初回: 保存先フォルダを決める

ポップアップを開くと、トークンが設定済みで保存先が未設定の場合、**保存先フォルダ** が強調されます。

```text
C:\src
```

のように clone 先の親フォルダを入力して **保存** を押します。`<保存先>\<リポジトリ名>` に clone されます。保存先が無ければ親フォルダごと作成します。

### 2 回目以降: 1 ボタン

- リポジトリページ右下の **Fork & Clone** を押す
- または拡張アイコンを開いて **フォークして Issues を有効化して Clone** を押す
- または GitHub 上のリポジトリリンクを右クリック → **Fork して Issues を有効化して Clone**

処理の流れ:

```text
フォーク（全ブランチ）
  → Issues を有効化
  → <保存先>\<repo> に git clone
  → 完了パネルに Issues へのリンクと clone 先を表示
```

保存先は `chrome.storage.local` に保存されるため、次回はフォルダを入力する必要はありません。

### 右クリックメニュー

GitHub 上のリポジトリへのリンクを右クリックし、**Fork して Issues を有効化して Clone** を選びます。一覧ページからそのまま実行できます。

## 動作の流れ

1. 認証ユーザーとリポジトリ情報を取得
2. 自分のフォークがなければ `POST /repos/{owner}/{repo}/forks`（`default_branch_only: false`）で作成し、準備できるまで待つ
3. Issues が無効なら `PATCH /repos/{owner}/{repo}` で有効化
4. `git clone -- <フォーク URL> <保存先>\<repo>` をネイティブホストで実行

自分のリポジトリ（フォークでないもの）では実行できません。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークンと保存先フォルダの保存 |
| `tabs` | 表示中のリポジトリの取得、セットアップ画面を開く |
| `contextMenus` | 右クリックメニュー |
| `notifications` | 右クリック実行の結果通知 |
| `nativeMessaging` | Clone のネイティブホスト呼び出し |
| `https://api.github.com/*` | GitHub API |

## 制限

- GitHub.com のみ（Enterprise 非対応）
- classic トークン前提（fine-grained トークンでの fork 作成は権限設定が煩雑なため）
- フォーク先に同名の別リポジトリがある場合はエラーになります
- Clone は Windows + Git for Windows + ネイティブホスト登録が必要です
- Clone 先は空きフォルダか存在しないパスに限ります（既存フォルダは上書きしません）
- Private リポジトリの clone は、ローカルの Git Credential Manager など既存の認証に委ねます（ホストは対話プロンプトを無効にします）
- ブランチを選んで clone する UI はありません（全ブランチを取得し、既定ブランチを checkout します）

## セキュリティ

- トークンは拡張の `chrome.storage.local` のみに保存し、`api.github.com` 以外へ送りません。
- ページ上のボタンは service worker に処理を依頼し、ページ側にトークンを渡しません。
- ネイティブホストは受け取った URL が `https://github.com/<owner>/<repo>` 形式であること、保存先が絶対パスであることを検証してから `git clone` を実行します。
- ホストはシェルを介さず `git` を直接起動します。

## 開発

```powershell
# 拡張のユニットテスト
node --test test/*.test.js

# ネイティブホスト
cd native-host
go test ./...
go vet ./...
go build -o ..\bin\fork-issue-host.exe .\cmd\host
```

`extension/` を読み込んだまま、変更後に `chrome://extensions` で再読み込みします。

E2E（任意）は、拡張デバッグを有効にした Chrome を起動してから実行します。GitHub API は CDP でモックするため、実フォークやトークンは使いません。ネイティブホスト呼び出しもスタブします。

```powershell
chrome --headless=new --remote-debugging-port=9333 `
  --user-data-dir=.chrome-profile --enable-unsafe-extension-debugging about:blank
node scripts/e2e.mjs
```

```
extension/
  manifest.json
  background.js          # 1 クリック処理、右クリックメニュー、通知
  lib/github-api.js      # GitHub クライアントと fork → Issues 有効化
  lib/native.js          # ネイティブホスト（clone）の呼び出し
  lib/repo.js            # URL / owner/repo の解析
  popup/                 # ポップアップ UI（保存先・トークン・実行）
  content/               # リポジトリページの Fork & Clone ボタン
native-host/             # Go 製 Native Messaging ホスト
installer/setup.ps1      # ホストのビルド・登録・解除
test/                    # Node のユニットテスト
```

## ライセンス

[MIT](LICENSE)
