# Safelight Documentation

Safelight is a fast, project-based, GPU-accelerated RAW photo editor with an IDE-style extensible interface. The docs are split into two tracks:

## 📖 [User Guide](user/README.md) — using Safelight

For photographers. Installing the app, opening projects, culling, editing, exporting, and installing extensions.

- [Getting Started](user/getting-started.md) — first project to first export
- [Short videos](user/videos.md) — the first import, a basic edit, adding a tool, exporting
- [Installation](user/installation.md) — desktop app and source builds
- [System requirements](user/system-requirements.md) — what a computer needs, and what was measured
- [Supported Cameras](user/supported-cameras.md) — which RAW files open, and what has been tried
- [User Guide](user/user-guide.md) — every feature in detail
- [Coming from Lightroom or Capture One](user/coming-from-other-editors.md) — the names you know, what's missing, moving across
- [Using Extensions](user/using-extensions.md) — install and manage community add-ons
- [FAQ](user/faq.md) · [Changelog](user/changelog.md)

## 🛠 [Developer Docs](dev/README.md) — building for Safelight

For extension authors and contributors. The architecture, the extension authoring guide, and the full API reference.

- [How Safelight works](dev/concepts.md) — the core, the extension lifecycle, and what extensions can do
- [How a photo is rendered](dev/rendering.md) — the render steps and where extensions plug in
- [Architecture](dev/architecture.md) — how the app is built
- [Building Extensions](dev/extensions/README.md) — anatomy, contributions, debugging, publishing
- [API Reference](dev/api/README.md) — the `SafelightAPI`, UI components, contribution signatures, stores, and types
- [Contributing](dev/contributing.md) — working on the core app
- [Checking Safelight on a computer](dev/hardware-check.md) — one session on any computer, with its memory and times written down
- [Updating LibRaw](dev/libraw-updates.md) — the routine for new cameras
