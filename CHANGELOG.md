# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.2] - 2026-12-02

### Changed

- 右下の「Fork & Clone」ボタンを画面下端から 96px 上へ移動し、押しやすいサイズに調整
- トーストの表示位置もボタンに合わせて調整

## [0.4.1] - 2026-12-02

### Added

- Chrome Web Store 申請用の画像一式（1280x800 スクリーンショット 3 枚、Small promo tile、Marquee）と再生成スクリプト
- ストア掲載文案、データ利用回答、審査担当向け手順、提出チェックリスト
- OSS 向けドキュメント（CONTRIBUTING、CODE_OF_CONDUCT、SECURITY、CHANGELOG、Issue/PR テンプレート）

### Changed

- README を OSS プロジェクト向けに再構成し、英語版 README を追加
- プライバシーポリシーを日英併記に更新
- トークン設定の fine-grained に関する文言を「未検証・classic 推奨」に統一
- ストア用 ZIP では `manifest.json` から `key` を除去（ストアは `key` を受け付けない）
- Native Host の `allowed_origins` を開発版 ID とストア版 ID の両方に対応

### Fixed

- ストア版 ID `ehpghgcbhmjfjhgdebndajepkahmfagj` から Native Host を呼べない問題

## [0.4.0] - 2026-12-01

### Added

- Chrome Web Store 公開準備: 固定拡張 ID、プライバシーポリシー、ストア用スクリーンショット、審査用ドキュメント
- ポップアップを閉じても継続するジョブ API
- ネイティブホストの ping・バージョン確認、clone 進捗、heartbeat、再試行
- 右クリックメニューと通知
- Node / Go のテストと E2E

### Changed

- Content Script を SPA 遷移に対応（クリック時に URL からリポジトリを再解決）
- `tabs` 権限を `activeTab` に変更
- トークンを `TRUSTED_CONTEXTS` に制限
- ネイティブホストの URL・パス・junction 検証を強化
- 全ブランチをフォーク（`default_branch_only: false`）

### Fixed

- ポップアップを閉じると clone が中断する問題
- 古いリポジトリ URL のまま処理される問題
- 既存フォークの親リポジトリ不一致を検出できない問題
- ストア用 ZIP に開発ファイルが混入する問題

## [0.3.0] - 2026-11-30

### Added

- 保存先フォルダの記憶
- Clone locally
- 全ブランチフォーク

### Changed

- 1 ボタンで「フォーク → Issues 有効化 → clone」
- Issue 作成機能を削除（Issues の有効化のみ）

## [0.2.0] - 2026-11-29

### Added

- ネイティブホストによる `git clone`
- `Clone locally` ボタン

## [0.1.0] - 2026-11-28

### Added

- 初回リリース
- リポジトリページからのフォークと Issues 有効化
