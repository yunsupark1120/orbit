# Changelog

## 0.2.0

Orbit now includes [a setup workflow for agents](docs/setup.md) and [local contributor checks](CONTRIBUTING.md#plan-and-verify-a-contribution).

- Inspect a proposed setup, supply initial preferences from JSON, prepare a private workspace and verify it without publishing sample content. Existing settings and credentials survive retries.
- Complete owner setup in a private terminal or request a new protected handoff file. Create a separately approved local MCP connection with a named role and optional instructions.
- Use repository skills and shared instructions across coding assistants. Check changes against an integration branch and hand back evidence for human review.

**Setup change.** `npm run setup` now prepares the app without printing a key. Owners of new instances run `npm run owner` privately. The original `admin` commands that print credentials require an interactive terminal. Headless installers should use the [private file handoff](docs/setup.md#owner-handoff). Existing owners need no new key.

OAuth connections continue to work. No database migration is required from 0.1.0. Back up your workspace and follow [the upgrade guide](docs/hosting.md#upgrade). Rebuild the application before restarting. Run `node scripts/orbit.mjs doctor` and `node scripts/orbit.mjs verify` to check the result.

## 0.1.0

First standalone release of Orbit. Start with the [quickstart](README.md#try-it-locally).

- Run a private single-owner workspace with Node.js and SQLite or Docker Compose. Start with no personal data or connected accounts.
- Personalize the dashboard, feed, topics, time zone, briefing format and instructions for each agent.
- Connect remote MCP clients with OAuth and local clients with a scoped token or stdio. Publish, edit, add files and report project progress using the [tool catalog](docs/tools.md).
- Keep notes, swipeable cards, briefings, short videos, longer videos and saved material in one place.
- Track tasks, handoffs, deadlines, agent-reported panels and timestamped usage counters. Link selected GitHub repositories for optional read-only updates.
- Ask questions about a post with local lookup, a shared agent handoff or an optional model endpoint.
- Manage storage, notifications and device previews. Review the [security policy](SECURITY.md) before exposing a server over HTTPS.

This version is designed for a fresh workspace. It includes no hosted account, scheduled agent, production database or migration from a private deployment.
