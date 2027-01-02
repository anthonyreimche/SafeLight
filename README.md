# Safelight

<p align="center">
  <img src="art/Banner.png" alt="Safelight" width="480" />
</p>

<h1 align="center">Make the editor your own. Make the work yours.</h1>

<p align="center"><strong>A free, open-source RAW photo editor inspired by the flexibility of modern development environments. Build your workspace, shape your workflow, and get on with creating.</strong></p>

<p align="center">
  <a href="../../releases">Download Safelight</a> ·
  <a href="docs/user/user-guide.md">Documentation</a> ·
  <a href="https://github.com/anthonyreimche/SafeLight">Source Code</a>
</p>

---

## The best tool is the one you forget you're using.

Think about the tools you know best. You don't stop to think about where everything is, which buttons to press or how to get something done. The tool has become second nature. It fits the way you work.

Your photo editor should feel the same way.

Software development environments have understood this for decades. Developers can shape practically every part of their workspace: their tools, panels, shortcuts, extensions and layouts. They aren't limited to somebody else's idea of the perfect workflow.

Photography software has been slower to embrace that idea.

Safelight brings that freedom to RAW editing.

Instead of asking you to adapt to a predetermined workspace, Safelight gives you the building blocks to create your own. Rearrange the interface, change the tools, install alternatives, build new ones and make the entire environment work around you.

Start with the tools you already know. Change things as you discover what works better. Over time, your workspace becomes your own, your workflow becomes instinctive, and the software fades into the background.

**Spend less time working around your editor. More time working on your photographs.**

<p align="center">
  <img width="100%" alt="Safelight customizable workspace" src="https://github.com/user-attachments/assets/ccb2e7da-af97-409f-aa1a-990698460916" />
</p>

### Built around your way of working.

- **Make it yours.** Rearrange panels, create layouts, customize themes and rebind shortcuts. Build an environment that makes sense to you.
- **Choose your tools.** Every tool, panel and processing component can be independently managed. Keep what you like, replace what you don't and leave out what you never use.
- **Work without limits.** A full-resolution RAW workflow and 16-bit GPU processing pipeline provide the technical foundation for serious image editing.
- **Own your software.** Free and open source under GPL v3. No subscriptions, accounts, trial periods or paid editions.
- **Keep your work private.** Your photographs and edits stay on your machine. No cloud dependency, analytics or behavioural telemetry. See [Privacy](PRIVACY.md).

## An editor without a prescribed workflow.

Safelight takes inspiration from the architecture of modern IDEs. Rather than treating the interface as a fixed collection of features, it treats the entire editing environment as something you can shape.

Panels, tools, themes, display transforms, lens profiles, export processors and even processing stages are extensions. They can be installed, replaced, rearranged or disabled independently.

This means you're not limited to choosing which features to use. You can change how those features work together.

- **Arrange your workspace.** Dock, tab, float or minimize panels. Put frequently used tools where you need them.
- **Create different environments.** Save named layouts for different types of photography or stages of your workflow.
- **Replace what doesn't work for you.** Prefer a different implementation of a tool? Install an alternative.
- **Keep things uncluttered.** Disable extensions completely, removing them from the interface, menus and rendering pipeline.
- **Make room for new ideas.** Install specialized tools when you need them, or create something that doesn't exist yet.

<p align="center">
  <img width="100%" alt="Safelight extension panel" src="https://github.com/user-attachments/assets/bc988e3a-a52a-4735-ae73-7d7e04b71e79" />
</p>

There is no single correct way to use Safelight. Two photographers can start with the same installation and end up with completely different editors.

And that's the point.

## What's inside

Safelight comes ready to use, with two main modules: Library and Develop. You don't need to build your own editor to get started.

<p align="center">
  <img width="100%" alt="Safelight Library module" src="https://github.com/user-attachments/assets/01ab6226-abd5-4933-8bee-c409e138e7ff" />
</p>

### Library

A place to manage and work through your photographs.

- Browse folders in grid or list view.
- Rate, flag, filter and sort photographs.
- Organize work into collections.
- Keep edits, ratings, flags, keywords and history in portable `.safelight/` project folders.
- Non-destructive editing and keyboard-driven culling.

<p align="center">
  <img width="100%" alt="Safelight Develop module" src="https://github.com/user-attachments/assets/40bb333a-6c80-4b78-88a4-ad7ba90afa3f" />
</p>

### Develop

A complete RAW development workflow, powered by a WebGL2 processing pipeline running in a Web Worker.

- White balance and tone adjustments.
- Curves, HSL and colour grading.
- Detail and lens corrections.
- Geometry adjustments and Upright.
- Local masking.
- Heal and clone.
- Presets.

### Export

Batch export through the same processing pipeline.

