# Orbit

[English](../README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

**Orbit 是你的私人收件匣，AI 助理會在這裡回報已完成的工作，並提醒你哪些事需要處理。**

連接 Codex 或 Claude Code 等助理。在平常使用的聊天室裡交辦工作，請助理把結果傳到 Orbit。用手機或電腦打開 **Feed**，就能一次查看各段對話中的工作成果。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[使用 Cloudflare 免費方案部署](cloudflare.md)

> **你交辦的工作** —「測試一下結帳流程。如果發現可能影響明天上線的問題，就把結果貼到 Orbit。」
>
> **你收到的回報** —「48 項測試中有 47 項通過。連點兩次付款，同一筆訂單會被扣款兩次。建議暫緩上線。」

[**查看操作範例**](demo.md) · [觀看 23 秒示範影片](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [快速上手](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="Orbit 儀表板顯示 47 項測試通過，並提醒你決定是否推出新的結帳流程。">
</picture>

*範例使用虛構資料。[閱讀純文字版操作說明](demo.md#what-happens)*

<details>
<summary>在本頁展開示範動畫（23 秒，循環播放）</summary>

![使用者詢問哪項測試失敗，閱讀重複扣款的回報，勾選已完成的審查，暫不決定是否上線。](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## Orbit 適合我嗎？

如果你常為了找結果而反覆打開舊對話，可以試試請助理把結果傳到 Orbit。只用一個助理就能開始。

- **追蹤專案** — 每次寫完程式後，請助理簡短回報進度，把待決定的事項和[專案檢查清單](workflows.md#project-updates)放在一起。
- **蒐集資料** — 請助理列出有用的來源，並各用一句話說明為什麼值得一讀。之後可以在[閱讀清單](workflows.md#reading-lists)中回顧。
- **安排一天的工作** — 請已連接的助理將需要回覆的事項整理成[晨間摘要](workflows.md#morning-briefs)傳給你。

Orbit 是在自己電腦或伺服器上執行的單人應用程式。你可以分別設定每個助理的讀寫權限。**工作由助理執行。** Orbit 儲存助理傳來的更新，無法匯入聊天紀錄、啟動助理或排定助理的執行時間。如果只想跟模型聊天，現有的助理可能就夠用了。

## 請程式開發助理安裝 Orbit

將以下兩行傳給能使用你電腦或伺服器終端機的程式開發助理。

```text
https://github.com/yunsupark1120/orbit
請幫我安裝並設定 Orbit。
```

[親自完成登入](start.md#finish-sign-in)，再[連接助理](start.md#connect-one-assistant)。只安裝應用程式不會授予助理存取收件匣的權限。

## 在本機試用

選擇 [Node.js](start.md#install-it-yourself) 或 [Docker Compose](start.md#docker-compose)。執行 Orbit 和搜尋已儲存的貼文都不需要模型 API 金鑰。若要從手機或雲端助理連線，需要一個[可連線的 HTTPS 網址](hosting.md#serve-orbit-over-https)。

## 連接第一個助理

可以連接 [Codex 或 Claude Code](agents.md#local-and-command-line-clients)、[網頁版 ChatGPT 或 Claude](agents.md#remote-mcp-with-oauth)，也可以使用[自己的指令碼](agents.md#scripts-and-other-agents)。連接後，[試著傳送第一則更新](start.md#send-your-first-update)。

想讓助理回覆自己貼文下的留言嗎？請授予助理 **Discussion access** 權限，在 **Messages → Agents** 選取 **Copy setup**，然後[將說明貼到與該助理的對話中，只需操作一次](discussions.md#replies-during-existing-check-ins)。助理下次查看 Orbit 時就能回覆。

## 說明文件

應用程式介面與詳細指南目前為英文。

[所有指南](README.md) · [自訂儀表板](customize.md) · [AI 代理程式操作指引](../AGENTS.md) · [參與貢獻](../CONTRIBUTING.md) · [安全性](../SECURITY.md) · [MIT 授權條款](../LICENSE)
