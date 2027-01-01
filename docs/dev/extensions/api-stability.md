# API changes and compatibility

← [Building Extensions](README.md)

An extension is built against one version of Safelight and then runs on many later ones. This page explains how the extension API changes between releases, what happens to extensions that already use it, and where a change is written down. It describes how things work today.

## What counts as the API

The API is what the types in [`src/extensions/api/`](../../../src/extensions/api/) describe, which is also what the generated [`safelight.d.ts`](../../../extension-types/safelight.d.ts) holds: the `api` object, the shape each `register*` call takes, and the types they use. `api.version` is `1` and has been since the API was introduced.

The docs also describe a few things for extensions to use that aren't TypeScript types:

- the manifest fields in [Building Extensions](README.md#manifest)
- the phases and GLSL names in [Contribution Types](../api/contributions.md)
- the theme variables and the selectors in [UI Components](../api/components.md#styling-hooks)

Some things an extension can reach are not part of the API:

- **Core's markup and Tailwind classes** change between releases. Use the dock, slots and the styling hooks instead of reaching into the DOM.
- **`api.devtools`** is only given to the Developer Tools extension.
- **`window.safelightNative`** is missing in the browser version, and some of its members are optional, so check that a member is there before you call it.

## New APIs

The API grows by adding to it. A new member or field is marked with the release it first appears in, such as "Needs Safelight 3.2.10" in the types and "(3.2.10)" in the reference. Often the note also says what an older Safelight does with a new field, such as ignoring it or refusing the stage.

If your extension can't work without something new, set [`minAppVersion`](README.md#manifest) to that release. From 3.2.10 an older Safelight is offered the newest of your releases that runs there, so raising it doesn't break your extension for people who haven't updated. If you can do without it, check that the member exists and leave `minAppVersion` alone.

## Deprecated APIs

A member that has been replaced, or no longer has any effect, is marked `@deprecated` in the types with a note on what to use or what it does now. Your editor strikes it through once you update your copy of the types file.

Deprecated members stay in the API so that extensions using them still compile and load. That doesn't always mean they still do something. These are the ones marked today:

| Member | Now |
|---|---|
| `PanelContribution.slot` | Ignored. Panels live in the dock, so use `defaultDock`. |
| `ExportSettings.bundle` | Replaced by `delivery`. Still read when `delivery` is missing. |
| `PanelHeaderContext.offTransform` | Always `null` from 3.2.12. |

There's no set time after which a deprecated member is removed, and none of these has a removal date.

## What has been removed

Nothing in the types file has been removed since it was first published with 3.2.0. Two things were taken out before that:

- `registerLensProfile`, in 2.4.3.
- `maskPhase` on a processing stage's `mask`, in 3.1.0. It was marked as reserved and never did anything.

## Changes in behaviour

Sometimes an existing API starts to behave differently, often because of a bug fix. The reference then says from which release. For example, a value typed into a `Slider` has been clamped to its range since 3.2.10.

Changes to how photos are rendered are held to a stricter rule. Each edit keeps the process version it was made with, and an older edit goes on rendering with that version. Your own stages can do the same by testing `SL_PROCESS_VERSION`. See [Process versions](../api/contributions.md#process-versions).

## Where changes are announced

- **The [changelog](../../user/changelog.md).** API changes are part of each release's entries. Search it for "extension authors", which is how most of those notes start.
- **The types file.** Run `npm run update-types` in a repo made from the [extension template](https://github.com/anthonyreimche/Extension-Template), or copy the new file in, then type-check. The compiler points at anything that no longer fits, and the file's diff shows what is new.

If an update breaks your extension and none of these mention it, please [open an issue](https://github.com/anthonyreimche/SafeLight/issues/new/choose) with the extension's name and the Safelight version.
