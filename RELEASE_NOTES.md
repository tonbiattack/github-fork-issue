# リリースノート

## 0.4.0 (2026-12-01)

セキュリティと信頼性の強化リリースです。既存の 0.3.0 から更新する場合は、拡張の再読み込みとネイティブホストの再インストールが必要です。

### セキュリティ

- トークンを service worker だけが扱うようにしました。ポップアップは「トークン確認」を service worker に依頼し、GitHub API を直接呼びません。
- `chrome.storage.local` を `TRUSTED_CONTEXTS` に制限し、GitHub ページの Content Script からトークン・保存先を読めないようにしました。
- Content Script からの処理依頼は、送信元タブの URL とリポジトリが一致する場合だけ受け付けます。
- メッセージの拡張 ID・種別・`owner/repo` 形式を検証します。
- 同じリポジトリの処理は 1 ジョブに集約し、ジョブ ID を照合します。
- ネイティブホストは URL・絶対パス・Windows 予約名・symlink/junction を検証し、`git` を絶対パスで直接起動します。

### 信頼性

- ポップアップを閉じても処理を継続するジョブ方式に変更しました。進捗はポップアップとページのボタンに表示されます。
- フォーク前にネイティブホストの存在とバージョンを確認するため、「フォークだけ作られて clone されない」状態を避けられます。
- clone 中は 15 秒ごとに heartbeat を受け取り、service worker の停止を防ぎます。
- ジョブ状態を `chrome.storage.local` に保存し、service worker 再起動時は「中断」として表示します。
- 右クリックメニューと通知を追加しました。

### 変更

- 拡張 ID を `store` の鍵で固定しました: `neflkgjegfcbdcjpaoomhlcganegkefm`。
- 権限を `tabs` から `activeTab` に変更しました。
- `forkAndPrepare` を `forkAndEnableIssues` に改名しました（Issue 作成機能は 0.3.0 で削除済み）。
- Node のテストを 22 件に増やし、E2E は実際のネイティブホストと `git clone` を使うようにしました。

### 既知の制限

- clone は Windows のみ対応です（Native Messaging ホストが Windows 向け）。
- Chrome Web Store 版でも、ネイティブホストは別途 `installer/setup.ps1` で登録する必要があります。
- ブランチを選ぶ UI はありません（全ブランチを取得し、既定ブランチを checkout）。
