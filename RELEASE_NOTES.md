# リリースノート

## 0.4.2 (2026-12-02)

### 変更

- 右下の「Fork & Clone」ボタンを画面下端から 96px 上へ移動しました。
- ボタンの高さを 42px に広げ、押しやすくしました。
- トーストの表示位置をボタンに合わせて調整しました。

## 0.4.1 (2026-12-02)

Chrome Web Store 申請に向けた準備リリースです。拡張の機能・権限・ネイティブホストのプロトコルは 0.4.0 と同じです。

### 追加

- ストア用スクリーンショット 3 枚（1280x800）、Small promo tile（440x280）、Marquee（1400x560）と再生成スクリプト
- ストア掲載文案、データ利用回答、審査担当向け手順、提出チェックリスト
- コントリビューションガイド、行動規範、セキュリティポリシー、CHANGELOG、Issue/PR テンプレート
- 英語版 README

### 変更

- README を OSS プロジェクト向けに再構成
- プライバシーポリシーを日英併記に更新
- トークン設定の fine-grained に関する文言を「未検証・classic 推奨」に統一

### 既知の制限

- clone は Windows のみ対応です。
- Chrome Web Store 版でも、ネイティブホストは別途 `installer/setup.ps1` で登録する必要があります。

### 配布物の更新（2026-12-02）

- ストア用 ZIP は `manifest.json` から `key` を除去するようにしました（Chrome Web Store は `key` を受け付けません）。
- `installer/setup.ps1` は既定で開発版 ID `neflkgjegfcbdcjpaoomhlcganegkefm` とストア版 ID `ehpghgcbhmjfjhgdebndajepkahmfagj` の両方を許可します。
- ホスト ZIP と `SHA256SUMS.txt` を再生成して差し替えました。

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
