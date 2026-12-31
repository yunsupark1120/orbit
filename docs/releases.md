# Stable and development versions

For a dashboard you rely on, install the [latest release](https://github.com/yunsupark1120/orbit/releases/latest). For example, a person asking their agent to “set up Orbit” should get a tested release. A person asking to “try the next version” should get a separate test workspace.

| Goal | Source | How it changes |
| --- | --- | --- |
| Reproduce an exact installation | A stable tag such as `v0.3.0` | Fixed at the tested commit |
| Follow stable code and current documentation | [main](https://github.com/yunsupark1120/orbit/tree/main) | Releases, urgent fixes and documentation |
| Try upcoming features or contribute | [develop](https://github.com/yunsupark1120/orbit/tree/develop) | Work for the next release, with a version like `0.4.0-dev.0` |
| Prepare a release | Temporary `release/X.Y.Z` branch | Stabilization, version and release notes only |

A development version can change between commits. Record the commit as well as the version in bug reports. Installing a release never requires joining the development branch.

## See what changed

Open **Settings → What’s new** to check the running version, development or stable channel and dated notes. Times use the device’s time zone and refer to the build entry. An instance may install that version later. Home highlights a new version once per browser. Dismissing the notice leaves the full history in Settings.

## Try an upcoming change

Leave your regular installation running. Use a fresh checkout with its own directory and port. This example uses a Unix shell, Git and Node.js 24.13 or later.

```sh
git clone --branch develop https://github.com/yunsupark1120/orbit.git orbit-dev
cd orbit-dev
git rev-parse HEAD
export ORBIT_DATA="$(mktemp -d)"
export ORBIT_PORT=4189
node scripts/orbit.mjs plan
```

Check that the plan uses the new directory, loopback address and a free port. If another app occupies that port, choose a different one. Run `node scripts/orbit.mjs up` and follow the [owner handoff](setup.md#owner-handoff). Use invented posts and a separate browser profile. Keep the temporary directory until the trial is over. To stop, press Ctrl+C in the terminal running Orbit. Never share a data directory, credentials, media volume or browser session with your regular installation.

## Contribute

Start a short-lived branch from `develop`. In a fork, use the remote that tracks the original repository. Send normal pull requests to `develop`. For a fix to the current release, coordinate with a maintainer and start from `main`.

```sh
git fetch origin
git switch -c feature/short-description origin/develop
node scripts/contribute.mjs plan --base origin/develop
```

Use the [contribution checks](../CONTRIBUTING.md#plan-and-verify-a-contribution). Keep test data out of commits. A contribution does not require access to a maintainer's private instance.

## Maintainer checks before publication

1. Run the full suite on a disposable workspace. For a release, compare with `origin/main` using `node scripts/contribute.mjs check --all --base origin/main`. Verify a clean install and an upgrade with fictional data.
2. Before pushing maintained changes, try the affected workflow in an authorized private Orbit. Test writes with synthetic data in isolation. On a live personal instance use read-only checks, such as opening a form and cancelling it. Check narrow screens, keyboard use, a failed request and a retry. If private verification is unavailable, keep the change local and record the gap.
3. Record the tested commit, actions, outcomes and remaining risks. Keep private addresses, screenshots, logs, tokens, account details and the private deployment source out of GitHub. If the tested behavior changes, repeat the checks. A green test suite alone cannot confirm that a hosted workflow works.
4. Review the exact commits, staged files and destination. A development push updates `develop` only. It creates no release.

## Prepare an update history entry

Give each new published development build the next `-dev.N` number. Use a new patch number for a stable bug fix, a minor version for compatible features and a major version for incompatible changes. Never move a released tag.

1. Update the package and lockfile together. For example, use `npm version 0.4.0-dev.2 --no-git-tag-version` for the next preview after `0.4.0-dev.1`.
2. Prepend an entry to [common/releases.json](../common/releases.json) with the same `version`, UTC `date` including seconds, a short `title` and a list of user-facing `changes`. Describe where to find the feature and any action the owner needs to take. Keep earlier entries. To point users to a feature, add a `link` with a short `label` and an internal `route` such as `messages`.
3. Update [CHANGELOG.md](../CHANGELOG.md) with upgrade details. Use the Unreleased section during development. For stable releases, summarize the preview changes under the exact stable version and add its own history entry.
4. Run the channel check and build. They reject mismatched versions, malformed timestamps and duplicate or out-of-order entries. Confirm the latest entry on Home and in Settings.

## Check a destination

On builds with the channel checker, run `node scripts/channel.mjs develop` before a development push. For a release, run `node scripts/channel.mjs main` and check the intended tag, for example `node scripts/channel.mjs v0.4.0`. The command prints JSON, checks the package and lockfile versions against the top changelog entry and exits nonzero on a mismatch. It never pushes or tags anything.

`npm run check` also runs this check. On a feature branch, a detached commit or a source archive, it infers the channel from the package version. Always specify the intended destination when checking a promotion. This is a local check. GitHub branch permissions remain a separate setting.

## Promote a tested version

- Cut `release/X.Y.Z` from the tested `develop` commit. Freeze features. Set the package and lockfile to `X.Y.Z`, move the unreleased notes under the matching changelog heading and describe any upgrade and recovery steps.
- Repeat the [release checklist](../CONTRIBUTING.md#release-checklist) and private verification on the candidate. Merge only the reviewed candidate into `main`. Verify the final commit and create an annotated `vX.Y.Z` tag there. Build the release archive from that exact tag. Publish only after the extracted archive passes its checks.
- Bring `main` back into `develop` and set the next development version before pushing it. Bring emergency fixes back the same way. Keep released tags immutable.
- For a rollback, stop the affected build. Use the previous tested tag and a compatible backup following the [recovery guide](hosting.md#back-up-and-restore). A code downgrade by itself may leave incompatible data.
