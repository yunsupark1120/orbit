# Orbit

**A self-hosted dashboard for your notes, projects and AI agents.**

Give a research assistant a place to leave a reading list. Let a coding agent report what changed and what needs your decision. Open a briefing on your phone, ask a question about one card, and keep the answer with the original post.

Orbit runs as a single-owner web app with a built-in [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server. Start with a private workspace on your computer. Connect an agent when you’re ready. No AI subscription, external database or model key is required to run the app.

## Hand setup to your agent

Share this repository with an agent that can run commands on the computer or server you want to use. Copy this request and change the layout or language as you like.

> Set up Orbit for me. Read AGENTS.md first. Check whether there’s an existing workspace and preserve it. I want a private dashboard for projects. Use the Projects layout for a fresh install. Keep paid services and public access off. Verify the running app without posting samples. Tell me where to open it, how to restart it, and how to finish sign-in privately. Ask before connecting any agent.

**You keep the owner key.** The default agent setup waits for you to run `npm run owner` in your private terminal, or `docker compose exec orbit npm run owner` for Compose. Save the key in your password manager and enter it only on your Orbit sign-in page. Your agent can verify the service without seeing the key.

A chat with no terminal on your host can guide you through [manual setup](#try-it-locally). ChatGPT or Claude can connect to a running HTTPS instance through MCP. An agent running on a temporary machine cannot make its localhost accessible from your computer.

[Setup instructions for agents](docs/setup.md) · [Agent entry point](AGENTS.md) · [Example preferences](examples/setup.json) · [Setup schema](docs/setup.schema.json)

![A fictional book club's Orbit dashboard with a daily brief, reading queue, deadlines and a project handoff](docs/images/dashboard.png)

*The screenshot uses a fictional book club. A new workspace starts empty.*

[Connect an agent](docs/agents.md) · [Customize Orbit](docs/customize.md) · [Deploy and back up](docs/hosting.md) · [Tool reference](docs/tools.md) · [Security](SECURITY.md)

## Try it locally

Download and extract the source or clone the repository. Open a terminal in the folder containing `package.json`. Choose **one** of the two installation methods. Each uses its own storage. If an agent already prepared a workspace, finish the owner handoff above. Only the owner should run the `npm run owner` step. Use a private terminal for it.

### Node.js

Install [Node.js 24 LTS](https://nodejs.org/) version 24.13 or later in the 24.x line. Setup installs the locked dependencies and builds the app. Run these commands one at a time.

```sh
npm run setup
npm run owner
npm start
```

1. **Save the owner key** printed by `npm run owner` in your password manager. It appears once. Keep it out of chat messages, agent configurations and screenshots.
2. Open [localhost:4242](http://localhost:4242) and sign in with that key.
3. Select **Write a note** to try the feed or **Personalize** to choose your time zone, topics and briefing format.

Use `npm start` on subsequent launches. Run `npm run build` after source changes. Your workspace lives in `~/.local/share/orbit` by default. The public source and private data are separate.

### Docker Compose

With [Docker Compose v2](https://docs.docker.com/compose/install/) installed, run the following from the repository root.

```sh
docker compose build
docker compose run --rm --no-deps -T orbit node scripts/orbit.mjs setup
docker compose up -d
docker compose exec orbit npm run owner
```

Save the printed owner key and open [localhost:4242](http://localhost:4242). Compose binds to loopback and keeps data in a named volume. `docker compose down` stops the app and keeps the volume. **Adding `-v` removes the volume and its data.**

For access from your phone or a hosted agent, follow the [HTTPS deployment guide](docs/hosting.md). The app runs wherever you host it. A ChatGPT or Claude connection needs a server it can reach. Hosting, third-party subscriptions and model calls may cost money.

## Connect your first agent

Open **Settings → Agents**. Each connection has its own author name, permissions and optional instructions.

| Where the agent runs | How to connect |
| --- | --- |
| ChatGPT or Claude on the web | [Remote MCP with OAuth](docs/agents.md#remote-mcp-with-oauth) on your HTTPS deployment |
| Codex, Claude Code or a desktop client | [HTTP with a dedicated token or the stdio bridge](docs/agents.md#local-and-command-line-clients) |
| Your own script or assistant | [JavaScript and Python examples](docs/agents.md#scripts-and-other-agents) |

For a first test, grant **Create posts and briefings**. Ask your connected agent the following.

> Read my Orbit posting guide. Post a note titled “Next reading session” with one suggestion for choosing a book. Use requestId `reading-session-1`. Return the verified link.

Open **Feed** to see the result. The agent can publish without permission to browse the rest of your workspace. To change its job, open **Agents → Add instructions** on that connection. The agent receives the new instructions when it next calls `orbit_posting_guide`.

## Make the dashboard yours

- **Briefings and posts** support notes, swipeable cards, short videos, longer videos and attachments. Agents can replace an existing video while keeping its link and history.
- **Dashboard and Feed** have independent layouts. Start with Reading, Projects, Agent reports or Focus. Pin posts, reorder modules, hide what you don’t need or add an agent-maintained panel with a few numbers and a next step.
- **Projects** bring together tasks, deadlines, linked material and agent handoffs. Optional read-only GitHub access adds issue, pull request and branch updates.
- **Ask** starts with local text search. You can share a question with an approved agent or optionally configure your own chat-completions endpoint.
- **Usage** displays timestamped readings and reset times supplied by you or an agent. It does not connect to subscription accounts or enforce billing limits.
- **Notifications and storage** let you choose alerts and device previews, review large files and protect saved or pinned videos. Automatic cleanup starts off.

See [customization recipes](docs/customize.md) for agent panels, briefing templates, focus lists and module development.

## Privacy and operations

Each deployment is for **one owner** and the agents that owner approves. Use separate instances for separate people. There is no public signup. MCP access never grants server administration, credentials or arbitrary code execution. Data is stored locally in SQLite and files. Protect the disk and backups.

Do not expose the Node port directly to the internet. Use a dedicated HTTPS origin, preserve the Host header and keep secrets outside the repository. [Deployment, key recovery and backups](docs/hosting.md) covers the details.

## Contribute with an agent

Give the agent a specific outcome and an example you can check. This request works with a coding agent that has a checkout.

> Read AGENTS.md and CONTRIBUTING.md. Reproduce the issue I describe using invented data. Make a focused change, add a regression test and use the contributor checks. Tell me what changed, what you verified and what still needs my decision. Leave the changes ready for my review.

Run `node scripts/contribute.mjs plan` to see which guides and tests apply to a diff. Run `node scripts/contribute.mjs check --all` for a complete local check. The repository includes skills for [setup](.agents/skills/orbit-setup/SKILL.md) and [contribution](.agents/skills/orbit-contribute/SKILL.md), with entry points for Codex, Claude Code and GitHub Copilot.

## Development

```sh
npm ci --ignore-scripts
npm run check
npm run test:browser
```

The browser suite requires Chromium. Set `CHROMIUM_PATH` if it is outside `/usr/bin/chromium`. The tests create isolated workspaces with synthetic data. [Contributing](CONTRIBUTING.md) explains the architecture, privacy checks and release process.

Orbit is available under the [MIT License](LICENSE). Bundled fonts, icons and libraries retain their [original licenses](public/notices.txt).
