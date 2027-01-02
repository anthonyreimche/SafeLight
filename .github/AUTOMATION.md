# SafeLight GitHub Automation

These workflows sort new issues onto the project board and turn tags into installers.

## What runs when

| Workflow | File | Trigger | Does |
|---|---|---|---|
| Sync Labels | `sync-labels.yml` | manual, or edit to `labels.json` | Creates/updates the label set |
| Triage Issues | `triage.yml` | issue opened/reopened, or by hand for one issue | Labels it, puts bugs in the next release, and sets the board's Status, Priority and Size |
| Translations | `translations.yml` | an issue from the Translation form is opened or edited | Checks the attached language file, answers on the issue, and opens or updates a pull request with the language's texts |
| Pre-release | `prerelease.yml` | by hand only, by the repository's owner, on a `week/vX.Y.Z` branch | Tests and builds the week's work as `vX.Y.Z-beta.N` and publishes it as a pre-release, which Safelight offers to people who chose **All releases** |
| rerun-unassigned | `rerun-unassigned.yml` | build-safelight ends in failure | Runs a job again when GitHub had no computer for it, up to three times; never one that ran and failed |
| Cost bars | `cost-bars.yml` | daily, or an edit to `costs.json` on main | Draws the cost bars in the README and `SPONSORS.md` |
| Release | `release.yml` | push a `v*` tag | Builds Win/mac/Linux installers, attaches to a Release |
| Arch package | `arch-package.yml` | a release stops being a pre-release, or by hand | Moves `safelight-bin` in the Arch User Repository to that release, once its secret exists |
| Snap package | `snap-package.yml` | a release stops being a pre-release, or by hand | Builds that release as a snap and sends it to the Snap Store, once its secret exists |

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

### 4. Let the Translations workflow open pull requests
**Repo → Settings → Actions → General → Workflow permissions**: tick **Allow GitHub Actions to create and
approve pull requests**. Without it, a translation that was sent in waits on its branch, and the reply on
the issue has the link that opens its pull request by hand. [Translations](../docs/dev/translations.md)
says what to look at before merging one.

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

## Code signing

### macOS

Both release workflows package the Mac app with `build-scripts/package-mac.mjs`. It signs the app with
Apple's certificate and has Apple notarize it when these five repository secrets exist, and only seals
it when none do. With some of them missing, the Mac build stops and says which.

| Secret | What it holds |
|---|---|
| `MAC_CSC_LINK` | the certificate and its key, as base64 text of a `.p12` file |
| `MAC_CSC_KEY_PASSWORD` | the password of that `.p12` |
| `APPLE_API_KEY` | the whole text of the `.p8` key file, with its BEGIN and END lines |
| `APPLE_API_KEY_ID` | the key's ID |
| `APPLE_API_ISSUER` | the Issuer ID shown above the keys |

To get them, with a Windows PC and no Mac:

1. Join the [Apple Developer Program](https://developer.apple.com/programs/enroll/) as an individual
   (US$99 a year). It needs an Apple Account with two-factor authentication.
2. In PowerShell, in a new folder outside the repository, make a key and a certificate request:

   ```powershell
   Set-Alias openssl "C:\Program Files\Git\mingw64\bin\openssl.exe"
   openssl req -new -newkey rsa:2048 -nodes -keyout mac.key -out mac.csr -subj "/CN=Safelight"
   ```

3. At [Certificates](https://developer.apple.com/account/resources/certificates/list), press **+**, choose
   **Developer ID Application**, then **G2 Sub-CA** if it asks, and upload `mac.csr`. Download the
   certificate into the same folder.
4. Put the certificate and the key together. It asks for a new password, which is `MAC_CSC_KEY_PASSWORD`.
   The last line copies `MAC_CSC_LINK` to the clipboard:

   ```powershell
   openssl x509 -in developerID_application.cer -out mac.pem
   openssl pkcs12 -export -legacy -inkey mac.key -in mac.pem -out mac.p12
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\mac.p12")) | Set-Clipboard
   ```

5. In App Store Connect, open [Users and Access ▸ Integrations](https://appstoreconnect.apple.com/access/integrations/api),
   make a **Team Key** with the **Developer** role, and download it. Apple lets you download it once.
6. Add the five under **Repo → Settings → Secrets and variables → Actions → Secrets**. Keep `mac.p12`,
   its password and the `.p8` file in a password manager, and delete the folder.

The certificate lasts a year. Apps signed while it was valid keep working; make a new one with steps 2
to 4 before the next release after it runs out.

### Windows

The released installer is unsigned: the workflows have no Windows certificate. The Microsoft Store
signs what people install from there, for free. [Safelight in the Microsoft Store](MICROSOFT-STORE.md) has
the setup, the steps for each release and the listing's text.

## ARM64 builds

Both release workflows and the pre-release one make the Windows and Linux installers for ARM64 with
`build-scripts/package-arm64.mjs`, on GitHub's ARM machines. Its file names matter: Safelight 3.2.7 and
older update to the first `.exe`, `.deb` or `.rpm` in a release's list, which is sorted by name, so an
ARM file has to come after the x64 one. `build-scripts/package-arm64.test.ts` checks it.

A pull request that changes the packaging or `electron/` runs `arm64.yml`, which also starts the packaged
Safelight on both machines. **Actions ▸ ARM64 builds ▸ Run workflow** does it by hand, and keeps the
installers for a week.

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

## Snap Store

The name `safelight` is registered on <https://snapcraft.io/snaps>. Until the secret exists the
workflow does nothing. To turn it on, or when the login below has run out:

1. On Ubuntu, with `sudo snap install snapcraft --classic`:

   ```bash
   snapcraft export-login --snaps=safelight --channels=stable \
     --acls=package_access,package_push,package_update,package_release \
     --expires=<a date within a year, such as 2027-12-31> snap-login
   ```

   It asks for the Ubuntu One address and password. The file can only send `safelight` to the
   stable channel.
2. Add the whole of `snap-login` as the secret `SNAPCRAFT_STORE_CREDENTIALS`, then delete the file.

After that, each release is built and sent when it's marked Latest, from v3.4.0 on. The store's
page for the snap (description, pictures, categories) is edited on snapcraft.io.

## Tuning the heuristics

The keyword lists live in `build-scripts/issue-triage.mjs`, with tests beside it in
`issue-triage.test.ts`: add a case there before changing a list. Label names and colours live in
`.github/labels.json`.

Extension proposals (titles starting `Extension:` or `#Extension:`) get the `extension` label, which
the [Roadmap](../ROADMAP.md) filters on.
