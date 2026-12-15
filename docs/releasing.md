# Releasing

```
feature ──PR (squash)──▶ test ──Promote (merge commit)──▶ beta ──Promote (merge commit)──▶ main
                         CI DMG "Gameplan Test"            pre-release vX.Y.Z+1           release vX.Y+1.0
```

Branches are channels: a push to `beta` or `main` is the release. Nobody tags by hand.

## Channels

| Channel | Built by | App | Bundle ID | Data folder, port | Updates |
|---|---|---|---|---|---|
| local | `npm run app:build` | Gameplan Dev | `dev.gameplan.app.dev` | `Gameplan Dev`, 4748 | no |
| pr / test | CI on PRs and pushes to `test` | Gameplan Test | `dev.gameplan.app.test` | `Gameplan Test`, 4749 | no |
| beta | Release workflow on `beta` | Gameplan | `dev.gameplan.app` | `Gameplan`, 4747 | beta feed |
| stable | Release workflow on `main` | Gameplan | `dev.gameplan.app` | `Gameplan`, 4747 | stable feed |

Beta and stable are the same app, so a beta tester moves to the next stable in place. Dev and Test keep their own data, Dock badge (`DEV`, `TEST <build>`) and menu bar menu, so they can run next to the real app.

Releases get their version from the tag. Other builds (local, pr, test) show the newest release tag, or `VERSION` when there is none; `package.json` and `Cargo.toml` stay at `0.1.0` and nothing reads them for the app's version.

`scripts/build-app.sh` takes `CHANNEL` (default `local`) and writes `src-tauri/tauri.channel.json` (name, bundle ID, binary name, version, build number, updater) with `scripts/channel.mjs`, then builds.

## Versions

`scripts/next-version.sh beta|stable` picks the next tag from the git tags and `VERSION`:

| Event | Next tag |
|---|---|
| push to `beta` | `vX.Y.(Z+1)` from the newest tag |
| push to `main` | `vX.(Y+1).0` |
| `hotfix/*` PR merged into `main` | `vX.Y.(Z+1)` above every tag in the newest stable's `X.Y` series |
| `VERSION` above every tag, ending in `.0` | the next stable takes exactly that |
| nothing outside `site/` and `.github/` changed since the channel's last tag | no release |

Promoted stables end in `.0`; a hotfix is the one stable that doesn't. Betas never end in `.0`, and the next beta after a hotfix goes above it. Hyphen tags are ignored. `VERSION` is a floor: bump it only for a bigger jump. A pushed `v*` tag also releases; one with a hyphen or not ending in `.0` is a pre-release.

## Build numbers

`scripts/build-number.sh` counts the first-parent history of `test` up to the newest `test` commit in HEAD. Every PR merged into `test` adds one; promotions keep the number, so "Beta · build 214" is "Test · build 214". It goes into `CFBundleVersion`. CI checks out with `fetch-depth: 0`.

## Workflows

- **CI** (`ci.yml`): every PR and push to `test`, `beta`, `main`. *Build & test* runs lint, tests and the web build; *App build* builds the channel's DMG on macOS, smoke-tests it and uploads it as an artifact. Testers download that artifact.
- **Release** (`release.yml`): push to `beta` or `main`, or a `v*` tag. *Plan* picks the tag; *Release* runs in the `beta` or `stable` environment (`stable` waits for approval), tests, builds with the update-signing key, creates the GitHub release (pre-release for beta) and updates `stable.json` / `beta.json` on `gh-pages`, served at `https://burinworks.github.io/gameplan/`.
- **Promote** (`promote.yml`, run by hand): `test → beta`, `beta → main`, and the back-merges `main → beta`, `beta → test`. It opens a PR listing the commits and starts CI on it; GitHub holds the checks of a PR that Actions opened until someone approves them, so if the summary says CI waits, open the PR and choose **Approve and run**. **Merge it with "Create a merge commit".**

Hotfix: branch `hotfix/…` from `main`, PR into `main` and merge it. The release workflow sees the `hotfix/` branch and ships `vX.Y.(Z+1)` as a stable release, which also moves the beta feed. Then run both back-merges.

## Updates

The app uses Tauri's updater. Only beta and stable builds with the public key in `src-tauri/updater.pub` check for updates. "Join the beta program" switches the feed from `stable.json` to `beta.json`; a stable release updates both feeds, so beta testers get it too. Leaving the beta never downgrades: the app waits for a newer stable, which always comes because stable bumps the middle number.

"Automatically install updates" (on by default) installs in the background; the new version runs after a restart. Settings › General › Updates and the menu bar menu have **Check for Updates…**.

## One-time setup

`scripts/setup-release-channels.sh` (repo admin, safe to re-run) creates `test` and `beta`, the branch rulesets, the `beta` and `stable` environments, lets Actions open PRs, creates `gh-pages` with Pages on, and makes `test` the default branch. Then set the secret:

```bash
gh secret set TAURI_SIGNING_PRIVATE_KEY --repo burinworks/gameplan < ~/.tauri/gameplan.key
```

The private key lives only on the maintainer's Mac and in that secret. Back it up: without it, installed copies can't verify any new update. Builds are ad-hoc signed and not notarized.
