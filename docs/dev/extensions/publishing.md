# Publishing & Library Listing

← [Building Extensions](README.md)

The Extensions window builds your listing page from your repo. You don't host anything.

![Enlarger's page over the whole window: the icon, name, type badge and Verified badge, the developer, Install with the version list, the short description, installs, last update and licence, then the README, which leads with a screenshot. On the right are others for the same job and more from the developer](../images/store-page.webp)

## Thumbnail

**Cards:** each card shows your manifest `icon`, or else the owner's avatar. Declaring an icon is the only way to get a distinct thumbnail.

- Add `"icon": "icon.png"` to `safelight.json`: a path relative to the repo's default branch, or an absolute `https:` URL. Cards are twice as wide as they are high, so 1280×640 fills one.

**Featured on Home:** a verified extension can lead the home page on a large tile. It shows the first of these it has: the first moving picture in your README (an animated WebP, GIF or PNG), the first still one, your thumbnail, the owner's avatar. Pictures narrower than 320 px and SVGs count as badges. While a clip isn't playing, the tile shows the README's first still picture, or else the first of your manifest's `screenshots`.

**Your page** has no picture above the README while it's open beside the list: your README brings its own. Over the whole window it shows the first available of the manifest `icon`, the repo's GitHub social preview (Settings ▸ General ▸ Social preview, 1280×640), and the owner's avatar.

## README

Your repo's `README.md` is rendered on your listing page, with relative image links resolved against the default branch. It is the main description users read, so lead with what the extension does and a clip or screenshot of it. The page shows the extension's name already, so a heading at the very top is left out. When the README has pictures, the strip of manifest `screenshots` is left out too.

## Metadata

`description`, `author`, `categories`, `keywords`, `license`, `homepage`, `screenshots`, `worksWith`, `ai` and `minAppVersion` from the [manifest](README.md#manifest) fill the listing. Stars, last update and open issues come live from GitHub. `categories` picks the library category over repo topics (see [Library listing](README.md#library-listing)), and `minAppVersion` keeps a release off older Safelight builds: Install and updates there fetch your newest release whose `minAppVersion` they meet, so keep each release's `minAppVersion` true to what it uses.

## Releases and versions

Safelight installs and updates an extension from its newest **GitHub Release** when the repo has one, and from the default branch when it has none.

- **Before your first release**, every push to the default branch reaches users: Safelight reads `version` from the branch's `safelight.json` and offers anything newer.
- **Once you publish a release**, pushes to the branch stop reaching users. Installs and updates come from releases only, so you can work on the branch freely and ship by tagging.

**Tag = version.** Tag a release with the manifest's version, with or without a `v` (`v1.3.0` or `1.3.0`). The `version` in `safelight.json` at that tag must match: Safelight refuses a release that says otherwise. Tags that aren't versions (`nightly`) and drafts are ignored.

**Release notes** show on your listing page under "What's new" and under Updates, so write them for users.

**Pre-releases.** Mark a release as a pre-release, or tag it like `v1.4.0-beta.1`. Safelight installs one only when a user picks it from the version list. After that, they're offered newer pre-releases until a full release passes them.

**What gets installed.** Safelight uses the first `.zip` asset with `safelight.json` at its root, or inside a single top-level folder. The zip must hold everything loaded at runtime: the `main` bundle and any file reached through `api.assetUrl` (icons, LUTs, WASM). With no such zip, Safelight installs the source tree at the tag, which works when you commit `dist/`.

**Older versions.** Users can install any of your releases from the version list and stay on it. Keep old releases published: deleting one removes it from that list.

**Timing.** Safelight learns about new releases from the extension registry, which rebuilds hourly, so a release reaches users within about two hours. The ↻ button beside the version list asks GitHub straight away.

### Automating releases

[`release-workflow.yml`](release-workflow.yml) is a GitHub Actions workflow that does all of this when you push a tag starting with `v`. Copy it to `.github/workflows/release.yml` in your repo and set `RELEASE_FILES` at the top to what your extension needs at runtime, including the `main` file. Then:

```bash
git tag v1.3.0
git push origin v1.3.0
```

It builds (`npm ci` and `npm run build`, when your repo has them), fails if `safelight.json` doesn't match the tag or the `main` bundle is missing, zips `RELEASE_FILES`, and publishes the release with generated notes. A tag with a `-` becomes a pre-release. If you created the release on GitHub first, the workflow attaches the zip to it.

## Get it listed

Tag the GitHub repo with the **`safelight-extension`** topic so it appears in the Extensions window. Users can also install any repo by `owner/repo` without the topic.

## Registry requests

The [extension registry](https://github.com/anthonyreimche/safelight-registry) keeps the verified list, the ban list and what the open source extension library shows. Each change starts as a short form, on its [New issue](https://github.com/anthonyreimche/safelight-registry/issues/new/choose) page or on the website's [registry page](../../../site/registry.html), which opens the same form filled in:

- **Get an extension verified**: a code review of one release, for the Verified badge. Ask again for each release you want covered.
- **Replace an extension**: a Discontinued bar with Install replacement on the old one. See [Replacing an extension](README.md#replacing-an-extension).
- **Discontinue an extension**: a Discontinued bar with your message.
- **Set an extension's category**: for an extension with no category topic.

To report a harmful extension, use the registry's [private report form](https://github.com/anthonyreimche/safelight-registry/security/advisories/new) instead: reports are never public.

A submitted form is checked at once (the repo exists; for a verification, the release's `safelight.json` has the same version) and opens a pull request that a maintainer reviews. A problem gets a comment saying what to fix, and editing the issue checks it again.
