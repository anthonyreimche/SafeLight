# System requirements

What a computer needs to run Safelight, what Safelight took when it was measured, and what hasn't been checked yet. To see how it runs on your own computer, use the [hardware check](../dev/hardware-check.md).

## What you need

| | Minimum |
|---|---|
| **Windows** | Windows 10 or later, 64-bit (x64), or Windows 11 on ARM |
| **macOS** | macOS 13 Ventura or later, Intel or Apple silicon |
| **Linux** | A 64-bit distribution (x64 or ARM64) that still gets updates |
| **Graphics** | Any graphics chip whose driver gives Safelight **WebGL2**, built into the processor or on a card |
| **Memory** | Not settled yet: see [What was measured](#what-was-measured) |
| **Disk** | About 530 MB for Safelight itself (version 3.3.0 on Windows), plus room for extensions and photo previews |

The system versions are the ones Electron 45, which Safelight is built on, supports.

When the graphics driver can't give WebGL2, Safelight draws with the processor from its next start and tells you. It works, but slowly, and it can't draw more than 8192 px across, so a larger photo is exported at that size. That is a way to get by, not a way to work.

## Computers with integrated graphics

Graphics built into the processor share the computer's memory, so what Safelight keeps on the graphics chip comes out of the same 8 or 16 GB as everything else. **Preferences ▸ Performance ▸ Integrated graphics** sets lighter settings in one click: photos are drawn at up to 2560 px while you edit, less is kept in graphics memory, and the next photo isn't prepared ahead. Exports stay at full size.

If Safelight still feels slow, close other programs, and turn off the extensions you don't use.

## What was measured

On January 1, 2027, a development build of Safelight 3.4.0 with only the official extensions opened, edited and exported three RAW files of 24 megapixels and one of 45. The computer was a desktop with an Intel Core i9-14900KF, 32 GB of memory and an NVIDIA GeForce RTX 4070 Ti, which is **not** low-end hardware. These are the most Safelight held in each step, all its processes together:

| | Default settings: memory | Graphics memory | **Integrated graphics** settings: memory | Graphics memory |
|---|---|---|---|---|
| The Library, after bringing in the four photos | 3.2 GB | 0.4 GB | 3.2 GB | 0.4 GB |
| Opening the photos in Develop | 4.5 GB | 1.1 GB | 4.7 GB | 0.8 GB |
| Editing | 4.4 GB | 0.9 GB | 2.8 GB | 0.7 GB |
| Zoomed to 100% | 4.5 GB | 1.0 GB | 2.3 GB | 0.7 GB |
| Exporting at full size | 5.9 GB | 2.9 GB | 5.1 GB | 2.3 GB |

The memory is read every two seconds, so shorter peaks are missed. Watched more closely, an edited 45-megapixel photo took up to 8.5 GB and 3.6 GB of graphics memory for a moment while it was exported as a JPEG, and 11.9 and 6.8 GB with output sharpening.

Exporting takes the most, whatever the settings, because exports are always drawn at full size. On a computer with integrated graphics, the graphics memory is taken from the computer's own, so the two columns add up. How a computer with 8 GB copes with that hasn't been tried.

No speeds are given: other programs were working on that computer at the time. The records are in [the developer docs](../dev/hardware-check.md#records).

## What hasn't been checked

Nobody has edited photos yet on a Windows or Linux computer with an ARM processor.

Safelight hasn't been measured on a computer with integrated graphics or with 8 GB of memory, so this page gives no minimum memory and makes no promise about speed there. If you have one, [running the check](../dev/hardware-check.md#run-it) and sending the record in a [GitHub issue](https://github.com/anthonyreimche/SafeLight/issues) would settle it.
