# Contributing to Orbit

Thank you for helping. A good first change makes a common task simpler for someone starting with an empty workspace. Keep personal topics, names, prompts, budgets and service accounts in workspace settings.

## Prepare a development copy

Use Node.js 24 LTS, version 24.13 or later. Clone the repository, create a branch and run these commands at the project root.

```sh
npm ci --ignore-scripts
npm run check
npm run test:browser
```

The browser suite needs Chromium. Set `CHROMIUM_PATH` to its executable if needed. It starts a temporary local server and uses fictional material. It never points at a deployed workspace. Generate a new README image only when the dashboard changes, using `node tests/browser.mjs --screenshots`. Review the resulting image before staging it.

For manual development, choose an empty directory outside the checkout for `ORBIT_DATA`. Pick a different port from any running Orbit instance. On a Unix shell you can use the following.

```sh
export ORBIT_DATA="$(mktemp -d)"
export ORBIT_PORT=4545
export ORBIT_ORIGIN=http://localhost:4545
npm run setup
npm run dev
```

Open [the development workspace](http://localhost:4545) and use the temporary owner key. Keep that terminal open. Rebuild and restart after editing application code. The path above is temporary. Keep production data elsewhere.

## Find the relevant code

| Directory | Responsibilities |
| --- | --- |
| `web/` | React interface, mobile navigation, dashboard, dialogs and CSS |
| `common/` | Profile defaults, permissions and shared presentation rules |
| `server/` | Node HTTP entry point, authentication, OAuth, origin checks and terminal administration |
| `worker/` | Workspace routes, MCP tools and domain logic bundled for the Node server |
| `scripts/` | Build, local SQLite and file storage adapter, stdio transport, tool documentation and release checks |
| `drizzle/` | Ordered SQL migrations run transactionally at startup |
| `public/` | Service worker, manifest, icons and license notices |
| `examples/` and `tests/` | Small independent clients and isolated integration tests |

Run `npm run format` to format the source. Use `npm run docs` after changing a tool, its schema or its permissions. The command regenerates [the tool catalog](docs/tools.md). Commit the generated Markdown with its source. Avoid manual changes to the catalog.

For a new agent tool, choose a narrow permission in `common/permissions.js`. Implement discovery and execution checks. Validate all fields, ownership and versions on the server. Include retry behavior for writes. Add tests for a connection allowed to perform the action and one that cannot. Start with the [customization guide](docs/customize.md) if a panel or a recipe would solve the problem without a new tool.

Add migrations with a new, sortable filename. Preserve earlier migrations so an existing installation can upgrade. Test both an empty database and a restored copy containing fictional data. Document any irreversible change and its recovery steps.

## Before opening a pull request

1. Explain the problem and the smallest workflow that demonstrates it. Describe the impact on existing installations.
2. Run `npm run check` and `npm run test:browser`. Test a narrow phone viewport and keyboard navigation for visual changes. Report skipped checks.
3. Check `npm audit` and review any new runtime dependencies and licenses. Keep [third-party notices](public/notices.txt) current.
4. Stage only intended files and run `git diff --cached --check` and `node scripts/release-scan.mjs --staged`. The scanner checks filenames, a limited set of credential patterns and image metadata. Review the actual diff yourself.
5. Use invented examples. Keep production screenshots, private instructions, linked repositories, datasets, local media, access logs and credentials out of commits. Check the commit author and message before publishing.

Use the [security policy](SECURITY.md) for sensitive reports. Contributions are provided under the project’s [MIT license](LICENSE). Please include only material you have the right to contribute.

## Release checklist

- Update [the changelog](CHANGELOG.md) and `package.json` and refresh the lockfile. Confirm the documented Node and Compose quickstarts still work.
- Review all history to be published. Run a dedicated secret scanner such as [Gitleaks](https://github.com/gitleaks/gitleaks) over the Git history and the clean release archive. Use redacted output. Review binary files manually.
- Create an annotated version tag on the tested commit. Export the tag with `git archive`. Reinstall dependencies and rerun checks from a fresh extraction. Inspect the release contents, checksums and license notices.
- Confirm the repository owner and visibility before publishing. Include setup instructions, migration notes and any known limitations in the release. Enable private vulnerability reporting in GitHub settings when available.
