# System requirements

What a computer needs to run Safelight, what Safelight took when it was measured, and what hasn't been checked yet. To see how it runs on your own computer, use the [hardware check](../dev/hardware-check.md).

## What you need

| | Minimum |
|---|---|
| **Windows** | Windows 10 or later, 64-bit (x64) |
| **macOS** | macOS 13 Ventura or later, Intel or Apple silicon |
| **Linux** | A 64-bit (x64) distribution that still gets updates |
| **Graphics** | Any graphics chip whose driver gives Safelight **WebGL2**, built into the processor or on a card |
| **Memory** | Not settled yet: see [What was measured](#what-was-measured) |
| **Disk** | DISK_HERE |

The system versions are the ones Electron 45, which Safelight is built on, supports.

When the graphics driver can't give WebGL2, Safelight draws with the processor from its next start and tells you. SOFTWARE_HERE

## Computers with integrated graphics

Graphics built into the processor share the computer's memory, so what Safelight keeps on the graphics chip comes out of the same 8 or 16 GB as everything else. **Preferences ▸ Performance ▸ Integrated graphics** sets lighter settings in one click: photos are drawn at up to 2560 px while you edit, less is kept in graphics memory, and the next photo isn't prepared ahead. Exports stay at full size.

If Safelight still feels slow, close other programs, and turn off the extensions you don't use.

## What was measured

MEASURED_HERE

## What hasn't been checked

Safelight hasn't been measured on a computer with integrated graphics or with 8 GB of memory, so this page gives no minimum memory and makes no promise about speed there. If you have one, [running the check](../dev/hardware-check.md#run-it) and sending the record in a [GitHub issue](https://github.com/anthonyreimche/SafeLight/issues) would settle it.
