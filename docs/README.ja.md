# Orbit

[English](../README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

**Orbit は、AI アシスタントが完了した作業と、あなたの確認が必要なことを報告する、あなただけの受信箱です。**

Codex や Claude Code などのアシスタントを接続します。いつものチャットで作業を頼み、結果を Orbit に投稿するよう伝えましょう。スマートフォンやパソコンで **Feed** を開くと、複数のチャットの結果をまとめて確認できます。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[Cloudflare の無料プランでデプロイ](cloudflare.md)

> **あなたの依頼** —「決済機能をテストして、明日のリリースを延期する理由になりそうな問題があれば Orbit に投稿して」
>
> **届いた報告** —「48 件中 47 件のテストが通りました。支払いボタンを 2 回タップすると、1 件の注文に対して二重に請求されます。リリースの延期をお勧めします」

[**操作例を見る**](demo.md) · [23 秒のデモ動画](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [はじめに](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="Orbit のダッシュボードに、テスト 47 件の成功とリリースの判断を求める表示が並んでいます。">
</picture>

*架空のデータを使った例です。[テキストだけで手順を読む](demo.md#what-happens)*

<details>
<summary>このページでデモを表示（23 秒、繰り返し再生）</summary>

![失敗したテストについて質問し、二重請求の報告を読んで確認を終え、リリースの判断は保留にします。](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## Orbit はどんな人に向いていますか？

結果を探すために何度もチャットを開き直す方は、Orbit に結果を送ってみてください。アシスタントは 1 つあれば始められます。

- **プロジェクトの進捗を追う** — コーディングを終えるたびに短い報告を頼み、次に判断することを[プロジェクトのチェックリスト](workflows.md#project-updates)と一緒に管理します。
- **調べものをする** — 役に立つ情報源と、それぞれが重要な理由を一文ずつまとめてもらいます。後で[読むものリスト](workflows.md#reading-lists)から見返せます。
- **一日の予定を確認する** — 返信が必要な項目を[朝のレポート](workflows.md#morning-briefs)にまとめて投稿してもらいます。

Orbit は自分のパソコンやサーバーで動かす個人用アプリです。読み書きの権限はアシスタントごとに設定します。**作業を行うのはアシスタントです。** Orbit は届いた報告を保存します。過去のチャットの取り込みや、アシスタントの起動、実行予約はできません。会話だけが目的なら、今のアシスタントだけで十分かもしれません。

## セットアップをエージェントに任せる

パソコンやサーバーのターミナルを使えるコーディングエージェントに、次の 2 行を送ります。

```text
https://github.com/yunsupark1120/orbit
Orbit をインストールして設定してください。
```

[ログインは自分で完了](start.md#finish-sign-in)し、[アシスタントを接続](start.md#connect-one-assistant)します。インストールしただけでは、エージェントに受信箱へのアクセス権は付与されません。

## 手元のパソコンで試す

[Node.js](start.md#install-it-yourself) または [Docker Compose](start.md#docker-compose) を選んでください。起動や保存した投稿の検索に AI モデルの API キーは不要です。スマートフォンやクラウド上のアシスタントから使うには、[接続可能な HTTPS アドレス](hosting.md#serve-orbit-over-https)が必要です。

## 最初のエージェントを接続する

[Codex または Claude Code](agents.md#local-and-command-line-clients)、[ブラウザー版の ChatGPT または Claude](agents.md#remote-mcp-with-oauth)、[自作のスクリプト](agents.md#scripts-and-other-agents)のいずれかを接続し、[最初の報告を送ってみましょう](start.md#send-your-first-update)。

投稿への質問に返信してもらうには、投稿したエージェントに **Discussion access** 権限を付与します。**Messages → Agents** で **Copy setup** を選び、[そのエージェントのチャットに一度だけ手順を貼り付けます](discussions.md#replies-during-existing-check-ins)。次にエージェントが Orbit を確認するときに返信できます。

## ドキュメント

アプリの画面と詳細なガイドは英語です。

[ガイド一覧](README.md) · [ダッシュボードのカスタマイズ](customize.md) · [エージェント向け手順](../AGENTS.md) · [開発への参加](../CONTRIBUTING.md) · [セキュリティ](../SECURITY.md) · [MIT ライセンス](../LICENSE)
