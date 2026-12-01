# Privacy practices — 回答メモ

Chrome Web Store の「Privacy practices」タブで聞かれる内容の整理です。提出画面の文言が変わった場合は、画面を優先してください。

## 収集・使用するデータ

| データ種別 | 使用 | 理由 |
| --- | --- | --- |
| Authentication information | はい | ユーザーが入力した GitHub トークンを保存し、GitHub API の認証に使う |
| Personally identifiable information | いいえ | 氏名・メール・住所などは取得しない。GitHub のログイン名は認証確認の表示に使うが保存しない |
| Health information | いいえ | — |
| Financial and payment information | いいえ | — |
| Personal communications | いいえ | メール・チャット等は読まない |
| Location | いいえ | — |
| Web history | いいえ | 履歴 API は使わない。現在タブの URL のみ |
| User activity | いいえ | クリック・閲覧の記録・送信をしない |
| Website content | いいえ | GitHub ページの DOM 本文は読まない。URL とリポジトリ名のみ |

## データの取り扱い

- **保存場所**: `chrome.storage.local`（端末内）。開発者のサーバーは存在しない。
- **送信先**: `https://api.github.com` と、端末内のネイティブホストのみ。
- **販売・第三者提供**: なし。
- **広告・与信・保険**: 使用しない。
- **保持期間**: トークンと保存先はユーザーが削除するまで。ジョブ状態は完了後 15 分で削除。
- **削除方法**: 拡張の「トークンを削除」、または拡張のアンインストール。

## Limited Use の説明文（下書き）

```text
The extension uses the GitHub token only to call the GitHub REST API on the
user's behalf: verify the authenticated user, create a fork, and enable Issues
on that fork. The token is stored locally in chrome.storage.local, is never
sent to the developer, and is never sold or shared. The clone folder is passed
only to the local native host to run git clone. No analytics, advertising, or
tracking is performed.
```

## プライバシーポリシーとの整合

- ポリシー: https://tonbiattack.github.io/github-fork-issue/privacy.html
- ポリシーには、保存する情報、送信先、保持、削除、権限の用途を記載済み。
- 認証情報を「収集する」と回答する場合、ポリシーの「収集・保存する情報」と一致する。
- 「収集しない」と回答する場合は、少なくとも「端末外へ送信しない」ことをポリシーに明記する必要がある。現在のポリシーは送信先（api.github.com）を明記しているため、「はい」が安全。

## 提出前チェック

- [ ] プライバシーポリシー URL が HTTP 200 で開く
- [ ] ポリシーの最終更新日が現在の実装と一致
- [ ] データ利用の回答とポリシーが矛盾しない
- [ ] リモートコード「なし」を選択
- [ ] Single purpose を記入
- [ ] 各権限の justification を記入
