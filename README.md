# GitHub Fork & Issue

GitHub のリポジトリページから **1 クリックで、フォーク → Issues の有効化 → ローカルへ clone** まで行う Chrome 拡張です。フォークは main だけでなく **すべてのブランチ** をコピーします。

> 本拡張は GitHub 非公式のツールです。GitHub, Inc. とは関係ありません。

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

- Google Chrome（デスクトップ、116 以降を推奨）
- GitHub の Personal Access Token（classic、`public_repo` または `repo`）
- clone まで行う場合のみ: Windows 10/11、Git for Windows、Go 1.24+（ネイティブホストのビルド用。配布 ZIP にはビルド済み exe を同梱）

## インストール

### 1. 拡張を読み込む

1. このリポジトリを取得する
2. Chrome で `chrome://extensions` を開く
3. 右上の **デベロッパーモード** をオンにする
4. **パッケージ化されていない拡張機能を読み込む** で `extension` フォルダを選ぶ

拡張のビルド作業はありません。`manifest.json` の `key` により拡張 ID は常に `neflkgjegfcbdcjpaoomhlcganegkefm`（`store/extension-id.txt`）になります。この ID はネイティブホストの登録に使います。

### 2. ネイティブホストを登録する（clone を使う場合）

`git clone` はブラウザから直接実行できないため、小さなネイティブホストを使います。Windows 専用です。

```powershell
# リポジトリのルートで
.\installer\setup.ps1
```

`setup.ps1` はホストをビルドし、`%LOCALAPPDATA%\GitHubForkIssue` に配置して、現在のユーザーのレジストリ（HKCU）に Native Messaging ホストとして登録します。管理者権限は不要です。

- 既定の拡張 ID は `neflkgjegfcbdcjpaoomhlcganegkefm` です（`manifest.json` の `key` で固定）。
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

トークンは `chrome.storage.local` にだけ保存され、`api.github.com` 以外へは送信しません。`chrome.storage.local` は `TRUSTED_CONTEXTS` に制限しているため、GitHub ページの Content Script からは読み取れません。トークンを使って GitHub API を呼ぶのは service worker だけで、ポップアップは「トークン確認」を service worker に依頼します。不要になったら GitHub 側で revoke してください。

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

自分のリポジトリ（フォークでないもの）では実行できません。同じリポジトリの処理は 1 つに集約され、ポップアップを閉じても処理は継続します。ジョブの状態は `chrome.storage.local` の `job:<id>` に保存し、service worker が再起動した場合は「中断」として扱います（フォークだけ作られて clone されない状態を放置しないため、clone 前にネイティブホストの存在とバージョンを確認します）。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークン・保存先フォルダ・ジョブ状態の保存 |
| `activeTab` | ポップアップを開いたときの表示中タブ URL の取得 |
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
- Chrome Web Store 版は `store/` の固定 ID とネイティブホストの手動インストールが必要です（Native Messaging はストア配布だけでは完結しません）

## プライバシー

- 収集・送信するデータは、ユーザーが入力した GitHub トークン、リポジトリ名、保存先フォルダだけです。
- トークンと保存先は端末内の `chrome.storage.local` に保存し、開発者のサーバーへは送りません。
- GitHub API 以外への通信は行いません。詳細は [プライバシーポリシー](docs/privacy.html) を参照してください。

## セキュリティ

- トークンは拡張の `chrome.storage.local` のみに保存し、`api.github.com` 以外へ送りません。`chrome.storage.local` は `TRUSTED_CONTEXTS` に制限し、Content Script から読めないようにしています。
- ページ上のボタンは service worker に処理を依頼し、ページ側にトークンを渡しません。Content Script からの依頼は、送信元タブの URL とリポジトリが一致する場合だけ受け付けます。
- ポップアップと Content Script からのメッセージは、拡張 ID・メッセージ種別・`owner/repo` 形式を検証します。
- 同じリポジトリの同時実行は 1 ジョブに集約し、ジョブ ID は Content Script ごとに照合します。
- ネイティブホストは受け取った URL が `https://github.com/<owner>/<repo>` 形式であること、保存先が絶対パスであること、Windows の予約名・symlink/junction でないことを検証してから `git clone` を実行します。
- ホストはシェルを介さず `git` を絶対パスで直接起動し、入力は 1 MiB、clone は 10 分で打ち切ります。`GIT_TERMINAL_PROMPT=0` で対話プロンプトを無効にします。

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

E2E（任意）は、拡張デバッグを有効にした Chrome を起動してから実行します。GitHub API は CDP でモックするため、実フォークやトークンは使いません。ネイティブホストと `git clone` は実物を使い、公開リポジトリ `octocat/Spoon-Knife` を一時フォルダへ clone します。

```powershell
chrome --headless=new --remote-debugging-port=9333 `
  --user-data-dir=.chrome-profile --enable-unsafe-extension-debugging about:blank
node scripts/e2e.mjs
```

Chrome Web Store 用の ZIP を作る場合:

```powershell
npm run build:store
# dist/github-fork-issue-<version>.zip
```

```
extension/
  manifest.json          # 固定 ID 用の key、権限
  background.js          # ジョブ管理、GitHub API、clone の段取り
  lib/github-api.js      # GitHub クライアントと fork → Issues 有効化
  lib/native.js          # ネイティブホスト（ping / clone ポート）
  lib/messages.js        # ページ・ポップアップからの依頼の検証
  lib/repo.js            # URL / owner/repo の解析
  popup/                 # ポップアップ UI（保存先・トークン・実行）
  content/               # リポジトリページの Fork & Clone ボタン
native-host/             # Go 製 Native Messaging ホスト（0.4.0）
  cmd/host/              # フレーム読み書き、ping / clone、heartbeat
  internal/validate/     # GitHub URL・保存先・Windows 予約名の検証
  internal/clone/        # git clone（10 分タイムアウト）
installer/setup.ps1      # ホストのビルド・登録・解除
scripts/                  # E2E、アイコン生成、ストア ZIP
store/                   # 拡張 ID の固定鍵（秘密鍵は gitignore）
docs/                    # プライバシーポリシー、ストア公開メモ
test/                    # Node のユニットテスト
```

## ライセンス

[MIT](LICENSE)
