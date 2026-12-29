---
name: orbit-setup
description: Install or verify an owner’s self-hosted Orbit dashboard from this repository, set initial preferences and hand off an approved agent connection. Use for deployment or setup requests, not routine posting.
---

# Set up Orbit

Use [the setup guide](../../../docs/setup.md) from the matching checkout. Work at the repository root. If the human already has an instance, start with `node scripts/orbit.mjs doctor` on that host or `node scripts/orbit.mjs verify --url <origin>`. Preserve existing data, layout and credentials.

**Choose a home.** Use the user’s chosen host and deployment method. If the only available machine is ephemeral, identify the persistence and reachability gap before calling it installed. Without preferences, a local, private instance with neutral defaults is sufficient. Ask only for missing decisions that affect reachability, costs, access or the owner’s data.

**Prepare.** For Node, inspect `node scripts/orbit.mjs plan`. Use `--layout` for a preset or `--config -` with JSON on standard input. Apply the same options to `setup`. For Docker, use the Compose recipe in the guide. Start the service in a durable environment or tell the owner how long a foreground process lasts. Read the structured result. Correct a reported error at its source before retrying.

**Hand off.** Keep the one-time key out of your transcript. Let the human run the private owner command. For an approved secret destination, Orbit can write a new protected file directly. Do not inspect it. Use [connection instructions](../../../docs/agents.md) for OAuth or an explicitly requested local role. Never grant yourself access as a side effect of installing Orbit.

**Verify.** Check the exact owner URL, access gate and OAuth metadata using `verify`. A healthy pending login has `ok: true` and `ready: false`. For a local agent, pass its approved file with `--agent-file` and expected `--role`. For OAuth, perform the read-only guide check in that client. Do not create a sample post unless asked.

Report the URL, persistence, restart command, verified checks, granted capabilities and remaining human action. Leave any requested but unavailable provider connection clearly identified.
