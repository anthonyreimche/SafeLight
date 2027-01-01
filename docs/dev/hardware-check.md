# Checking Safelight on a computer

The hardware check runs Safelight through the same session on any computer and writes down whether it held up, how much memory it took and how long it kept you waiting. Its records are what the [system requirements](../user/system-requirements.md) are based on.

## What it does

It starts Safelight with a profile and a photo folder of its own, so the Safelight you use, its settings and your photos are left alone. Then it:

1. makes four RAW files from a fixed seed, three of 24 megapixels and one of 45, so every computer decodes the same bytes and nothing has to be downloaded
2. opens each photo in Develop and waits until it is drawn from its RAW data
3. drags Exposure for six seconds with eleven Basic and Detail adjustments on, then draws 20 more edits one at a time
4. zooms to 100%
5. exports every photo as a full-size JPEG
6. asks Safelight whether a process crashed, a render failed, or the graphics card refused a tool

The check passes when every step finishes: each photo opened from its RAW data, every edit drawn, every export at full size, and no crash or refused tool. It doesn't fail a computer for being slow. The times are in the record, and whether they are good enough is a judgment for whoever reads it.

## Run it

You need an installed Safelight that has been started once and has finished its setup, because the check copies the official extensions from it. You also need the [`build-scripts/hardware-check`](../../build-scripts/hardware-check/) folder and Node.js 22 or later.

Close other programs, plug a laptop into power, and run both of these:

```bash
node build-scripts/hardware-check/hardware-check.mjs
node build-scripts/hardware-check/hardware-check.mjs --settings integrated
```

The first uses Safelight's own defaults. The second uses the settings of **Preferences ▸ Performance ▸ Integrated graphics**. A window opens and works by itself. Leave it in front until the terminal prints the result and the path of the record, a JSON file.

| Option | What it's for |
|---|---|
| `--app <file>` | Another copy of Safelight than the installed one |
| `--core <folder>` | A source checkout, after `npm run build` |
| `--backend <name>` | A graphics backend from **Preferences ▸ Rendering**, such as `d3d11-warp`, which draws on the processor on Windows |
| `--photos <folder>` | Your own photos in place of the standard ones. They are copied first |
| `--plugins <folder>` | Where to copy the official extensions from |
| `--work <folder>` | Keep the profile and photos in this folder, which has to be empty or an earlier check's, instead of a temporary one |
| `--no-times` | Leave the times out, when other programs are working on the computer |
| `--out <file>` | Where to write the record |

## Reading a record

- **Memory** is sampled every two seconds. `privateMB` is what all of Safelight's processes together asked the system for, and `gpuDedicatedMB` and `gpuSharedMB` are their graphics memory. With integrated graphics that memory comes out of the computer's own, so `withGraphicsMB`, the most of both held at one moment, is the figure to compare with the memory installed. Graphics memory is read on Windows only, and on macOS no memory is read.
- **Times** depend on what else the computer is doing. The check measures the processor for three seconds before it starts Safelight and again after it has closed it. When other programs take more than 10% of it either time, the times are left out of the record.
- `drawAndReadMs` is the time to draw one edit at full view and read it back from the graphics card. It is a little more than you wait for during a drag.
- The record holds the processor, memory, graphics card and driver, and the versions of Safelight and its extensions. It holds no user name or computer name. With `--photos` it also names your photos.

## Records

Every row comes from a record in [`hardware-checks/`](hardware-checks/). To add yours, put the JSON file there and paste the row the check printed.

| Date | Safelight | Computer | Graphics | Settings | Result | Memory | Graphics memory | Opening each photo | One edit | Record |
|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-01 | 3.3.0 at 7279fff | Intel(R) Core(TM) i9-14900KF, 31.8 GB | NVIDIA GeForce RTX 4070 Ti | default | passed | 5.9 GB | 2.9 GB | not comparable | not comparable | [record](hardware-checks/2027-01-01-rtx-4070-ti-default.json) |
| 2027-01-01 | 3.3.0 at 7279fff | Intel(R) Core(TM) i9-14900KF, 31.8 GB | NVIDIA GeForce RTX 4070 Ti | integrated | passed | 5.1 GB | 2.3 GB | not comparable | not comparable | [record](hardware-checks/2027-01-01-rtx-4070-ti-integrated.json) |
| 2026-12-31 | 3.3.0 at 6de10e8 | Intel(R) Core(TM) i9-14900KF, 31.8 GB | NVIDIA GeForce RTX 4070 Ti | default | passed | 10.8 GB | 6.2 GB | not comparable | not comparable | [record](hardware-checks/2026-12-31-rtx-4070-ti-default.json) |
| 2026-12-31 | 3.3.0 at 6de10e8 | Intel(R) Core(TM) i9-14900KF, 31.8 GB | NVIDIA GeForce RTX 4070 Ti | integrated | passed | 9.8 GB | 6.0 GB | not comparable | not comparable | [record](hardware-checks/2026-12-31-rtx-4070-ti-integrated.json) |
| 2026-12-31 | 3.3.0 at 6de10e8 | Intel(R) Core(TM) i9-14900KF, 31.8 GB | SwiftShader Device (Subzero) (swiftshader) | integrated | 1 failed | 7.3 GB | 0.0 GB | not comparable | not comparable | [record](hardware-checks/2026-12-31-swiftshader-integrated.json) |

For a source checkout, the version is the last release's, followed by the commit that was built. "Not comparable" means other programs were busy, or the check was run with `--no-times`; the times are then left out of the record too.

SwiftShader draws on the processor. It is what Safelight falls back to without a working graphics driver. Its one failure is the 45-megapixel photo, exported at 8192 px across because SwiftShader holds no larger texture.

## Still to run

None of these computers is low-end, so these runs are still missing. Each is both commands under [Run it](#run-it), on a released Safelight, with nothing else open:

1. **Intel integrated graphics with 8 GB of memory**, such as a laptop with UHD Graphics. This one decides whether 8 GB can be the minimum.
2. **AMD integrated graphics** with 8 or 16 GB, such as a Radeon 760M.
3. **Any computer with 16 GB** and integrated graphics, if the first one fails or crawls.

What to look for in each record:

- `problems` is empty. If it isn't, that computer is under the minimum, or there is a bug to fix.
- `timesComparable` is true. If not, close what is running and start again.
- `memory.withGraphicsMB` against `machine.memoryMB`. When Safelight takes more than the computer has, Windows moves the rest to the disk, and the export times show it.
- `edit.drawAndReadMs` and each photo's `opened.ms`, for a decision on what counts as fast enough.

Then put the minimum memory in the [system requirements](../user/system-requirements.md), with the computer it was measured on.
