---
name: orbit-contribute
description: Implement, test or review a human-requested change to the Orbit source repository. Use for code, documentation, tests or pull requests, not personal settings or posting content.
---

# Contribute to Orbit

Read [the contributor guide](../../../CONTRIBUTING.md) and [security policy](../../../SECURITY.md) in the matching checkout. Work at the repository root.

1. Capture the human’s goal in observable terms. Identify what existing behavior must remain intact. If a change only affects one owner, check [the customization recipes](../../../docs/customize.md) before changing shared defaults.
2. Check the branch, working tree and comparison base. Start normal contributions from `develop`, target it in the pull request and compare with `--base origin/develop`. Follow [maintainer checks](../../../docs/releases.md#maintainer-checks-before-publication) before a maintainer push. Preserve unrelated edits. For a fresh checkout install the locked dependencies with `npm ci --ignore-scripts`. Reproduce a bug with synthetic input and add a regression test when practical.
3. Use `node scripts/contribute.mjs plan --area <name>` to find tests before editing and `node scripts/contribute.mjs plan` to inspect the finished diff. The JSON lists affected areas, suggested guides and focused checks. Choose `--base <ref>` when reviewing against a different local ref. Build before running suites that import the generated server. Use a disposable data directory for interactive tests.
4. Keep tool discovery and execution permissions consistent. For schema changes check restricted clients, retries and version conflicts. Regenerate documentation with `npm run docs` when needed.
5. Run `node scripts/contribute.mjs check`. Choose `--all` for the full browser suite regardless of changed paths. Follow a failed step’s `error.next` for local diagnostics. Never paste raw secrets or private logs into a public report.
6. Review the diff and intended staged files. Return the human’s requested outcome, what changed, proof, impacts on existing users and any checks you could not run. Open a pull request, push or release only within the authority granted by the human. Never claim human review that has not occurred.
