# GitHub Fork &amp; Issue

GitHub のリポジトリページから **1 クリックでフォークし、そのフォークの Issues を有効化**する Chrome 拡張です。

フォークは既定で Issues が無効になっています。この拡張はフォーク後に Issues を有効化し、そのまま Issues ページを開きます。必要なら同じ画面から Issue まで作成できます。

![ポップアップ](docs/popup.png)

## できること

- リポジトリページ右下の **Fork & Issues** ボタンから実行
- リポジトリへのリンクを右クリック → **Fork して Issues を有効化**
- ツールバーのポップアップから、任意で Issue のタイトル・本文も指定
- 既に自分のフォークがある場合は再利用（二重フォークしない）
- Issues が既に有効なら余計な API 呼び出しをしない
- 完了後にフォークの Issues ページ（Issue を作った場合はその Issue）を新しいタブで開く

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

右下の **Fork & Issues** を押すと、フォークと Issues の有効化が始まり、フォークの Issues ページが新しいタブで開きます。

### ポップアップから

拡張アイコンを開くと、表示中のリポジトリが自動で入力されます。

- そのまま **フォークして Issues を有効化** を押す
- **フォーク後に Issue も作成する** にチェックすると、タイトルと本文を編集して Issue まで作成できます

### 右クリックから

GitHub 上のリポジトリへのリンクを右クリックし、**Fork して Issues を有効化** を選びます。一覧ページからそのまま実行できます。

## 動作の流れ

1. 認証ユーザーとリポジトリ情報を取得
2. 自分のフォークがなければ `POST /repos/{owner}/{repo}/forks` で作成し、準備できるまで待つ
3. Issues が無効なら `PATCH /repos/{owner}/{repo}` で有効化
4. Issue 作成を指定した場合だけ `POST /repos/{owner}/{repo}/issues` で作成
5. Issues ページ、または作成した Issue を開く

自分のリポジトリ（フォークでないもの）では実行できません。

## 権限

| 権限 | 用途 |
| --- | --- |
| `storage` | トークンの保存 |
| `tabs` | 表示中のリポジトリの取得、Issues / Issue を開く |
| `contextMenus` | 右クリックメニュー |
| `notifications` | 右クリック実行の結果通知 |
| `https://api.github.com/*` | GitHub API |

## 制限

- GitHub.com のみ（Enterprise 非対応）
- classic トークン前提（fine-grained トークンでの fork 作成は権限設定が煩雑なため）
- フォーク先に同名の別リポジトリがある場合はエラーになります
- Issue を自動で作る場合の本文は最小限です。内容は作成後に編集してください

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
  lib/github-api.js      # GitHub クライアントと fork→Issues 有効化の手順
  lib/repo.js            # URL / owner/repo の解析
  lib/defaults.js        # 任意の Issue 作成時の既定タイトル・本文
  popup/                 # ポップアップ UI
  content/               # リポジトリページのボタン
```

## ライセンス

[MIT](LICENSE)
