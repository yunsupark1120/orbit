# Run and maintain Orbit

[All guides](README.md) · [Get your first update](start.md)

For serverless hosting, follow [Deploy on Cloudflare Free](cloudflare.md). The disk and process instructions below apply to Node and Docker.

Orbit is a small, single-owner application. One Node.js process serves the React app and the MCP endpoint. SQLite and a directory of uploaded media live on the same machine. Choose a persistent local disk. A platform that discards its filesystem between requests will lose the workspace.

Start with [the local quickstart](start.md#install-it-yourself). This page covers a persistent installation. You can run Orbit without a paid host by keeping it local. A remote agent or phone needs a running, reachable server.

For an agent-managed first install, follow the [setup guide](setup.md). Owners can use a private terminal or [finish in their own browser](setup.md#browser-setup) with the installer’s approval. The local CLI and server must use the same origin and data directory.

## Choose where data lives

| Installation | Data location | Server process |
| --- | --- | --- |
| Node.js | `~/.local/share/orbit` or the absolute path in `ORBIT_DATA` | `npm start` after building |
| Docker Compose | The Compose project’s `workspace` volume mounted at `/data` | `docker compose up -d` |

The database contains posts, settings, conversation threads, token digests, sessions and project state. The data directory also contains `media/`, `internal/push/` and any SQLite journal files. Restrict access to the server account. Use an encrypted disk and encrypted backups if you store sensitive material.

Use one instance per owner. Keep the entire data directory outside the source checkout. Avoid network filesystems for SQLite and avoid running multiple replicas against one directory. Changing the Compose project name selects a different volume. An unexpectedly blank setup screen may mean the process started with a different data path.

## Settings

Copy `node.env.example` to `.env` if you need custom settings. It is ignored by Git. On Unix, set permissions with `chmod 600 .env`. Store secrets in your deployment platform’s secret manager where available. After editing, restart Node or run `docker compose up -d` to recreate the service.

| Variable | Default | Meaning |
| --- | --- | --- |
| `ORBIT_ORIGIN` | `http://localhost:4242` | Exact browser origin, including scheme and nonstandard port, with no path |
| `ORBIT_HOST` | `127.0.0.1` | Node listener. Compose listens inside the container and only publishes to host loopback. |
| `ORBIT_PORT` | `4242` | Local or host-side port. Update the local origin if you change this. |
| `ORBIT_DATA` | See above | Node data path. Compose uses its named volume. |
| `ORBIT_OAUTH_REDIRECTS` | Empty | Additional exact OAuth callback URLs, comma-separated |
| `ORBIT_GITHUB_TOKEN` | Empty | Optional read-only access to your selected repositories |
| `ORBIT_AI_URL` | Empty | Optional full chat-completions endpoint URL |
| `ORBIT_AI_TOKEN` | Empty | Optional bearer token for that endpoint |
| `ORBIT_AI_MODELS` | Empty | Comma-separated allowlist of model IDs |
| `ORBIT_AI_DAILY_REQUESTS` | `0` | Maximum model requests per UTC day, across the workspace |

`ORBIT_URL` and `ORBIT_AGENT_TOKEN` belong in **client processes**. They are unnecessary on the server. The owner key is generated locally and is never placed in the sample configuration.

## Serve Orbit over HTTPS

1. Set up a dedicated hostname and DNS record pointing to your server. Keep the application port reachable only from the reverse proxy. Only the HTTPS endpoint needs to be public.
2. Set `ORBIT_ORIGIN=https://orbit.example.org`, replacing the example with your address. Keep `ORBIT_HOST=127.0.0.1` for a native install using a proxy on that host.
3. Start Orbit. For a new install, initialize the owner key once using the [Node or Docker instructions](start.md#install-it-yourself). For Node, use a service manager with a non-root user, a persistent home and the repository as its working directory.
4. Configure a reverse proxy. An example [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) site block follows.

```caddyfile
orbit.example.org {
    reverse_proxy 127.0.0.1:4242
}
```

Preserve the incoming `Host`, `Origin`, `Authorization` and `Range` headers. Let the proxy terminate TLS. Avoid caching responses, recording request bodies or logging OAuth callback query strings. Do not serve the checkout or data directory as static files. If your proxy imposes upload limits, allow up to 48 MiB per request. Large web uploads use 8 MiB parts. Allow at least 90 seconds for optional model or repository checks.

5. Check discovery and the authentication boundary from a device outside the host.

```sh
curl -fsS https://orbit.example.org/.well-known/oauth-protected-resource/mcp
curl -fsS https://orbit.example.org/.well-known/oauth-authorization-server
curl -i https://orbit.example.org/mcp
```

Expect two JSON metadata documents and a `401` response with `WWW-Authenticate`. The main URL should show the owner login. No private data should be visible before sign-in. A `421` error usually means the proxy rewrote the Host header or the configured origin is wrong.

6. Sign in from your phone in a regular browser tab and choose **Settings → Install** or the browser’s install action. Installation needs HTTPS or localhost and is browser-dependent. The app needs a live connection for private content. It does not cache your posts for offline use.

For an all-private installation you may use a VPN and HTTPS. Hosted clients still need a route to the MCP server. Do not expose login keys or bearer tokens in URLs.

## Optional GitHub access

Create a fine-grained [GitHub personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) with a short expiry and only the repositories you intend to track. Use read access to metadata, contents, issues, pull requests, checks and commit statuses where available. Do not enable write permissions. Organization policies can require separate approval.

Store the token as `ORBIT_GITHUB_TOKEN` on the server. Restart Orbit. Open **Projects**, choose the GitHub connection action and select one repository or paste `owner/repository`. The picker requests recent repository names. Only repositories you connect have their snapshots stored.

Orbit uses fixed read-only GitHub GraphQL queries. It requests metadata such as titles, branches, checks and issue states. It does not read file contents, issue bodies or comments. Check results may be incomplete with limited permissions. A failed refresh keeps the original observation time and displays an error. Entering the app can refresh linked projects that have not been checked in ten minutes. You can also refresh manually.

When the token expires, replace it on the server and restart. Removing the token stops new requests. Disconnect a repository in the app to remove its tracking association. Handwritten notes and project history remain yours.

## Optional model replies

The local **From post** lookup and MCP connection need no model endpoint. To enable direct replies, configure a server you trust that accepts OpenAI-compatible `POST /v1/chat/completions` requests and non-streamed responses.

```dotenv
ORBIT_AI_URL=http://127.0.0.1:11434/v1/chat/completions
ORBIT_AI_MODELS=my-local-model
ORBIT_AI_DAILY_REQUESTS=10
```

Replace the model ID with one your provider actually serves. The example assumes a model on the same host as the Node process. Loopback in Docker refers to the container itself. For a remote model use an HTTPS URL and set `ORBIT_AI_TOKEN` privately if required. Orbit rejects a configured endpoint without model IDs and a positive request limit.

Select **Ask AI**, choose a model and review the confirmation. The endpoint can receive the question, saved post text, linked context and recent answered turns. Only approve material you may share. Model calls are unavailable to MCP tools. A failed or timed-out attempt counts toward the daily cap. Orbit does not retry automatically.

**The request count is not a dollar limit.** A provider may charge for input, output or other services. Set billing controls directly with your provider. The Usage module records separate observations you or your agent submit.

## Notifications and storage

- Under **Settings → Notifications**, choose categories and quiet hours. Enable this device and send a test on each device you want to use. On some mobile browsers you must install the app first.
- Lock-screen previews start off. Enabling them can expose titles and excerpts to people near your device. Disable notifications on a shared device before signing out. Browser services may delay or suppress delivery.
- Agent writes can trigger push delivery. Countdown and storage reminders are evaluated when Orbit refreshes alerts while open. There is no background scheduling service.
- Long video transfers use 8 MiB chunks. **Storage manager → Incomplete** shows unfinished uploads if any exist. After 24 hours without a new chunk, you can review and discard them manually. The size reflects confirmed chunks. Automatic cleanup skips incomplete transfers.
- Review **Settings → Storage manager** before enabling automatic deletion. The storage budget is a warning threshold. Set filesystem quotas on the host if you need a hard limit. A removed video may be impossible to restore without a backup.

## Recover access

Loss of the owner key requires access to the server. Run one of the following in the same instance that holds your data.

```sh
# Native Node
npm run admin -- rotate

# Docker Compose
docker compose exec orbit node server/admin.mjs rotate
```

Store the newly printed owner key right away. Rotation revokes sessions, pending grants, agent connections and registered push devices. Reconnect the agents and devices you still trust. Posts, files and settings remain.

If only one agent token leaked, revoke it under **Settings → Agents**. From the command line use `npm run admin -- list` and `npm run admin -- revoke CONNECTION_ID`. Rotate any provider credentials separately.

## Back up and restore

Stop writes first. Back up the **entire data directory**. The JSON export in Settings is convenient for reading your data and excludes files, credentials and conversations. It cannot restore a full installation.

### Native Node

Stop the server. On Unix, replace the source path if you changed `ORBIT_DATA`.

```sh
umask 077
mkdir -p "$HOME/orbit-backups"
tar -C "$HOME/.local/share/orbit" -czf "$HOME/orbit-backups/orbit-$(date +%Y%m%d-%H%M%S).tar.gz" .
```

Restart the service. To restore, extract a trusted backup into a **new, empty** directory with permissions `0700`. Point `ORBIT_DATA` at it. Start the matching release, verify posts, media and settings, then decide whether to switch over.

### Docker Compose

The following commands run in Bash. They stop Orbit while copying the named volume. The archive stays outside the repository.

```bash
set -euo pipefail
umask 077
mkdir -p "$HOME/orbit-backups"
backup="$HOME/orbit-backups/orbit-$(date +%Y%m%d-%H%M%S).tar.gz"
docker compose stop orbit
docker compose run --rm --no-deps -T orbit tar -C /data -cf - . | gzip > "$backup"
docker compose start orbit
tar -tzf "$backup"
```

For a recovery rehearsal, set `backup` to your trusted archive path. Use a unique Compose project name, a new volume and an unused port. Verify no project with that name already exists. Use a separate checkout without provider credentials. Keep the recovered copy private and disable any outbound integrations until you finish testing it.

```bash
export COMPOSE_PROJECT_NAME=orbit-recovery
export ORBIT_PORT=4244
export ORBIT_ORIGIN=http://127.0.0.1:4244
docker compose build
gzip -dc "$backup" | docker compose run --rm --no-deps -T orbit tar -C /data -xf -
docker compose up -d
```

Check `http://127.0.0.1:4244`. Never run two live copies with the same domain and credentials. A restored database may contain older valid grants and sessions. Rotate access before a recovery becomes production. Protect configuration secrets separately.

## Upgrade

1. Read the [changelog](../CHANGELOG.md) and make a backup. Keep the previous source version.
2. Stop the app, update to the chosen release and retain your data path or Compose project name.
3. For Node, run `npm ci --ignore-scripts`, `npm run build` and `npm start`. For Compose, run `docker compose up -d --build`.
4. Startup applies pending database migrations. Verify login, a known post, one attachment and a read-only agent call. To roll back a schema change, use the prior release with its matching backup.

If your network uses a trusted corporate TLS proxy, the Docker build accepts an optional BuildKit secret. Run `docker build --secret id=build_ca,src=/path/to/approved-ca.crt -t orbit-local .`. The certificate is mounted only while npm installs dependencies. Keep certificate verification enabled.