- JPEG, PNG, WebP and 8/16-bit TIFF.
- Output colour spaces and embedded ICC profiles.
- Optional camera EXIF metadata.
- Separate GPS metadata control.
- XMP metadata is never copied.

### Workspace

Your interface should fit your work, not the other way around.

- Dock, tab, float and minimize panels.
- Save and switch between named layouts.
- Customize themes and keyboard shortcuts.
- Detach modules for multi-monitor workflows.

### RAW support

Safelight supports a broad range of camera formats, including NEF, CR2, CR3, ARW, DNG, ORF, RAF and RW2, with additional formats supported through LibRaw and an in-house linear-float decoder. [Supported cameras](docs/user/supported-cameras.md) lists them.

When necessary, Safelight falls back to the embedded camera preview.

**[Read the User Guide](docs/user/user-guide.md)** for the complete feature reference.

## Make something that isn't there yet.

The same philosophy extends beyond the interface.

Safelight is also an environment for developers who want to create photography tools without having to build an entire photo editor around them.

Have an idea for a film simulation? A better denoiser? A specialized scope, display transform, processing stage or entirely new editing module?

Build it as an extension.

You keep your own repository, your own licence and your name on the work. Photographers can discover and install your extension through the open-source library inside Safelight, alongside the tools they already use.

No need to fork an editor, maintain a separate application or convince someone else to incorporate your work.

### Start building

- **[Extension development guide](docs/dev/extensions/README.md)** — build panels, tools, processing stages, themes and modules.
- **[Publishing extensions](docs/dev/extensions/publishing.md)** — publish a GitHub release and add the `safelight-extension` topic to your repository.
- **[Project roadmap](ROADMAP.md)** — explore planned extensions or propose something new.

## Download

Safelight is available for Windows, macOS and Linux.

**[Download the latest release](../../releases)**

| Platform | Distribution |
|---|---|
| Windows | Safelight Setup installer, for x64 and for ARM |
| macOS | Universal DMG (Intel and Apple Silicon) |
| Linux | DEB, RPM, Flatpak and AppImage, for x64 and for ARM; Pacman, for x64 |

The Windows installer provides the fastest RAW decoding and full GPU acceleration.

### Build from source

```bash
git clone https://github.com/anthonyreimche/SafeLight.git
cd SafeLight
npm install

npm run dev          # Development build
npm run electron:dev # Desktop application
```

See [Installation](docs/user/installation.md) for platform-specific instructions and build requirements, and [System requirements](docs/user/system-requirements.md) for what your computer needs.

## Documentation

**For photographers**

- [Getting Started](docs/user/getting-started.md)
- [Installation](docs/user/installation.md)
- [User Guide](docs/user/user-guide.md)
- [Using Extensions](docs/user/using-extensions.md)
- [FAQ](docs/user/faq.md)
- [Changelog](docs/user/changelog.md)

**For developers**

- [Architecture](docs/dev/architecture.md)
- [Building Extensions](docs/dev/extensions/README.md)
- [API Reference](docs/dev/api/README.md)
- [Contributing](docs/dev/contributing.md)

Additional information: [Extension Safety & Terms](EXTENSIONS.md) · [AI Use](AI.md) · [Governance](GOVERNANCE.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

## Contributing

Safelight is an open-source project, and contributions are welcome.

Code, extensions, [translations](https://anthonyreimche.github.io/SafeLight/site/translate.html), documentation, bug reports and feedback all help. See the [contribution guide](docs/dev/contributing.md) to get started.

Contributions follow the standard inbound = outbound model: contributions are licensed under GPL v3, and contributors retain their copyright. No separate agreement is required.

See the [project board](https://github.com/users/anthonyreimche/projects/4) for planned and in-progress work.

## What it costs to run

Safelight is free, and payment is never expected. It does have a few bills. If you'd like to help with one, [buy me a coffee](https://buymeacoffee.com/anthonyreimche) and name it in your note. A coffee without a note goes to the first open one.

<a href="https://github.com/anthonyreimche/SafeLight/tree/costs">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/anthonyreimche/SafeLight/costs/costs-dark.svg">
    <img alt="Bars showing what each cost is and how much of it donations have covered. The same as text is behind the link." src="https://raw.githubusercontent.com/anthonyreimche/SafeLight/costs/costs-light.svg" width="480">
  </picture>
</a>

## Licence

Safelight is free software licensed under the [GNU GPL v3](LICENSE). There is no paid, Pro or proprietary edition.

The licence includes a Section 7(b) attribution-preservation term. See [NOTICE](NOTICE) for details.

Third-party components retain their respective licences ([Third-Party Notices](THIRD-PARTY-NOTICES.md)). Third-party product names remain trademarks of their respective owners ([Trademarks](TRADEMARKS.md)).

For licensing details, see [LICENSING.md](LICENSING.md).
