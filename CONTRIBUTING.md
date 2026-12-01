# Contributing

`GitHub Fork & Issue` への関心ありがとうございます。バグ報告・機能提案・Pull Request を歓迎します。

## 行動規範

参加する前に [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) をお読みください。

## 開発環境

- Windows 10/11（ネイティブホストのテストに必要）
- Node.js 20 以降
- Go 1.24 以降
- Chrome 116 以降
- Git for Windows

```powershell
git clone https://github.com/tonbiattack/github-fork-issue.git
cd github-fork-issue

# 拡張のユニットテスト
npm test

# ネイティブホスト
cd native-host
go test ./...
go vet ./...
go build -trimpath -o ..\bin\fork-issue-host.exe .\cmd\host
```

拡張はビルド不要です。`chrome://extensions` で `extension/` を読み込み、変更後に再読み込みしてください。

## 変更の流れ

1. Issue で目的を共有する（小さな修正は不要）
2. `main` からブランチを作る（例: `fix/popup-token-status`）
3. 変更とテストを追加する
4. `npm test`、`go test ./...`、`go vet ./...` を通す
5. 必要に応じて E2E（`node scripts/e2e.mjs`）を実行する
6. Pull Request を作成し、変更内容・検証方法・影響範囲を書く

## コーディング方針

- 拡張は依存ゼロの Vanilla JS（ES modules）を維持する
- 新しい権限を追加する場合は、必要性・代替案・審査への影響を PR に書く
- トークンを Content Script に渡さない。`chrome.storage.local` は `TRUSTED_CONTEXTS` のまま
- ユーザー入力を `innerHTML` に直接入れない。DOM は `textContent` と `createElement` で組み立てる
- ネイティブホストはシェルを介さず、引数を配列で `git` に渡す
- 既存のエラーメッセージは日本語で、利用者が次の行動を取れる文にする
- 秘密情報（トークン、`.pem`、個人パス）をコード・テスト・Issue・ログに含めない

## テスト

| 対象 | コマンド |
| --- | --- |
| 拡張ロジック | `npm test` |
| ネイティブホスト | `cd native-host; go test ./...; go vet ./...` |
| E2E | `node scripts/e2e.mjs`（Chrome と実ホストが必要） |

E2E は GitHub API を CDP でモックし、公開リポジトリ `octocat/Spoon-Knife` を一時フォルダへ clone します。実フォークや実トークンは使いません。

## Pull Request のレビュー基準

- 変更が単一目的にまとまっている
- テストが追加・更新されている
- 権限・通信先・保存データが増えていない（増える場合は説明がある）
- ストア審査に影響する変更（権限、リモートコード、データ利用）が明記されている
- UI 変更にはスクリーンショットがある

## リリース

メンテナが `RELEASE_NOTES.md` とバージョンを更新し、`scripts/build-store.ps1` / `scripts/build-release.ps1` で配布物を作成します。手順は [docs/STORE.md](docs/STORE.md) を参照してください。

## ライセンス

コントリビューションは [MIT License](LICENSE) の下で提供されます。
