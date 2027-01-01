# Installation

Safelight ships as a packaged desktop app for **Windows** (recommended), **Linux** (packages for every major distro family), and **macOS**. It can also run in a browser from source, which is handy for development; the desktop app guarantees the fast RAW decode path and full GPU acceleration.

If a prebuilt installer doesn't run on your machine, you can always build your own from source — every release artifact is produced by the same `npm` + `electron-builder` toolchain documented in [Building from source](#building-from-source), and none of it requires the helper `.bat` files.

## Contents

- [Prebuilt downloads](#prebuilt-downloads) — Windows, Linux, macOS
- [Requirements](#requirements)
- [Build toolchain overview](#build-toolchain-overview) — what the npm scripts do
- [Building from source](#building-from-source)
  - [Windows installer](#windows-installer)
  - [macOS .dmg](#macos-dmg)
  - [Linux packages](#linux-packages)
  - [Production web build](#production-web-build)
- [Running from source (dev)](#running-from-source-dev)
- [Troubleshooting](#troubleshooting)

---

## Prebuilt downloads

### Windows desktop app

Download and run the latest `Safelight Setup <version>.exe` from the [releases page](../../releases). The installer (NSIS) lets you pick the install directory and creates desktop / Start-menu shortcuts. It isn't signed yet, so Windows may warn the first time you run it — see [Troubleshooting → Windows](#windows).

### Linux desktop app

From a store, which also keeps Safelight up to date:

| Package | Distros | Install command |
|---|---|---|
| [`safelight-bin`](https://aur.archlinux.org/packages/safelight-bin) in the AUR | Arch, Manjaro, EndeavourOS | `yay -S safelight-bin`, or the same with another AUR helper |
| [`safelight`](https://snapcraft.io/safelight) in the Snap Store | Ubuntu, and any distro with snapd | `sudo snap install safelight` |

A snap only reaches your home folder at first. To open photos on external drives and memory cards, [allow it once](#linux).

Or download the package for your distro from the releases page:

| Package | Distros | Install command |
|---|---|---|
| `safelight_<version>_amd64.deb` | Debian, Ubuntu, Mint | `sudo apt install ./safelight_<version>_amd64.deb` |
| `safelight-<version>.x86_64.rpm` | Fedora, openSUSE, RHEL | `sudo dnf install ./safelight-<version>.x86_64.rpm` |
| `safelight-<version>.pacman` | Arch, Manjaro, EndeavourOS | `sudo pacman -U safelight-<version>.pacman` |
| `Safelight-<version>.AppImage` | any distro, no install | `chmod +x` the file and run it |
| `Safelight-<version>-x86_64.flatpak` | any distro with Flatpak | `flatpak install ./Safelight-<version>-x86_64.flatpak` |

### macOS desktop app

Download `Safelight-<version>-arm64.dmg` (Apple Silicon) or `Safelight-<version>.dmg` (Intel) from the [releases page](../../releases), open it and drag **Safelight** into **Applications**.

> **Heads-up:** Safelight isn't notarized by Apple yet, so macOS stops it the first time you open it. [Troubleshooting → macOS](#macos) shows how to let it through, once, and why that's needed.

### Pre-releases

A pre-release, such as v3.4.0-beta.1, is a build of the coming release for people who want to test it before it's out. It may have bugs. Safelight offers one only after you choose **All releases** in **Preferences ▸ Updates**, and it offers you the full release as soon as that is out.

To go back, choose **Stable only** there and click **Go back to v…**. Safelight offers this only when the latest full release can open the catalogues your pre-release saves; when it can't, stay on the pre-release until the next full release. Extensions that need the newer version stay off until you update again.

On Linux, some software installers refuse an older package than the one installed. Install it from a terminal instead: `sudo apt install --allow-downgrades ./<file>.deb` on Debian and Ubuntu, `sudo dnf downgrade ./<file>.rpm` on Fedora.

---

## Requirements

**To run** (any prebuilt app):

- A GPU with **WebGL2** — all image processing is GPU-accelerated. [System requirements](system-requirements.md) has the system versions, the memory Safelight took when it was measured, and advice for computers with integrated graphics.
- For the **browser** version: a recent Chromium-based browser (Chrome, Edge, Opera, Brave). Safelight depends on the File System Access API for project folders, so Firefox and Safari are not supported for full functionality.

**To build from source:**

- **Node.js 20.19+ or 22.12+** (Node **22 LTS** recommended). Vite 8 requires these minimums — Node 18 will fail the build. Check with `node -v`.
- **npm** (bundled with Node) and **git**.
- Platform packaging tools, only for building installers — listed per-target [below](#building-from-source).

---

## Build toolchain overview

Everything is driven by the npm scripts in `package.json`; the `.bat`/`.sh` files in `build-scripts/` are convenience wrappers that call these same commands and handle per-OS setup.

| Script | What it does |
|---|---|
| `npm install` | Install dependencies (run once, and after pulling changes). |
| `npm run dev` | Vite dev server (browser) at `http://localhost:5173`. |
| `npm run build` | Type-check (`tsc`) + Vite production build → `dist/`. |
| `npm run preview` | Serve the production `dist/` locally. |
| `npm run icon` | Generate `build/icon.ico` / `icon.png` and the installer artwork from `public/favicon.svg` and `art/logo/`. |
| `npm run electron:dev` | Build the renderer and open it in an Electron window. |
| `npm run build:electron` | `build` + `icon` + `electron-builder --win` → Windows installer in `release/`. |
| `npm run build:linux` | `build` + `icon` + `electron-builder --linux` → Linux package(s) in `release/`. |

The packaging step is [electron-builder](https://www.electron.build/), configured under the `build` key in `package.json` (app id, targets, icons, Linux dependencies, NSIS options). To target a specific format, call electron-builder directly, e.g. `npx electron-builder --linux deb`. Output always lands in `release/`.

> **Cross-compilation rule:** electron-builder can build Windows and Linux targets from most hosts, but **macOS `.dmg` packages can only be built on macOS** (they need `hdiutil`/`codesign`). Linux native packages are easiest to build on Linux; on Windows, the helper scripts run them inside WSL2.

---

## Building from source

Common first steps on every OS:

```bash
git clone https://github.com/anthonyreimche/SafeLight.git
cd SafeLight
npm install
```

Then follow the section for the installer you want.

### Windows installer

Produces a single signed `Safelight Setup <version>.exe` (NSIS) in `release/`.

**Prerequisites:** Node.js 20+ and npm. PowerShell (built into Windows) is used only for the optional code-signing certificate.

**Option A — one-click script (recommended):**

Double-click **`build-scripts\build-electron-windows-exe.bat`** (or run it from a terminal). It installs dependencies if needed, cleans `dist/`, builds the web app, generates the icon, creates/loads a self-signed certificate (`CN=Safelight`), signs and packages the installer, and prunes `release/` to the single `.exe`. Run it **as Administrator** if you want the certificate trusted machine-wide.

**Option B — manual commands (no `.bat`):**

```powershell
npm run build
npm run icon
npx electron-builder --win --publish never
```

This leaves `Safelight Setup <version>.exe` plus `win-unpacked/`, `.blockmap`, and `.yml` files in `release/`; only the `.exe` is needed to install.

**Code signing (optional).** Without a certificate the installer still works but shows "Unknown Publisher" and triggers SmartScreen. To sign with the local self-signed cert:

```powershell
powershell -ExecutionPolicy Bypass -File make-cert.ps1   # creates build\safelight-cert.pfx, trusts it locally
$env:CSC_LINK = "$PWD\build\safelight-cert.pfx"
$env:CSC_KEY_PASSWORD = "safelight"
npx electron-builder --win --publish never
```

A self-signed cert is trusted only on machines where it's installed; removing SmartScreen warnings for everyone requires a CA-issued certificate (set `CSC_LINK`/`CSC_KEY_PASSWORD` to that instead). See `make-cert.ps1` for details.

### macOS .dmg

Produces `Safelight-<version>.dmg` (Intel) and `Safelight-<version>-arm64.dmg` (Apple Silicon) in `release/`. **Must be run on a Mac.**

**Prerequisites:** macOS with Node.js 20+ (`brew install node` or [nodejs.org](https://nodejs.org)). Xcode command-line tools provide `hdiutil`/`codesign` (`xcode-select --install`).

**Option A — script:**

```bash
bash build-scripts/build-macos-dmg.sh
```

**Option B — manual commands:**

```bash
npm run build
npm run icon
node build-scripts/package-mac.mjs
```

**Signing (optional).** Without an Apple certificate, macOS stops a downloaded copy the first time it's opened (see [Troubleshooting → macOS](#macos)). To sign and notarize the app, set the five variables listed under [Code signing](../../.github/AUTOMATION.md#code-signing) first.

### Linux packages

electron-builder targets: `deb`, `rpm`, `pacman`, `AppImage`, `flatpak`, `snap`. Output goes to `release/` (or `release/linux/` when built through the Windows wrappers).

#### On Linux (native)

**Prerequisites:** Node.js 20+ (use [nvm](https://github.com/nvm-sh/nvm) if your distro ships an older Node). Extra tools per target:

| Target | Extra requirement |
|---|---|
| `deb` | none beyond electron-builder |
| `rpm` | `rpmbuild` — `sudo apt install rpm` / `sudo dnf install rpm-build` |
| `pacman` | `bsdtar` — `sudo apt install libarchive-tools` (or `pacman -S libarchive`) |
| `AppImage` | none (FUSE 2 needed only to *run* the result) |
| `flatpak` | `flatpak` + `flatpak-builder`, plus the runtimes below |
| `snap` | `snapcraft` + LXD, set up as below. Not part of `npm run build:linux` |

**Build a single target directly:**

```bash
npm run build
npm run icon
npx electron-builder --linux deb        # or rpm / pacman / AppImage / flatpak / snap
```

Or use the shared helper, which also handles the per-target tooling checks:

```bash
bash build-scripts/linux-build.sh deb   # deb | rpm | pacman | AppImage | flatpak | snap
```

**Flatpak one-time setup:**

```bash
sudo apt install flatpak flatpak-builder
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install -y flathub \
  org.freedesktop.Platform//26.08 \
  org.freedesktop.Sdk//26.08 \
  org.electronjs.Electron2.BaseApp//26.08
```

**Snap one-time setup**, on Ubuntu (sign out and in again afterwards, so the last line takes effect):

```bash
sudo snap install snapcraft --classic
sudo snap install lxd && sudo lxd init --auto
sudo usermod -aG lxd $USER
```

Install the snap you built with `sudo snap install --dangerous ./safelight_<version>_amd64.snap`; the flag is for a snap that didn't come from the store.

#### On Windows (via WSL2)

Linux targets can't be packaged natively on Windows, so the wrappers run electron-builder inside **WSL2**. **Prerequisites:** WSL2 (`wsl --install`) with a distro that has `rsync` (and Node 20+ — the script bootstraps Node 22 via nvm if yours is older).

Double-click any of:

- `build-scripts\build-linux-deb.bat`
- `build-scripts\build-linux-rpm.bat`
- `build-scripts\build-linux-arch-pacman.bat`
- `build-scripts\build-linux-appimage.bat`
- `build-scripts\build-linux-flatpak.bat`
- `build-scripts\build-linux-snap.bat`

Sources are rsynced to a native ext4 directory inside WSL (`~/.cache/safelight-linux-build`) so the Linux `node_modules` never collides with the Windows one; the finished package is copied back to `release/linux/`, and a build log is written to `release/linux-build-<target>.log`.

#### On macOS

You can also build Linux packages from a Mac the same way as on Linux (`npx electron-builder --linux <target>`), provided the target's tooling (`rpmbuild`, etc.) is installed via Homebrew.

> **Why a desktop app at all?** RAW decoding runs libraw-wasm on shared memory in a worker, which requires a cross-origin-isolated secure context. The Electron shell serves the app over a privileged `app://` scheme with COOP/COEP headers and pins Chromium to the fast GPU path (discrete GPU, D3D11 ANGLE, no software fallback). See [Architecture](../dev/architecture.md#electron-shell).

### Production web build

To host Safelight yourself or test the optimized bundle:

```bash
npm run build      # tsc + vite build → dist/
npm run preview    # serve dist/ locally
```

To get full-resolution RAW decoding in a browser, the server **must** send cross-origin-isolation headers so `SharedArrayBuffer` is available:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Without them, Safelight still runs but falls back to embedded RAW previews. The Electron app sets these automatically.

---

## Running from source (dev)

1. **Clone and install** (see [above](#building-from-source)).

2. **Start the dev server:**

   ```bash
   npm run dev
   ```

   Vite serves at `http://localhost:5173` (or the next free port). On Windows you can double-click **`start.bat`**, which installs dependencies on first run and starts the server.

3. **Desktop window in dev:** `npm run electron:dev` builds the renderer and opens it in Electron — use this when testing file access, RAW, or GPU paths.

---

## Troubleshooting

### Windows

**Windows SmartScreen blocks the installer** — the installer isn't signed yet, so Windows may show "Windows protected your PC." Click **More info → Run anyway**. Updates you install from inside Safelight are checked against the checksum GitHub publishes for them before they run.

**"WebGL2 not supported"** — update your graphics drivers and make sure hardware acceleration is enabled. The desktop app forces the high-performance GPU (D3D11 ANGLE, discrete adapter) automatically; the browser requires it to be enabled in `chrome://settings/system`.

**App won't launch / black window** — open Task Manager, kill any orphaned `Safelight` processes, then relaunch. If the window is black, ensure your GPU drivers are up to date and that hardware acceleration is not blocked by a group policy.

### macOS

**"Apple could not verify Safelight is free of malware"** — nothing is wrong with the download. Safelight isn't notarized by Apple, so macOS stops it the first time. You only need to let it through once for each copy you download:

1. Open the `.dmg`, drag **Safelight** into **Applications**, then eject the disk image.
2. Open Safelight, and close the message with **Done**.
3. Open **System Settings ▸ Privacy & Security**, scroll down to the line about Safelight, and choose **Open Anyway**.

**"Safelight is damaged and can't be opened"** — 3.3.0 and earlier show this instead, and it isn't true either. **Open Anyway** doesn't appear for them, so run this in **Terminal** (Spotlight: ⌘-Space, type `Terminal`) once Safelight is in **Applications**. It works for later versions too:

```bash
xattr -cr /Applications/Safelight.app
```

If the app still won't open afterward, refresh its local signature. This only re-seals the copy already on your disk:

```bash
xattr -cr /Applications/Safelight.app && codesign --force --deep --sign - /Applications/Safelight.app
```

**Why isn't the Mac app signed?** Safelight is free, and I build it on Windows. Opening without this step takes a membership in Apple's Developer Program, at US$99 a year. The releases are ready to be signed and notarized as soon as that cost is covered. Sorry for the friction until then.

**App is slow on Apple Silicon** — confirm Safelight is running natively (not under Rosetta 2): Activity Monitor → find Safelight → the Architecture column should say `Apple`. If it says `Intel`, reinstall from the `-arm64.dmg` build.

### Linux

**AppImage does nothing when double-clicked** — the file needs the executable bit:

```bash
chmod +x Safelight-<version>.AppImage
./Safelight-<version>.AppImage
```

**AppImage error: "fuse: device not found"** — FUSE 2 is required. Install it:

```bash
# Debian/Ubuntu
sudo apt install libfuse2
# Fedora
sudo dnf install fuse
# Arch
sudo pacman -S fuse2
```

Alternatively, extract and run without FUSE: `./Safelight-<version>.AppImage --appimage-extract && ./squashfs-root/AppRun`.

**Snap — photos on an external drive or memory card don't open** — a snap may only read your home folder until you allow more. Run this once; it works straight away, for drives under `/media`, `/run/media` and `/mnt`:

```bash
sudo snap connect safelight:removable-media
```

Three things stay out of a snap's reach. It can't open hidden folders directly in your home folder (names that start with a dot). It can't move photos on another drive to the trash: they stay where they are, and Safelight says so. And it can't start programs installed outside it, which **External Editor** and some other extensions do. If you need one of these, use another package from the [list](#linux-desktop-app).

**Flatpak — app has no access to files** — Flatpak sandboxing restricts filesystem access. Grant the needed path with Flatseal or from the command line:

```bash
flatpak override --user --filesystem=host io.github.anthonyreimche.Safelight
```

**`.deb` / `.rpm` install fails with dependency errors** — install the missing system libraries first. Common culprits:

```bash
# Debian/Ubuntu
sudo apt --fix-broken install
# Fedora
sudo dnf install libXScrnSaver libappindicator-gtk3
```

**Colours look oversaturated on a wide-gamut monitor (Wayland)** — under Wayland, Chromium applies no display colour management, so sRGB values reach the panel unconverted unless the desktop converts them (KDE Plasma does once a Colour profile is set). The cause and the fixes, KDE's Colour profile, **Preferences ▸ Rendering ▸ Display profile** and the XWayland workaround (`--ozone-platform=x11`), are in the [FAQ](faq.md#colours-look-oversaturated-on-linux-with-a-wide-gamut-monitor).

### RAW and image quality

**RAW files look soft or load as small previews (browser)** — full-speed RAW decoding requires cross-origin isolation (`SharedArrayBuffer`), which the plain Vite dev server does not guarantee. Use the desktop app for full-resolution decoding. If you must use the browser, confirm the server sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.

**Unsupported RAW format / file shows as grey tile** — Safelight falls back to the embedded JPEG preview if libraw-wasm can't decode the file, and Develop's corner says "Preview (Safelight can't open this RAW yet)". A file with no usable preview at all shows a warning tile; hover it for the reason. Once two launches have failed on a file, Safelight stops trying it on every open. After updating Safelight, **Re-import** the photo or use **Preferences ▸ Previews ▸ Clear preview cache** to try it again. [Supported Cameras](supported-cameras.md) lists the cameras this version's decoder reads. A very new camera may need a newer decoder than Safelight has. Open a GitHub issue if your camera is listed but fails.

**Colours look wrong after decoding** — Safelight renders RAW files with each camera's standard colour matrix. It doesn't use camera-maker or Adobe profiles (DCP) yet, so colours can differ from the camera's own JPEG or from Lightroom. Try another display transform in Develop's bottom bar. If one camera looks clearly wrong, open a GitHub issue with a sample file.

### Projects and files

**Photos missing after restart (browser)** — folder permissions expire between browser sessions. Click **Reconnect** in the top bar to re-grant access; the desktop app is not affected once permission is granted.

**Edits lost / catalogue not saving** — Safelight writes to `.safelight/` inside the project folder. Ensure the folder is not read-only and is not inside a path that sync software (OneDrive, Dropbox) has locked. The first time you change a project after opening it, Safelight saves the catalogue as it was when you opened it as `.safelight/catalog.bak.json`. If `catalog.json` is later damaged or missing, Safelight restores it from that copy when you open the folder, and tells you so. A damaged catalogue is kept next to it, named `catalog.corrupt-` followed by the date and time (a damaged backup, `catalog.bak.corrupt-`). When edits you made while a folder was read-only are merged back, the catalogue from before the merge is kept the same way, as `catalog.before-merge-`. To go back to any of these, use **Preferences ▸ Previews ▸ This project's earlier catalogues**. If another program is using the catalogue, the folder doesn't open and nothing is changed. Wait a moment and open it again. If a save fails, a bar at the bottom of the window says "Couldn't save the catalogue" with the reason, and Safelight keeps trying until a save works; the bar then goes by itself. If you open another folder while the changes still can't be saved, Safelight keeps trying for a while, and tells you if it has to give up.

**Extension install fails ("Failed to fetch")** — extension installation downloads from GitHub. Check your internet connection and, on corporate networks, whether `raw.githubusercontent.com` is allowed through the firewall. You can also install extensions manually: clone the repo to a local folder, then drag-and-drop the folder onto the Extensions panel.

### Source builds

**Build fails with a Node/engine error or "Cannot find module"** — confirm you're on **Node 20.19+ or 22.12+** (`node -v`); Vite 8 rejects Node 18. Delete `node_modules/` and `package-lock.json` and re-run `npm install` if you see version conflicts. On Linux/macOS use [nvm](https://github.com/nvm-sh/nvm) to install Node 22.

**WSL2 Linux build fails with "rsync: command not found"** — install rsync in your WSL2 distro: `sudo apt install rsync`.

**Linux `pacman`/`rpm` build fails** — install the packaging tool the target needs: `pacman` → `sudo apt install libarchive-tools` (provides `bsdtar`); `rpm` → `sudo apt install rpm`.

**`electron-builder` can't download Electron / times out** — it caches binaries in `~/.cache/electron` and `~/.cache/electron-builder`; on a restricted network, set `ELECTRON_MIRROR` or pre-seed the cache, then re-run.

**Port already in use** — Vite automatically tries the next port (5174, 5175, …). If it keeps failing, find and kill the occupying process: `npx kill-port 5173`.
