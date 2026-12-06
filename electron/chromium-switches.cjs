// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Chromium switches a launch starts with, for the app and for the `slu`
// engine alike, so a render in the engine takes the same path as one in the
// app. They must be appended before app `ready`. Pure, so the unit suite pins
// them.

"use strict";

const { angleSwitches, graphicsCardSwitches } = require("./gpu-backend.cjs");

/** Every switch a launch on `backend` appends, as [name, value?], in order. */
function chromiumSwitches(backend, platform) {
  return [
    ...angleSwitches(backend),
    ...graphicsCardSwitches(backend).map(([name]) => [name]),
    ...(platform === "linux"
      ? [
          ["disable-gpu-sandbox"],
          ["enable-webgl"],
          // Native Wayland rendering (no XWayland overhead); auto-detects X11 too.
          ["ozone-platform-hint", "auto"],
        ]
      : []),
    // SharedArrayBuffer: Chromium only grants crossOriginIsolated on http(s)
    // origins, so the COOP/COEP headers on app:// are not honoured and
    // libraw-wasm would fall back to the slow CPU decoder / embedded JPEG
    // preview. This re-enables SAB unconditionally (safe here — we only load
    // our own bundle).
    ["enable-features", "CanvasOopRasterization,SharedArrayBuffer"],
    // Keep RAW-decode workers and renders at full speed when the window is
    // occluded, in the background or never shown.
    ["disable-renderer-backgrounding"],
    ["disable-background-timer-throttling"],
    ["disable-backgrounding-occluded-windows"],
    // Privacy: Safelight ships no telemetry of its own. Belt-and-suspenders,
    // turn off Chromium's own background network services so no
    // component-update or domain-reliability traffic leaves the machine
    // without an explicit user action.
    ["disable-domain-reliability"],
    ["disable-component-update"],
    // Chromium probes the Vulkan loader on every Linux launch whatever ANGLE
    // backend was picked; under a GL one it only costs start-up time.
    ["disable-features", `Translate,MediaRouter,OptimizationHints${platform === "linux" && backend !== "vulkan" ? ",Vulkan" : ""}`],
  ];
}

/** The environment variables to add before the GPU process starts. The Vulkan
 *  loader is told to load no drivers when the backend isn't Vulkan, unless the
 *  person has set that themselves.
 *  @param {string} backend
 *  @param {string} platform
 *  @param {Record<string, string | undefined>} env */
function linuxEnv(backend, platform, env) {
  if (platform !== "linux" || backend === "vulkan" || env.VK_LOADER_DRIVERS_SELECT !== undefined) return {};
  return { VK_LOADER_DRIVERS_SELECT: "none" };
}

/** Appends `switches` to app.commandLine. */
function appendSwitches(commandLine, switches) {
  for (const [name, value] of switches) {
    if (value === undefined) commandLine.appendSwitch(name);
    else commandLine.appendSwitch(name, value);
  }
}

module.exports = { chromiumSwitches, linuxEnv, appendSwitches };
