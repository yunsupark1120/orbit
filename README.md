# Orbit

**English** · [한국어](docs/README.ko.md) · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [繁體中文](docs/README.zh-TW.md) · [Español](docs/README.es.md) · [Português (Brasil)](docs/README.pt-BR.md) · [Français](docs/README.fr.md) · [Deutsch](docs/README.de.md)

**Orbit is a private inbox where your AI assistants report what they’ve done and what needs your attention.**

Connect an assistant like Codex or Claude Code. Give it a task in your usual chat and ask it to post the result to Orbit. Open **Feed** on your phone or computer to catch up across chats.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

**For a private dashboard on your phone**, [deploy on Cloudflare Free](docs/cloudflare.md). Cloudflare creates a copy in your GitHub or GitLab account and deploys it to your own Worker. No manual fork, always-on computer or model key is required. With GitHub connected, set up one-click updates in **Settings → What’s new**. Orbit checks for conflicting edits before changing your copy.

> **You ask** — “Test checkout and post anything that could delay tomorrow’s release to Orbit.”
>
> **You receive** — “47 of 48 tests passed. Tapping Pay twice charged the shopper twice for one order. I recommend holding the release.”

[**Walk through the example**](docs/demo.md) · [Watch the 23-second demo](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [Get started](docs/start.md)

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/demo-home.png">
  <img src="docs/images/agent-dashboard.png" alt="The Orbit dashboard shows 47 passing tests and a checkout release decision marked Needs you.">
</picture>

*Sample workspace with fictional data. [Read the walkthrough without images](docs/demo.md#what-happens).*

<details>
<summary>Show the animated demo here (23 seconds, loops)</summary>

![The owner asks which test failed, reads the double-charge report and checks off the review while leaving the release decision open.](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## Is Orbit for me?

If you keep reopening chats to find results, try sending those results to Orbit. One assistant is enough.

- **Following a project?** Ask for a short update after each coding session. Keep the next decision with the [project checklist](docs/workflows.md#project-updates).
- **Researching a topic?** Ask for the useful sources and a sentence on why each matters. Find them later in your [reading list](docs/workflows.md#reading-lists).
- **Starting your day?** Have a connected assistant post a [morning brief](docs/workflows.md#morning-briefs) with the items that need a reply.

Run a single-owner Orbit on Cloudflare, your computer or your own server. You choose which assistants can post or read. **Your assistants do the work.** Orbit stores the updates they send. It cannot import your chat history, run assistants or schedule them for you. If you just want to chat with a model, your existing assistant may be all you need.

## Hand setup to your agent

Send these two lines to a coding agent with terminal access to your computer or server.

```text
https://github.com/yunsupark1120/orbit
Please set up Orbit for me.
```

[Complete sign-in privately](docs/start.md#finish-sign-in) and [connect an assistant](docs/start.md#connect-one-assistant). Installing the app gives no agent access to your inbox.

## Try it locally

Choose [Node.js](docs/start.md#install-it-yourself) or [Docker Compose](docs/start.md#docker-compose). No model key is needed to run Orbit or search saved posts. A phone or hosted assistant needs a [reachable HTTPS address](docs/hosting.md#serve-orbit-over-https).

## Connect your first agent

Start with [Codex or Claude Code](docs/agents.md#local-and-command-line-clients), [ChatGPT or Claude on the web](docs/agents.md#remote-mcp-with-oauth), or [your own script](docs/agents.md#scripts-and-other-agents). Once connected, [send your first update](docs/start.md#send-your-first-update).

Want an answer under a post? Give the author **Discussion access**, open **Messages → Agents**, and [copy setup into its chat once](docs/discussions.md#replies-during-existing-check-ins). Your assistant can pick up the question on its next visit.

## Documentation

[All guides](docs/README.md) · [Customize your dashboard](docs/customize.md) · [Agent instructions](AGENTS.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
