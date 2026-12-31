# Extensions — safety & terms

Safelight is built so that most features are **extensions**: small packages that add
panels, tools, themes, processing stages, importers, and more. The core app is a "blind
orchestrator" and extensions fill it in.

This document covers what extensions are, the safety model, and the terms that apply
when you install one or list one in the open source extension library. For how to *use* extensions, see the
[Using Extensions guide](docs/user/using-extensions.md).

## Extensions are third-party software

Except for the official ones (Safelight Core, which ships inside the app, and the Essentials, the stock
tools Safelight installs from its own GitHub repos on first launch), extensions are **independent third-party
software**. They are ordinary GitHub repositories (tagged `safelight-extension`) that
install **straight from source** and run **with full access to your photos, metadata,
edits, and files** — the same access the app itself has.

Safelight does not write, control, host, or guarantee third-party extensions. Their
authors are solely responsible for them. **Install extensions at your own risk**, using
the same judgement you'd apply to a browser extension or an IDE plugin.

## The trust registry (verified / banned)

To help, Safelight consults a community
[trust registry](https://github.com/anthonyreimche/safelight-registry):

- **Verified** — a maintainer reviewed the repo's code *at a point in time* and didn't
  find it doing anything malicious. **This is not an endorsement or a guarantee of
  safety.** When the registry pins the reviewed version, Safelight shows a plain green
  badge only while the published version matches it; once the repo publishes a newer,
  unreviewed version, that shows an **amber badge and prompts before install/update**. A
  verified extension still runs with full access.
- **Banned** — a best-effort remote kill-switch: extensions reported and assessed as
  malicious are refused at install and disabled at load, even if already installed. The
  ban list **cannot be guaranteed complete or current.**

You can restrict the open source extension library to verified extensions in **Preferences ▸ Extensions ▸ Only
verified extensions**: unverified ones are hidden from Browse and refused at install. The
registry is a best-effort safety aid, **provided as-is with no warranty**.

## Permissions

Extensions can declare the capabilities they need in `safelight.json`:

```json
{
  "permissions": {
    "network": ["https://api.example.com"],
    "reason": "Uploads selected photos to your gallery."
  }
}
```

- **`network` is enforced.** Only the HTTPS origins an installed extension declares
  are added to the app's content-security policy, and `fetch` or XHR to any other host
  is blocked. Two exceptions apply to every extension: Cloudflare Worker hosts
  (`*.workers.dev`) are always allowed, for gallery services such as Web Tools, and images
  load from any HTTPS host, so a request disguised as an image isn't blocked. The
  declaration is a strong signal, not a complete barrier. A new declaration takes effect on the
  next launch, so installing a network-using extension asks you to restart before it
  can connect. Declared origins are shown on the extension's listing page and after
  install.
- **Everything else is disclosure, not a sandbox.** Because extensions run inside the
  app, they have ambient access to your catalogue, photos, and files no matter what they
  declare; only network egress is technically confined. Permissions help honest
  extensions be transparent and let you make an informed choice — they do not stop a
  determined malicious extension from misusing the in-app access every extension has.
  Install only extensions you trust.

## AI models

An extension that runs an AI model on photos can say so with `ai` in `safelight.json`: `"local"`
when the model runs on your computer, `"server"` when photos are sent to a server. The
Extensions window then shows **Local AI** or **Online AI** on its card and page.

This is the author's own statement, which Safelight doesn't check. An extension without a tag
hasn't said either way.

## No warranty

Safelight, the open source extension library, and the trust registry are provided **without warranty
of any kind**, to the maximum extent permitted by law. To that same extent, the
Safelight author is **not liable** for any damage, data loss, privacy loss, or other
harm arising from third-party extensions you choose to install or from your use of the
library and registry. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

## For extension authors

- Publish your extension in your own repository, tagged `safelight-extension`, with a
  valid `safelight.json`. It is your work under your own licence.
- Shared variables (`api.variables`) can be read and written by every installed extension
  and by Developer Tools, so keep secrets and anything private out of them.
- To request a Verified badge, or to report or **appeal** a ban, see the
  [registry README](https://github.com/anthonyreimche/safelight-registry).
- Listing, verification, and removal are at the maintainer's discretion. The open source extension library
  surfaces public GitHub repos; Safelight may decline or remove a listing, and ban
  reasons reflect the registry's good-faith assessment of observed behaviour.

## Reporting a malicious extension

Report it privately, through the registry's
[private report form](https://github.com/anthonyreimche/safelight-registry/security/advisories/new)
or by email to **anthonyreimche@gmail.com**, not in a public issue. Include the repo, what
it does, and the version where you saw it. Once assessed, a ban disables the extension
everywhere on the next launch — no app update required.
