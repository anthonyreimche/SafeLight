# SafeLight GitHub Automation

These workflows sort new issues onto the project board and turn tags into installers.

## What runs when

| Workflow | File | Trigger | Does |
|---|---|---|---|
| Sync Labels | `sync-labels.yml` | manual, or edit to `labels.json` | Creates/updates the label set |
| Triage Issues | `triage.yml` | issue opened/reopened, or by hand for one issue | Labels it, puts bugs in the next release, and sets the board's Status, Priority and Size |
| Pre-release | `prerelease.yml` | by hand only, by the repository's owner, on a `week/vX.Y.Z` branch | Tests and builds the week's work as `vX.Y.Z-beta.N` and publishes it as a pre-release, which Safelight offers to people who chose **All releases** |
| rerun-unassigned | `rerun-unassigned.yml` | build-safelight ends in failure | Runs a job again when GitHub had no computer for it, up to three times; never one that ran and failed |
| Cost bars | `cost-bars.yml` | daily, or an edit to `costs.json` on main | Draws the cost bars in the README and `SPONSORS.md` |
| Release | `release.yml` | push a `v*` tag | Builds Win/mac/Linux installers, attaches to a Release |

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

## Cost bars

The README and `SPONSORS.md` show what Safelight costs and what donations have covered.
`build-scripts/cost-bars.mjs` draws them once a day onto the `costs` branch, with totals only.

- **The costs** are in `docs/funding/costs.json`, in the order coffees fill them. `words` are what a donor
  can write in the note to pick that cost. Set `paid` to true once the bill is paid. For a yearly bill, add
  the next year as a new cost. All amounts are in the file's one currency, which has to be the currency
  of the Buy Me a Coffee page.
- **The coffees** are read from Buy Me a Coffee with the repository secret `BMC_TOKEN`: make a token in its
  [developer dashboard](https://developers.buymeacoffee.com/dashboard) and add it under **Repo → Settings →
  Secrets and variables → Actions → Secrets**. It can read your donors' names and emails, so keep it
  nowhere else.
- **By hand:** list a donation that came another way under `received`, as `{ "amount": 20, "note": "apple" }`.
  Without the secret, only these count. The file is public, so leave names out.

## Tuning the heuristics

The keyword lists live in `build-scripts/issue-triage.mjs`, with tests beside it in
`issue-triage.test.ts`: add a case there before changing a list. Label names and colours live in
`.github/labels.json`.

Extension proposals (titles starting `Extension:` or `#Extension:`) get the `extension` label, which
the [Roadmap](../ROADMAP.md) filters on.
