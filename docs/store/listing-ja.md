# Chrome Web Store 掲載情報（日本語）

Chrome Web Store の各入力欄にそのまま貼れる文案です。文字数は 2026-12-02 時点のものです。

## 基本情報

| 項目 | 値 |
| --- | --- |
| 名前 | `GitHub Fork & Issue` |
| 短い説明 | `GitHub のリポジトリを全ブランチごとフォークし、Issues を有効化して、指定フォルダへ1クリックで clone する拡張です。` |
| カテゴリ | `Developer Tools` |
| 言語 | `日本語` |
| ホームページ | `https://github.com/tonbiattack/github-fork-issue` |
| サポート | `https://github.com/tonbiattack/github-fork-issue/issues` |
| プライバシーポリシー | `https://tonbiattack.github.io/github-fork-issue/privacy.html` |
| 料金 | 無料 |
| 公開範囲 | Public（審査通過後） |

短い説明の文字数: **56 文字**（上限 132 文字）。

## 詳細説明

```text
GitHub のリポジトリページから、フォーク → Issues の有効化 → ローカルへの clone を 1 クリックで行います。

■ できること
・リポジトリを自分のアカウントへフォーク（main だけでなく全ブランチ）
・フォークの Issues を有効化（Issue の作成は行いません）
・保存した親フォルダへ git clone
・保存先を記憶し、次回以降は 1 ボタンだけ
・既存のフォークは再利用し、二重フォークを防ぐ
・ポップアップを閉じても処理を継続
・ページ内ボタン、ツールバー、右クリックメニューから実行

■ 使い方
1. Chrome に拡張を追加
2. 拡張アイコン → トークン設定 → GitHub の classic トークン（public_repo または repo）を保存
3. 保存先フォルダ（例: C:\src）を保存
4. GitHub のリポジトリページ右下の「Fork & Clone」を押す

■ 必要なもの
・Google Chrome 116 以降（デスクトップ）
・GitHub の Personal Access Token（classic）
・clone を使う場合のみ: Windows 10/11、Git for Windows、別途ネイティブホストのインストール
  https://github.com/tonbiattack/github-fork-issue/releases

■ プライバシー
・トークンは端末内の chrome.storage.local にのみ保存
・通信先は api.github.com とローカルのネイティブホストだけ
・開発者のサーバー、アクセス解析、広告、トラッキングはありません
・詳細: https://tonbiattack.github.io/github-fork-issue/privacy.html

■ 注意
・本拡張は GitHub, Inc. の公式ツールではありません
・GitHub.com のみ対応（Enterprise 非対応）
・clone は Windows 専用です。フォークと Issues の有効化は Chrome デスクトップであれば OS を問いません
・fine-grained トークンは未検証です。classic トークンを推奨します
```

## 権限の説明（審査用）

| 権限 | 用途 | 代替できない理由 |
| --- | --- | --- |
| `storage` | トークン、保存先フォルダ、ジョブ状態を端末内に保存 | 毎回の再入力と、ポップアップを閉じた後の状態復元に必要 |
| `activeTab` | ポップアップを開いたとき、表示中のタブ URL からリポジトリを自動入力 | `tabs` 全体を要求せず、ユーザー操作時だけ現在タブを読むため |
| `contextMenus` | GitHub のリポジトリリンクを右クリックして実行 | 一覧ページから 1 操作で開始するため |
| `notifications` | 右クリック実行の完了・失敗を通知 | ポップアップを開かない経路で結果を伝えるため |
| `nativeMessaging` | ローカルのネイティブホストに `git clone` を依頼 | ブラウザからローカルファイルシステムへ clone する手段が他にないため |
| `https://api.github.com/*` | 認証ユーザー確認、フォーク作成、Issues 有効化 | GitHub の公開 REST API のみ使用 |
| `https://github.com/*`（Content Script） | リポジトリページに「Fork & Clone」ボタンを表示し、現在のリポジトリを読む | ページ上の操作を 1 クリックにするため。DOM の内容は収集しない |

## Single purpose

> Fork a GitHub repository, enable Issues on the fork, and clone it into a folder the user chooses — from one action on the repository page.

日本語:

> GitHub のリポジトリをフォークし、そのフォークの Issues を有効化し、ユーザーが指定したフォルダへ clone する、という単一の目的のための拡張です。

## リモートコード

**使用していません。**

- すべての JavaScript は ZIP に同梱
- `eval`、`new Function`、外部スクリプトの読み込みなし
- リモート設定・フィーチャーフラグなし
- Native Host は別配布のローカル実行ファイル（ストアパッケージには含まない）

## データ利用（Privacy practices）

| 質問 | 回答 |
| --- | --- |
| 個人を特定できる情報を収集するか | いいえ |
| 健康情報 | いいえ |
| 金融・支払い情報 | いいえ |
| 認証情報 | **はい**（GitHub トークンを端末内に保存し、api.github.com への認証に使う） |
| 個人的な通信 | いいえ |
| 位置情報 | いいえ |
| ウェブ履歴 | いいえ |
| ユーザーアクティビティ | いいえ |
| ウェブサイトのコンテンツ | いいえ（ページ本文は読まない。現在の URL のみ） |

認証情報の扱い:

- ユーザーが入力した GitHub トークンを `chrome.storage.local` に保存
- 送信先は `https://api.github.com` のみ（ユーザーの GitHub アカウントに対する操作）
- 開発者・第三者への送信、販売、広告利用はなし
- 拡張の削除または「トークンを削除」で消える

> [!IMPORTANT]
> Chrome Web Store のデータ利用回答は、提出時に画面の質問文を確認して選んでください。この表は判断の根拠を残すためのものです。認証情報を「収集しない」と答えると、プライバシーポリシーの記載と矛盾する可能性があります。

## スクリーンショット

| ファイル | サイズ | 内容 |
| --- | --- | --- |
| `docs/store/screenshot-1-1280x800.png` | 1280x800 | ヒーロー（ポップアップと特徴） |
| `docs/store/screenshot-2-1280x800.png` | 1280x800 | リポジトリページに追加される「Fork & Clone」ボタン |
| `docs/store/screenshot-3-1280x800.png` | 1280x800 | フォーク → Issues 有効化 → clone の 3 ステップ |

## プロモーション画像

| ファイル | サイズ | 用途 |
| --- | --- | --- |
| `docs/store/small-promo-440x280.png` | 440x280 | Small promo tile |
| `docs/store/marquee-1400x560.png` | 1400x560 | Marquee（任意） |

## 審査担当向け情報

[reviewer-notes.md](reviewer-notes.md) を参照してください。
