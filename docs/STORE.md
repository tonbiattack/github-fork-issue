# Chrome Web Store 公開メモ

## 提出物

- `npm run build:store` で `dist/github-fork-issue-<version>.zip` を作る。
- ZIP のルートに `manifest.json` があること（`extension/` フォルダごと入れない）。
- `store/extension-key.pem` は **ZIP に入れない**。リポジトリにもコミットしない（`.gitignore` 済み）。
- 拡張 ID は `manifest.json` の `key` で固定: `neflkgjegfcbdcjpaoomhlcganegkefm`。
- ZIP には秘密情報、開発用ファイル、実行ファイル、リモートコードを含めない。`scripts/build-store.ps1` は `.pem` と `.map` を除外し、`extension/` の中身だけを入れる。

## ストア掲載情報（下書き）

- 名前: GitHub Fork & Issue
- 短い説明: GitHub のリポジトリを全ブランチごとフォークし、Issues を有効化して、保存したフォルダへ clone します。
- 詳細説明（下書き）:

  > GitHub のリポジトリページに表示される「Fork & Clone」ボタンから、1 クリックで次の処理を行います。
  >
  > 1. リポジトリを自分のアカウントへフォーク（main だけでなく全ブランチ）
  > 2. フォークの Issues を有効化
  > 3. 保存した親フォルダへ `git clone`
  >
  > GitHub の Personal Access Token（classic、`public_repo` または `repo`）が必要です。トークンは端末内にのみ保存し、GitHub API 以外へ送信しません。
  >
  > clone には Windows と Git for Windows、別途 Native Messaging ホストのインストールが必要です。本拡張は GitHub 非公式のツールであり、GitHub, Inc. とは関係ありません。

- カテゴリ: Developer Tools
- 言語: 日本語
- プライバシーポリシー URL: GitHub Pages で `docs/privacy.html` を公開した URL
  （例: `https://tonbiattack.github.io/github-fork-issue/privacy.html`）
- スクリーンショット: `docs/popup.png` を 1280x800 などのストア要件に合うよう配置

## 権限の説明文（審査用）

- `storage`: トークン、保存先フォルダ、ジョブ状態を端末内に保存するため。
- `activeTab`: ポップアップを開いたとき、表示中の GitHub リポジトリを特定するため。
- `contextMenus`: リポジトリリンクの右クリックから実行するため。
- `notifications`: 右クリック実行の結果を通知するため。
- `nativeMessaging`: ローカルのネイティブホスト経由で `git clone` するため。
- `https://api.github.com/*`: フォーク作成、Issues 有効化、ユーザー確認のため。

## 審査担当向けセットアップ・テスト手順

1. Windows 10/11 に Chrome と Git for Windows を用意する。
2. `fork-issue-host-<version>-windows-amd64.zip` を展開し、`installer\setup.ps1` を実行する（管理者権限不要）。
3. `chrome://extensions` でデベロッパーモードを有効にし、ZIP を展開した `extension` フォルダを「パッケージ化されていない拡張機能」として読み込む。拡張 ID が `neflkgjegfcbdcjpaoomhlcganegkefm` になることを確認する。
4. 拡張の「トークン設定」で、`public_repo` スコープの classic PAT を保存する。clone 先（例: `C:\Temp\fork-issue-test`）を保存する。
5. `https://github.com/octocat/Spoon-Knife` を開き、右下の「Fork & Clone」を押す。フォーク、Issues 有効化、`C:\Temp\fork-issue-test\Spoon-Knife` への clone を確認する。
6. 同じリポジトリでもう一度押し、二重フォーク・二重 clone にならないことを確認する。
7. `installer\setup.ps1 -Uninstall` を実行し、レジストリ `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.tonbiattack.fork_issue` とインストール先が消えることを確認する。

## 審査時の注意

- Native Messaging はストア版だけでは完結しない。README とストア説明に、別途インストーラーが必要であることを明記する。
- トークンはユーザーが入力する。拡張がトークンを自動取得したり、外部サーバーへ送ったりしないことを説明する。
- `activeTab` と Content Script の `matches` の関係を説明する（GitHub.com 上でのみ動作）。
- Private リポジトリを扱う場合、`repo` スコープが必要であることを説明する。
- リモートコードは無い。すべての JavaScript は ZIP に同梱され、`eval` や外部スクリプトの読み込みを行わない。
- ネイティブホストはコード署名していない。SHA-256 チェックサムを Releases に添付する（署名は将来の検討事項）。

## リリース前チェック

- [ ] `node --test test/*.test.js` が通る
- [ ] `native-host` で `go test ./...` / `go vet ./...` が通る
- [ ] `node scripts/e2e.mjs` が通る（実 Chrome + 実ネイティブホスト）
- [ ] `manifest.json` の version を上げた
- [ ] `RELEASE_NOTES.md` を更新した
- [ ] `docs/popup.png` を最新 UI で撮り直した
- [ ] `store/extension-key.pem` をバックアップした（失うと ID を維持できない）
- [ ] `dist/github-fork-issue-<version>.zip` の内容を監査した
- [ ] `fork-issue-host-<version>-windows-amd64.zip` と `SHA256SUMS.txt` を Releases に添付した

## 未解決・オーナー判断

- Chrome Web Store への実際の申請はオーナーが行う。本リポジトリには申請後の審査結果を記録する。
- ネイティブホストのコード署名（Authenticode）は未実施。SmartScreen の警告が出る可能性がある。
- Chrome Web Store 版の Native Messaging は、ストア外のインストーラーに依存する。ストアポリシー上の説明は上記のとおり。
- GitHub Enterprise / GitHub.com 以外のホストには対応しない。
