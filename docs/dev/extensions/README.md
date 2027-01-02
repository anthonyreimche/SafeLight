# Building Extensions

An extension is a folder with a `safelight.json` manifest and a ready-to-run ES module. To share it, you put that folder in a GitHub repo. This page covers the layout, the manifest, adding a build step and the library listing. If you haven't made one yet, [Your first extension](first-extension.md) gets one running in about fifteen minutes. For how the core runs extensions, read [How Safelight works](../concepts.md). For GPU code, read [How a photo is rendered](../rendering.md).

Next: [Contribution Types](contribution-types.md) (every `register*` call), [Debugging](debugging.md) (Developer Tools, live-loading, load errors), [Publishing](publishing.md) (listing page and releases). Exact signatures are in the [API Reference](../api/README.md) and [`src/extensions/api/`](../../../src/extensions/api/). Users install extensions as described in [Using Extensions](../../user/using-extensions.md).

## Anatomy of an extension

Safelight installs an extension by downloading the repo or its release zip and importing `main` as it is. Nothing is built on the user's machine.

### No build

Themes and small panels can be one hand-written JavaScript file. Point `main` at it. This is the whole [Slate theme](https://github.com/anthonyreimche/Slate-Theme):

```
safelight-theme-slate/
├─ safelight.json     # "main": "index.js"
├─ index.js           # exports activate(api)
└─ README.md          # shown on the listing page
```

```js
// index.js
export function activate(api) {
  api.registerTheme({
    id: "theme-slate.theme",
    name: "Slate",
    colorScheme: "dark",
    vars: { "--color-surface-0": "#0d1117", "--color-accent": "#58a6ff" /* ... */ },
  });
}
```

Without JSX, build UI with `api.react.createElement`, as [Your first extension](first-extension.md) does.

### With a build

Add a build step when you want TypeScript, JSX, several source files or npm packages. Author in `src/`, bundle to `dist/`, and ship `dist/`.

The quickest start is the [extension template](https://github.com/anthonyreimche/Extension-Template). It has everything this section describes already set up: Vite, TypeScript and JSX, the API's [types](#types), a panel and a stage to start from, unit tests against a small fake API, and a [release workflow](publishing.md#releases-and-versions). Copy it, then run `npm install` and `npm run check`. Its README lists what to rename. The rest of this section explains what the template does, for when you set up a build yourself.

```
my-extension/
├─ safelight.json       # "main": "dist/index.js"
├─ src/
│  ├─ index.tsx         # exports activate(api)
│  ├─ rt.ts             # holds the host's React
│  └─ safelight.d.ts    # the API's types (see Types below)
├─ dist/index.js        # built bundle: zip it into a release, or commit it
├─ vite.config.ts
├─ tsconfig.json
└─ package.json
```

Safelight imports your bundle as it is, without an import map, so **the bundle must not import anything at runtime**, React included. A bundle that keeps `import … from "react"` or `"react/jsx-runtime"` fails to load. Instead, compile JSX to `React.createElement` and point `React` at the copy Safelight passes in:

```ts
// src/rt.ts
import type { SafelightAPI } from "./safelight";

export let React!: SafelightAPI["react"];
export let api!: SafelightAPI;

export function initRuntime(host: SafelightAPI): void {
  api = host;
  React = host.react;
}
```

```tsx
// src/index.tsx
import { React, api, initRuntime } from "./rt";
import type { SafelightAPI } from "./safelight";

function Hello() {
  const [n, setN] = React.useState(0);
  return <api.ui.Button onClick={() => setN(n + 1)}>Clicked {n} times</api.ui.Button>;
}

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  host.registerPanel({
    id: "com.example.hello.panel",
    title: "Hello",
    component: Hello,
    defaultDock: { module: "develop", direction: "right" },
  });
}
```

Every file with JSX imports `React` from `./rt`. The build config tells the compiler to use it:

```ts
// vite.config.ts (Vite 8)
import { defineConfig } from "vite";

export default defineConfig({
  oxc: { jsx: { runtime: "classic", pragma: "React.createElement", pragmaFrag: "React.Fragment" } },
  build: {
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: "index" },
    rollupOptions: { external: ["react", "react-dom"] },
    outDir: "dist",
  },
});
```

```jsonc
// tsconfig.json (the parts that matter)
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "React.createElement",
    "jsxFragmentFactory": "React.Fragment",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true
  }
}
```

On Vite 7 or earlier, replace the `oxc` line with `esbuild: { jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }`. Any other bundler works the same way: one ES module out, classic JSX, nothing imported at runtime.

Build rules, whatever the bundler:

- **One self-contained ES module** that exports `activate(api)` and optionally `deactivate()`.
- **No runtime imports.** React comes from `api.react`. Bundling your own copy breaks hooks, and leaving an import in fails the load. Listing React as external only keeps a stray import from pulling a copy in; your code still shouldn't import it at runtime.
- **Ship the built bundle.** Attach a zip to a [GitHub Release](publishing.md#releases-and-versions) or commit `dist/`. Safelight downloads files. It never runs your build.

[Effects](https://github.com/anthonyreimche/Effects) is a real repo built this way, with tests. Most older extensions carry a hand-written `safelight.d.ts` with only the parts they use, rather than the generated file.

### Types

Safelight's whole extension API is in one generated file, [`extension-types/safelight.d.ts`](../../../extension-types/safelight.d.ts). Copy it into your extension as `src/safelight.d.ts` and import from it with `import type`. `SafelightAPI` is the `api` object, and each `register*` call takes one of the `*Contribution` types. The file also needs React's, React DOM's and zustand's types, so install `@types/react`, `@types/react-dom` and `zustand` as dev dependencies. The [extension template](https://github.com/anthonyreimche/Extension-Template) already has all of this, and its `npm run update-types` downloads the newest copy.

The file is generated from [`src/extensions/api/`](../../../src/extensions/api/) by [`scripts/build-extension-types.mjs`](../../../scripts/build-extension-types.mjs), so it always matches the app's source. Don't edit your copy: update it instead. An extension that keeps a hand-copied part of the API can switch to it, and TypeScript then checks it against the real shapes. There's no types package on npm yet.

When you update the file, set `minAppVersion` to the oldest Safelight that has every API you use. [API changes and compatibility](api-stability.md) explains how the API changes between releases.

### Manifest

```json
{
  "id": "com.example.histogram-pro",
  "name": "Histogram Pro",
  "version": "1.0.0",
  "description": "RGB parade + waveform histogram",
  "author": "You <you@example.com>",
  "main": "dist/index.js",
  "categories": ["Detail"],
  "keywords": ["histogram", "waveform"],
  "license": "MIT",
  "minAppVersion": "2.0.0",
  "permissions": { "network": ["https://api.example.com"], "reason": "Syncs presets to your account." }
}
```

`id`, `name`, `version` and `main` are required. The rest is optional: `description`, `author`, `icon`, `categories`, `keywords`, `homepage`, `repository`, `screenshots`, `worksWith`, `license`, `minAppVersion`, `permissions`, `commands`, `supersedes`, `deprecated`, `languages`, `ai`.

- **`id`** names the extension and its install folder. It starts with a letter or digit and holds only letters, digits, `.`, `_` and `-`. `core` and anything under `core.`, in any letter case, is reserved for built-ins and refused (`corel` or `my.core` are fine). Pick one that is yours alone, such as `com.example.histogram-pro`.
- **`minAppVersion`** is the oldest Safelight the extension works on. Set it whenever you use an API added in a specific release. Installs and updates on an older build are refused before any files are written, and the installed version keeps running. From 3.2.10 a release that needs a newer Safelight doesn't exist on an older one: the store, its updates and the command line show and install only the newest version that runs there, so raising `minAppVersion` in a release never reaches users of an older build. From 3.4.0 that version comes from the extension registry, which lists the newest release for each `minAppVersion` you have used, so keep your older releases published. From 3.2.9 an installed or dev-folder copy that needs a newer Safelight isn't started either: its row in the Extensions window says which version it needs. Versions compare as `major.minor.patch` (a `v` prefix is fine).
- **`permissions.network`** lists the HTTPS origins the extension may reach, and from 3.2.1 secure WebSocket origins (`wss://`). Plain `http://` and `ws://` are refused. Only this field is enforced: the origins join the app's content-security policy at the next launch, and every other host is blocked. From 3.2.5 [`api.network.fetch`](../api/stores.md#declared-origins-and-signing-in-325) also reaches the HTTPS ones from outside the page, for services that send no CORS headers. It does not limit access to the catalogue or files. See [EXTENSIONS.md](../../../EXTENSIONS.md).
- **`permissions.userOrigins`** (3.2.4), `true` for an extension that connects to a server address the person types in, such as a self-hosted photo server. Each address is allowed by the person before any request reaches it, and requests go through [`api.network`](../api/stores.md#apinetwork-324).
- **`permissions.userSockets`** (3.2.5), `true` for an extension that keeps live connections (WebSockets) to a `wss://` address the person types in, such as a studio's own sync relay. Each address is allowed by the person through [`api.sockets`](../api/stores.md#apisockets-325) and joins the content-security policy at the next launch.
- **`permissions.programs`** (3.2.6), `true` for an extension that runs one native program the person picks, such as the `gmic` command-line program. The person allows each program in a dialogue that names your extension and the full path, through [`api.programs`](../api/stores.md#apiprograms-326), and can forget it on your extension's page in the Extensions window.
- **`permissions.commands`** (3.2.6), `true` for an extension that runs other extensions' console commands through [`api.commands.run`](../api/stores.md#apicommands-326), as the Terminal does. Without it `run` rejects. Registering your own commands needs nothing.
- **`commands`** (3.2.6) declares the console commands your extension registers that the `safelight` command offers: a list of `{ "name", "summary", "usage": [...], "examples"?, "subcommands"? }`. The CLI reads it without starting your extension, for its help, completion and verbs. See [`api.commands`](../api/stores.md#apicommands-326).
- **`languages`** (3.2.11) lists the languages your text comes in, `{ "fallback": "en", "available": ["en", "fr"] }`, one file each at `locales/<code>.json`. They are read before `activate` and reached through `api.i18n`; when the app's language isn't one of them, `fallback` is used, then English. See [Translations](../api/i18n.md).
- **`ai`** (3.3.1) says the extension runs an AI model on photos: `"local"` when the model runs on the person's computer, `"server"` when photos are sent to a server. If yours can do both, use `"server"`. The Extensions window shows it as **Local AI** or **Online AI** on your card and page, as your own statement: Safelight doesn't check it. Leave the field out when no model is involved, and the window shows nothing. It's about what the extension does, not how its code was written. Any other value is ignored, and so is the whole field on an older Safelight, so it needs no newer `minAppVersion`.
- **`supersedes`** (3.2.6) and **`deprecated`** retire an extension in favour of another; see [Replacing an extension](#replacing-an-extension).
- An update that installs but fails to start is rolled back, and auto-update won't retry it until you publish a newer version.

### Library listing

Tag the GitHub repo with the `safelight-extension` topic so it appears in the open source extension library. It groups extensions by purpose: add one to three of these topics beside it.

| Topic | Category |
|---|---|
| `safelight-library` | Library |
| `safelight-metadata` | Metadata |
| `safelight-tone` | Tone |
| `safelight-color` | Colour |
| `safelight-look` | Looks |
| `safelight-detail` | Detail and repair |
| `safelight-workflow` | Workflow |
| `safelight-export` | Export and sharing |
| `safelight-preset` | Presets |
| `safelight-theme` | Themes and interface |

- `categories` in `safelight.json` overrides the topics when a value names a category by slug or label, in any case. Values that name none are ignored.
- `safelight-module`, `safelight-pipeline` and `safelight-panel` aren't categories. The Extensions window shows the first one present as a badge (Module, Processing, Panel).
- A card shows your extension's name and one line of up to 65 characters, from `description`; a longer one is cut at a sentence or a word. Start with a verb and say what a photographer gets: "Reduces rainbow patterns on fabric and screens".
- Inside a category, the registry's [`groups.json`](https://github.com/anthonyreimche/safelight-registry/blob/main/groups.json) puts extensions that do the same job together (3.3.1). To have yours added or moved, open a pull request there. Without a group it still shows in its category and in search.
- Search also covers `keywords`. The category list lives in [safelight-registry's `categories.json`](https://github.com/anthonyreimche/safelight-registry/blob/main/categories.json).
- `screenshots` (at most 6, https URLs or repo paths) show on your listing page. `worksWith` (at most 6 `"owner/repo"`) lists extensions yours pairs with. Yours appears on theirs when it is verified.

### Replacing an extension

When a new extension takes over from an old one, people who have both end up with two sets of settings that disagree. Two fields stop that: `supersedes` in the new extension, and `deprecated` in the old one.

**`supersedes`** (3.2.6), in the new extension's `safelight.json`, lists the ids of the extensions it replaces:

```json
"supersedes": ["safelight-border", "safelight-print-mat"]
```

- While the new extension is installed and on, Safelight turns each listed one off if it is installed and on. It isn't uninstalled, so its files and settings stay, and the person can turn it back on.
- The top bar says so: "Border was disabled — replaced by Framing / Border."
- This happens once for each id. One the person turns back on stays on, and so does one installed after yours.
- At most 16 ids. Ids under `core` or `safelight` are ignored, unless yours is an official extension.

**`deprecated`**, in the old extension's `safelight.json` on its default branch, marks it discontinued in the Extensions window:

```json
"deprecated": { "replacedBy": "OPGERUIMD97/safelight-mat-frame", "message": "Use Framing / Border" }
```

- The registry reads it when it rebuilds (every hour), so people who already have the old extension see it without updating it. Keep the `safelight-extension` topic on the old repo, or the registry stops listing it.
- The Extensions window shows a Discontinued bar on the old extension, with your message (at most 140 characters), Install replacement and Uninstall. Without a `message` the bar says it is no longer maintained.
- The library no longer offers it. A search still finds it, listed last.
- `"deprecated": true` marks it with no replacement or message.
- Without editing the old repository, fill in the registry's **Replace an extension** or **Discontinue an extension** form instead ([Registry requests](publishing.md#registry-requests)). The registry's mark wins over the manifest's.

### The entry bundle

```js
export function activate(api) {
  const { react: React, stores } = api;

  function WaveformPanel() {
    const histogram = stores.useDevelopStore((s) => s.histogram);
    return React.createElement("div", { /* ... */ });
  }

  api.registerPanel({
    id: "com.example.histogram-pro.waveform",
    title: "Waveform",
    component: WaveformPanel,
    defaultDock: { module: "develop", direction: "right", order: 1, width: 280, height: 150 },
  });

  api.registerSettings({
    fields: [{ key: "opacity", label: "Opacity", type: "number", default: 80, min: 10, max: 100 }],
  });
  api.settings.onChange((key, value) => {/* re-render with the new value */});
}

export function deactivate() {/* tear down listeners and side effects */}
```

Notes:

- Prefix contribution ids with your extension id (`com.example.histogram-pro.waveform`).
- Arbitrary Tailwind classes have no CSS in runtime bundles. Use `api.ui`, `api.components` or theme CSS variables with inline styles. See [Theming tokens](../api/components.md#theming-tokens).
- Keep bundles small. React, the [component kit](../api/components.md) and [app state](../api/stores.md) come from the API.
- To replace a stock panel, register your own and tell users to disable the built-in in the Extensions panel.

## Languages

Safelight's interface is in English only for now, and the API has no translation support or locale setting. An extension that wants to offer other languages picks its own strings, for example from `navigator.language`, and keeps them in its own code. The manifest's `name` and `description` and the README on your listing page are shown as written.

## Working with a coding agent

Coding agents can write Safelight extensions, and nothing here requires one. If you use one, give it [Your first extension](first-extension.md), the [recipe](recipes.md) closest to your idea, and the generated types file, [`extension-types/safelight.d.ts`](../../../extension-types/safelight.d.ts), which the [extension template](https://github.com/anthonyreimche/Extension-Template) already includes. Tell it the two rules agents most often miss: the bundle must not import anything at runtime, and a stage must leave the image unchanged at its defaults. Then test the result in the dev folder yourself, because you're the one publishing it.
