# Chrome Web Store 公開準備

Chrome Web Store への申請に必要なものは、このリポジトリ内で完結するようにしてあります。実際の申請・公開はオーナーが行います。

## 提出物

| 用途 | ファイル | 備考 |
| --- | --- | --- |
| ストア用パッケージ | `dist/github-fork-issue-<version>.zip` | `npm run build:store` で生成。ZIP のルートに `manifest.json` |
| ネイティブホスト | `dist/fork-issue-host-<version>-windows-amd64.zip` | `scripts/build-release.ps1` で生成。Go 不要の exe 入り |
| チェックサム | `dist/SHA256SUMS.txt` | Releases に添付 |
| スクリーンショット | `docs/store/screenshot-1..3-1280x800.png` | 1280x800 PNG |
| プロモ画像 | `docs/store/small-promo-440x280.png` | 任意 |
| Marquee | `docs/store/marquee-1400x560.png` | 任意 |
| プライバシーポリシー | `docs/privacy.html` | Pages で公開 |
| 掲載文案 | `docs/store/listing-ja.md` | 各入力欄に貼る |
| データ利用回答 | `docs/store/privacy-practices.md` | 判断の根拠 |
| 審査担当向け | `docs/store/reviewer-notes.md` | 英語。申請フォームの「審査用の手順」に貼る |

ZIP のルートに `manifest.json` があること（`extension/` フォルダごと入れない）。`store/extension-key.pem` は ZIP にもリポジトリにも含めない（`.gitignore` 済み）。ストア用 ZIP では `manifest.json` から `key` を除去する（ストアは `key` を受け付けない）。ソースの `manifest.json` は unpacked 開発版の ID `neflkgjegfcbdcjpaoomhlcganegkefm` を固定するために `key` を残す。ストア版 ID は `ehpghgcbhmjfjhgdebndajepkahmfagj`（`store/store-extension-id.txt`）。

## 申請前の確認

- [ ] Chrome Web Store の開発者アカウントを登録済み（初回 $5、2 段階認証）
- [ ] 連絡先メールアドレスを確認済み
- [ ] `manifest.json` と `package.json` の `version` を更新した
- [ ] `RELEASE_NOTES.md` / `CHANGELOG.md` を更新した
- [ ] `npm test` が通る
- [ ] `cd native-host; go test ./...; go vet ./...` が通る
- [ ] E2E（`node scripts/e2e.mjs`）が通る
- [ ] `npm run build:store` で ZIP を生成し、中身を監査した（15 ファイル、`manifest.json` に `key` が無い、`.pem`、`store/`、`test/`、`node_modules`、exe が無い）
- [ ] プライバシーポリシー URL が HTTP 200 で開く
- [ ] `docs/store/*.png` が 1280x800 / 440x280 / 1400x560 である
- [ ] ストア掲載文の短い説明が 132 文字以内
- [ ] 権限の justification が実装と一致している
- [ ] リモートコードが無いことを確認した
- [ ] `store/extension-key.pem` をバックアップした（失うと開発版 ID を維持できない）
- [ ] Native Host の `allowed_origins` に開発版とストア版の両 ID が入っている
- [ ] GitHub Releases にホスト ZIP と `SHA256SUMS.txt` を添付した

## 申請手順

1. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) を開く
2. **New item** → `dist/github-fork-issue-<version>.zip` をアップロード
3. **Store listing** に `docs/store/listing-ja.md` の内容を入力
   - 名前、短い説明、詳細説明、カテゴリ（Developer Tools）、言語（日本語）
   - ホームページ、サポート URL、プライバシーポリシー URL
   - スクリーンショット 3 枚、Small promo tile
4. **Privacy practices** に `docs/store/privacy-practices.md` の回答を入力
   - Single purpose
   - 権限の justification（`storage`、`activeTab`、`contextMenus`、`notifications`、`nativeMessaging`、`api.github.com`、`github.com`）
   - データ利用（認証情報: はい）
   - リモートコード: なし
5. **Distribution** を Public、無料、全地域に設定
6. **Test instructions** に `docs/store/reviewer-notes.md` の「Setup」「Test the main flow」を貼る
7. 審査に提出

## 審査で聞かれやすい点

- **Native Messaging がストア外のインストーラーに依存する**: ストア説明と審査手順に明記済み。clone を使わない場合はホスト不要。
- **Windows 専用の clone**: フォークと Issues は Chrome デスクトップなら OS を問わない。clone は Windows + Git for Windows + ホストが必要。
- **`github.com` の Content Script**: リポジトリページにボタンを出すためだけに使用。DOM 本文は読まない。
- **`activeTab` と Content Script の関係**: `activeTab` はポップアップ時の現在タブ URL 取得、Content Script は GitHub 上のボタン表示に使う。
- **トークンの保存**: `chrome.storage.local` に平文。`TRUSTED_CONTEXTS` に制限し、Content Script から読めない。開発者サーバーへ送らない。
- **リモートコード**: なし。`eval` / 外部スクリプト / リモート設定なし。
- **ネイティブホストの署名**: 未署名。SHA-256 を Releases に添付。SmartScreen の警告が出る可能性を説明する。

## 公開後

- [ ] ストアの URL を README のバッジ・冒頭に追加
- [ ] `manifest.json` の `homepage_url` をストア URL に更新（任意）
- [ ] ストアのレビュー・クラッシュ報告を確認
- [ ] 更新時は `version` を上げ、同じ手順で申請
- [ ] ストア版の ID と Native Host の `allowed_origins` が一致していることを確認

## 未解決・オーナー判断

- Chrome Web Store への実際の申請はオーナーが行う。
- ネイティブホストのコード署名（Authenticode）は未実施。SmartScreen の警告が出る可能性がある。
- Chrome Web Store 版の Native Messaging は、ストア外のインストーラーに依存する。ストアポリシー上の説明は上記のとおり。
- GitHub Enterprise / GitHub.com 以外のホストには対応しない。
