# SafeLight GitHub Automation

These workflows sort new issues onto the project board and turn tags into installers.

## What runs when

| Workflow | File | Trigger | Does |
|---|---|---|---|
| Sync Labels | `sync-labels.yml` | manual, or edit to `labels.json` | Creates/updates the label set |
| Triage Issues | `triage.yml` | issue opened/reopened, or by hand for one issue | Labels it, puts bugs in the next release, and sets the board's Status, Priority and Size |
| Pre-release | `prerelease.yml` | by hand only, by the repository's owner, on a `week/vX.Y.Z` branch | Tests and builds the week's work as `vX.Y.Z-beta.N` and publishes it as a pre-release, which Safelight offers to people who chose **All releases** |
| rerun-unassigned | `rerun-unassigned.yml` | build-safelight ends in failure | Runs a job again when GitHub had no computer for it, up to three times; never one that ran and failed |
| Release | `release.yml` | push a `v*` tag | Builds Win/mac/Linux installers, attaches to a Release |
| Arch package | `arch-package.yml` | a release stops being a pre-release, or by hand | Moves `safelight-bin` in the Arch User Repository to that release, once its secret exists |

## One-time setup

### 1. Create the labels
Actions tab → **Sync Labels** → *Run workflow*. (Also runs whenever you edit `.github/labels.json`.)

### 2. Create the Project board (the to-do list)
1. Your profile → **Projects** → **New project** → *Board* template.
2. Give it single-select fields **Status** (New, Backlog, Ready, In progress, Done), **Priority**
   (Expedite, Urgent, High, Medium, Low) and **Size** (Patch, Revision, Version, Extension). Triage
   matches options by name.
3. Copy the board URL: `https://github.com/users/anthonyreimche/projects/4`.

### 3. Wire the board to the repo
- **Repo → Settings → Secrets and variables → Actions → Variables**: add `PROJECT_URL` = your board URL.
- **Same page → Secrets**: add `ADD_TO_PROJECT_PAT` = a **classic** Personal Access Token
  (Settings → Developer settings → Tokens (classic)) with scopes **`repo`** and **`project`**.
  GitHub's built-in `GITHUB_TOKEN` can't write to user-level Projects, which is why this PAT is needed.

Without them the board step is skipped: labels and milestones still work.

## Daily flow

1. Someone opens an issue. Triage labels it and sorts it (rules and tests: `build-scripts/issue-triage.mjs`):
   - **Bugs and anything urgent** go to the board's **Ready** column, placed by urgency, in the **week's release**.
   - **Requests** wait in **Backlog**, also in the week's release.
2. You and Claude work the Ready column top down. Set an issue to **In progress** when you start it and close it when it's done.
3. At the weekend, close the week's milestone to tag and build it (`milestone-release.yml`). A week with no core changes renames it "Week of …" first, which builds nothing.

## How an issue is sorted

| What the issue says | Priority label | Board Priority | Status | Milestone |
|---|---|---|---|---|
| data loss, corrupt, security, won't open/start | critical | Expedite | Ready | week's release |
| crash, freeze, regression, broken, not working | urgent | Urgent | Ready | week's release |
| other bug words (wrong, error, comes back, resets…) | high | High | Ready | week's release |
| a request | medium | Medium | Backlog | week's release |
| minor, cosmetic, nice to have, someday | low | Low | Backlog | week's release |

**Week's release** is the release being worked on: the lowest open `vX.Y.Z` milestone that hasn't shipped. With no version open, it's the latest release plus one patch, and the milestone is created. A daily sweep (or **Run workflow** with no number) puts every open issue without a milestone there.

**Size:** Extension for extension proposals (titles starting `Extension:` or `#Extension:`), Version for big reworks (redesign, rewrite, language support…), Patch for bugs, speed, docs and builds, Revision otherwise.

What you've set by hand stays: a `priority:` label, a `vX.Y.Z` milestone, or a board Status other than New. To re-sort one issue, run **Actions ▸ Triage Issues ▸ Run workflow** with its number. An issue parked on the 📋 Backlog milestone stays there.

## Code signing (optional)

Releases build **unsigned** by default (`CSC_IDENTITY_AUTO_DISCOVERY=false`) so CI never blocks.
To sign Windows builds, add secrets `CSC_LINK` (base64 of your `.pfx`) and `CSC_KEY_PASSWORD`,
then remove the `CSC_IDENTITY_AUTO_DISCOVERY` line for the Windows leg. macOS notarization needs
an Apple Developer ID plus `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID` secrets.

## Arch package

`build-scripts/aur` holds `safelight-bin`, which installs the release's `.pacman` file on Arch and
the distros based on it. Until the secret exists the workflow does nothing. To turn it on:

1. Make an account at <https://aur.archlinux.org/register>.
2. Make a key for it alone: `ssh-keygen -t ed25519 -N "" -f aur-key`. Paste `aur-key.pub` into
   **My Account ▸ SSH Public Key** there.
3. Add the whole of `aur-key` as the secret `AUR_SSH_KEY`, then delete both files.
4. **Actions ▸ Arch package ▸ Run workflow** with the latest release's tag. The first run creates
   the package.

After that, each release is sent when it's marked Latest. The commits on the AUR carry the name and
address of `author` in `package.json`, which anyone can read.

To change the package, edit `PKGBUILD` and `.SRCINFO` together (a test compares them), and run the
workflow by hand: it counts the package's own release number up. Changes made on the AUR itself are
overwritten by the next run.

## Tuning the heuristics

The keyword lists live in `build-scripts/issue-triage.mjs`, with tests beside it in
`issue-triage.test.ts`: add a case there before changing a list. Label names and colours live in
`.github/labels.json`.

Extension proposals (titles starting `Extension:` or `#Extension:`) get the `extension` label, which
the [Roadmap](../ROADMAP.md) filters on.
