# GitHub Fork & Issue

GitHub のリポジトリページから **1 クリックでフォークし、そのフォークの Issues を有効化**する Chrome 拡張です。必要なら Issue まで作成でき、フォークを任意のフォルダへ **git clone** することもできます。

- フォークは main だけでなく **すべてのブランチ** をコピーします（GitHub API の `default_branch_only: false`）。
- フォークは既定で Issues が無効です。この拡張はフォーク後に Issues を有効化します。
- ポップアップの **Clone locally** で、フォークを `<親フォルダ>\<repo>` に clone します。

![ポップアップ](docs/popup.png)

## できること

- リポジトリページ右下の **Fork & Issues** ボタンから実行
- リポジトリへのリンクを右クリック → **Fork して Issues を有効化**
- ツールバーのポップアップから、任意で Issue のタイトル・本文も指定
- 既に自分のフォークがある場合は再利用（二重フォークしない）
- Issues が既に有効なら余計な API 呼び出しをしない
- 結果パネルから **Clone locally**（フォークをローカルへ clone）
- 完了後にフォークの Issues ページ / 作成した Issue を開くリンクを表示

## インストール

1. このリポジトリを取得する
2. Chrome で `chrome://extensions` を開く
3. 右上の **デベロッパーモード** をオンにする
4. **パッケージ化されていない拡張機能を読み込む** で `extension` フォルダを選ぶ

拡張のビルド作業はありません。

### Clone locally を使う場合（ネイティブホスト）

`git clone` はブラウザから直接実行できないため、小さなネイティブホストを使います。Windows 専用です。

```powershell
# Go 1.24+ と Git for Windows が必要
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

## トークンの設定

初回だけ GitHub の Personal Access Token を設定します。

1. 拡張のアイコンを開き、**トークン設定** を開く
2. [classic トークン作成画面](https://github.com/settings/tokens/new?scopes=public_repo&description=github-fork-issue) を開く
   - Public リポジトリのみ: `public_repo`
   - Private リポジトリも扱う: `repo`
3. 生成したトークンを貼り付けて **保存**

トークンは `chrome.storage.local` にだけ保存され、`api.github.com` 以外へは送信しません。不要になったら GitHub 側で revoke してください。

## 使い方

### リポジトリページから

右下の **Fork & Issues** を押すと、フォークと Issues の有効化が始まり、フォークの Issues ページが新しいタブで開きます。

### ポップアップから

拡張アイコンを開くと、表示中のリポジトリが自動で入力されます。

- そのまま **フォークして Issues を有効化** を押す
- **フォーク後に Issue も作成する** にチェックすると、タイトルと本文を編集して Issue まで作成できます
- 完了後、結果パネルに **Issues を開く / Issue を開く** リンクが出ます

### Clone locally

結果パネルの **Clone 先の親フォルダ** に `C:\src` のような絶対パスを入れて **Clone locally** を押します。

```text
C:\src
  └─ Spoon-Knife   ← フォークが clone される
```

- 保存先が無ければ親フォルダごと作成します。
- 同名のフォルダが既にある場合は上書きせずエラーにします。
- `git clone` は全ブランチを取得します（`--single-branch` は使いません）。
- Private リポジトリは、ローカルの Git Credential Manager など既存の認証に委ねます。ホストは対話プロンプトを無効にして実行します。

### 右クリックから

GitHub 上のリポジトリへのリンクを右クリックし、**Fork して Issues を有効化** を選びます。一覧ページからそのまま実行できます。

## 動作の流れ

1. 認証ユーザーとリポジトリ情報を取得
2. 自分のフォークがなければ `POST /repos/{owner}/{repo}/forks`（`default_branch_only: false`）で作成し、準備できるまで待つ
3. Issues が無効なら `PATCH /repos/{owner}/{repo}` で有効化
4. Issue 作成を指定した場合だけ `POST /repos/{owner}/{repo}/issues` で作成
5. Clone を指定した場合、ネイティブホストが `git clone -- <fork URL> <親フォルダ>\<repo>` を実行

自分のリポジトリ（フォークでないもの）では実行できません。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークンと Clone 先の保存 |
| `tabs` | 表示中のリポジトリの取得、Issues / Issue を開く |
| `contextMenus` | 右クリックメニュー |
| `notifications` | 右クリック実行の結果通知 |
| `nativeMessaging` | Clone locally のネイティブホスト呼び出し |
| `https://api.github.com/*` | GitHub API |

## 制限

- GitHub.com のみ（Enterprise 非対応）
- classic トークン前提（fine-grained トークンでの fork 作成は権限設定が煩雑なため）
- フォーク先に同名の別リポジトリがある場合はエラーになります
- Issue を自動で作る場合の本文は最小限です。内容は作成後に編集してください
- Clone locally は Windows + Git for Windows + ネイティブホスト登録が必要です
- Clone 先は空きフォルダか存在しないパスに限ります（既存フォルダは上書きしません）
- ブランチを選んで clone する UI はありません（全ブランチを取得し、既定ブランチを checkout します）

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
  background.js          # API 呼び出し、右クリックメニュー、通知
  lib/github-api.js      # GitHub クライアントと fork→Issues 有効化の手順
  lib/native.js          # ネイティブホスト（clone）の呼び出し
  lib/repo.js            # URL / owner/repo の解析
  lib/defaults.js        # 任意の Issue 作成時の既定タイトル・本文
  popup/                 # ポップアップ UI
  content/               # リポジトリページのボタン
native-host/             # Go 製 Native Messaging ホスト
installer/setup.ps1      # ホストのビルド・登録・解除
test/                    # Node のユニットテスト
```

## ライセンス

[MIT](LICENSE)
