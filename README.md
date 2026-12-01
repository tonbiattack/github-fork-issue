# GitHub Fork &amp; Issue

GitHub のリポジトリページから **1 クリックでフォークし、そのフォークに Issue を作成**する Chrome 拡張です。

リポジトリを眺めていて「あとで試す」「ここを直したい」と思ったときに、フォーク・Issues の有効化・Issue 作成をまとめて行います。

![ポップアップ](docs/popup.png)

## できること

- リポジトリページ右下の **Fork & Issue** ボタンから実行
- ツールバーの拡張アイコン（ポップアップ）から、タイトルと本文を編集して実行
- リポジトリへのリンクを右クリック → **Fork して Issue を作成**
- 既に自分のフォークがある場合は再利用（二重フォークしない）
- フォークの Issues が無効なら自動で有効化
- 作成した Issue を新しいタブで開く

## インストール

1. このリポジトリを取得する
2. Chrome で `chrome://extensions` を開く
3. 右上の **デベロッパーモード** をオンにする
4. **パッケージ化されていない拡張機能を読み込む** で `extension` フォルダを選ぶ

ビルド作業はありません。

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

右下の **Fork & Issue** を押すと、フォークと Issue 作成が始まります。既定のタイトル・本文で作成され、Issue が新しいタブで開きます。

### ポップアップから

拡張アイコンを開くと、表示中のリポジトリが自動で入力されます。タイトルと本文を編集して **フォークして Issue を作成** を押してください。

### 右クリックから

GitHub 上のリポジトリへのリンクを右クリックし、**Fork して Issue を作成** を選びます。一覧ページからそのまま実行できます。

## 動作の流れ

1. 認証ユーザーとリポジトリ情報を取得
2. 自分のフォークがなければ `POST /repos/{owner}/{repo}/forks` で作成し、準備できるまで待つ
3. Issues が無効なら `PATCH /repos/{owner}/{repo}` で有効化
4. `POST /repos/{owner}/{repo}/issues` で Issue を作成
5. 作成した Issue を開く

自分のリポジトリ（フォークでないもの）では実行できません。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークンの保存 |
| `tabs` | 表示中のリポジトリの取得、Issue を開く |
| `contextMenus` | 右クリックメニュー |
| `notifications` | 右クリック実行の結果通知 |
| `https://api.github.com/*` | GitHub API |

## 制限

- GitHub.com のみ（Enterprise 非対応）
- classic トークン前提（fine-grained トークンでの fork 作成は権限設定が煩雑なため）
- フォーク先に同名の別リポジトリがある場合はエラーになります
- 既定の Issue 本文は最小限です。内容は作成後に編集してください

## 開発

```powershell
node --test test/*.test.js
```

`extension/` を読み込んだまま、変更後に `chrome://extensions` で再読み込みします。ビルドはありません。

E2E（任意）は、拡張デバッグを有効にした Chrome を起動してから実行します。GitHub API は CDP でモックするため、実フォークやトークンは使いません。

```powershell
chrome --headless=new --remote-debugging-port=9333 `
  --user-data-dir=.chrome-profile --enable-unsafe-extension-debugging about:blank
node scripts/e2e.mjs
```

```
extension/
  manifest.json
  background.js          # API 呼び出し、右クリックメニュー、通知
  lib/github-api.js      # GitHub クライアントと fork→Issue の手順
  lib/repo.js            # URL / owner/repo の解析
  lib/defaults.js        # 既定のタイトル・本文
  popup/                 # ポップアップ UI
  content/               # リポジトリページのボタン
```

## ライセンス

[MIT](LICENSE)
