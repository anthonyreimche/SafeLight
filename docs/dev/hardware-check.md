# Checking Safelight on a computer

The hardware check runs Safelight through the same session on any computer and writes down whether it held up, how much memory it took and how long it kept you waiting. Its records are what the [system requirements](../user/system-requirements.md) are based on.

## What it does

It starts Safelight with a profile and a photo folder of its own, so the Safelight you use, its settings and your photos are left alone. Then it:

1. draws four RAW files from a fixed seed, three of 24 megapixels and one of 45, so every computer decodes the same bytes and nothing has to be downloaded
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
| `--work <folder>` | Keep the profile and photos in this folder instead of a temporary one |
| `--out <file>` | Where to write the record |

## Reading a record

- **Memory** is sampled every two seconds. `privateMB` is what all of Safelight's processes together asked the system for, and `gpuDedicatedMB` and `gpuSharedMB` are their graphics memory. With integrated graphics that memory comes out of the computer's own, so `withGraphicsMB`, the most of both held at one moment, is the figure to compare with the memory installed. Graphics memory is read on Windows only, and on macOS no memory is read.
- **Times** depend on what else the computer is doing. The check measures the processor for three seconds before it starts Safelight, and when other programs take more than 10% of it, it marks the times as not comparable. Don't publish those.
- `drawAndReadMs` is the time to draw one edit at full view and read it back from the graphics card. It is a little more than you wait for during a drag.
- The record holds the processor, memory, graphics card and driver, and the versions of Safelight and its extensions. It holds no user name, computer name or file path.

## Records

Every row comes from a record in [`hardware-checks/`](hardware-checks/). To add yours, put the JSON file there and paste the row the check printed.

TABLE_HERE

## Still to run

OPEN_HERE
