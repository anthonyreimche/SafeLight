// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #371: whether a panel's effect does something to a photo, for the dot its
// dock header shows. A panel with no image effect never does; one whose own
// switch is off, or whose stage is dormant, doesn't; one with any setting off
// its neutral value does.

import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_DEVELOP_PARAMS } from "@/catalog/types";
import { useRegistry, type RegisteredPanel } from "@/extensions/registry";
import { registerStageParams, unregisterExtensionParams } from "@/extensions/param-registry";
import type { ProcessingStageContribution } from "@/extensions/types";
import { panelChangesPhoto } from "./panel-active";

const AS_SHOT = 5200;

const panel = (id: string, extensionId: string, extra: Partial<RegisteredPanel> = {}): RegisteredPanel => ({
  id,
  title: id,
  component: () => null,
  extensionId,
  ...extra,
});

const tint: ProcessingStageContribution & { extensionId: string } = {
  id: "acme.tint",
  name: "Tint",
  phase: "scene-linear",
  glsl: "lin += tint * amount;",
  uniforms: [
    { key: "amount", glslType: "float", default: 0 },
    { key: "on", glslType: "bool", default: true },
    { key: "warmth", glslType: "float", default: 0.5 },
  ],
  dormantWhen: { amount: 0 },
  extensionId: "acme",
};

const state = (...panels: RegisteredPanel[]) => ({
  ...useRegistry.getState(),
  panels: Object.fromEntries(panels.map((p) => [p.id, p])),
  processingStages: { [tint.id]: tint } as ReturnType<typeof useRegistry.getState>["processingStages"],
  pipelines: {},
});

const look = (params: Partial<typeof DEFAULT_DEVELOP_PARAMS> = {}, paramBag: Record<string, unknown> = {}) => ({
  params: { ...DEFAULT_DEVELOP_PARAMS, ...params },
  paramBag,
});

afterEach(() => unregisterExtensionParams("acme"));

describe("panelChangesPhoto", () => {
  it("is false for a panel with no image effect", () => {
    const s = state(panel("acme.info", "nothing-here"));
    expect(panelChangesPhoto("acme.info", look({ exposure: 1 }), AS_SHOT, s)).toBe(false);
  });

  it("follows a core panel's own settings", () => {
    const s = state(panel("core.basic", "host", { owns: ["exposure", "contrast"] }));
    expect(panelChangesPhoto("core.basic", look(), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("core.basic", look({ exposure: 0.5 }), AS_SHOT, s)).toBe(true);
    expect(panelChangesPhoto("core.basic", look({ saturation: 20 }), AS_SHOT, s)).toBe(false);
  });

  it("counts temperature against the photo's as shot, as the panel's reset does", () => {
    const s = state(panel("core.wb", "host", { owns: ["temperature"] }));
    expect(panelChangesPhoto("core.wb", look({ temperature: AS_SHOT }), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("core.wb", look({ temperature: 4000 }), AS_SHOT, s)).toBe(true);
  });

  it("follows an extension panel's stage, and not while the stage is dormant", () => {
    registerStageParams("acme.tint", "Tint", "acme", tint.uniforms);
    const s = state(panel("acme.panel", "acme"));
    expect(panelChangesPhoto("acme.panel", look(), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("acme.panel", look({}, { "acme.tint.amount": 0.4 }), AS_SHOT, s)).toBe(true);
    expect(panelChangesPhoto("acme.panel", look({}, { "acme.tint.warmth": 0.9 }), AS_SHOT, s)).toBe(false);
  });

  it("doesn't read a stage as dormant by values it derives each frame, which the photo doesn't store", () => {
    const drawn: ProcessingStageContribution & { extensionId: string } = {
      ...tint,
      id: "acme.drawn",
      uniforms: [
        { key: "on", glslType: "bool", default: false },
        { key: "draws", glslType: "int", default: 0, derived: true },
      ],
      dormantWhen: { draws: 0 },
    };
    registerStageParams("acme.drawn", "Drawn", "acme", drawn.uniforms);
    const s = {
      ...state(panel("acme.panel", "acme", { switch: { param: "acme.drawn.on" } })),
      processingStages: { [drawn.id]: drawn } as ReturnType<typeof useRegistry.getState>["processingStages"],
    };
    expect(panelChangesPhoto("acme.panel", look({}, { "acme.drawn.on": true }), AS_SHOT, s)).toBe(true);
  });

  it("is false while the panel's own switch is off, whatever its settings", () => {
    registerStageParams("acme.tint", "Tint", "acme", tint.uniforms);
    const s = state(panel("acme.panel", "acme", { switch: { param: "acme.tint.on" } }));
    const painted = { "acme.tint.amount": 0.4 };
    expect(panelChangesPhoto("acme.panel", look({}, painted), AS_SHOT, s)).toBe(true);
    expect(panelChangesPhoto("acme.panel", look({}, { ...painted, "acme.tint.on": false }), AS_SHOT, s)).toBe(false);
  });

  it("follows the keys a panel's ownsBag names", () => {
    registerStageParams("acme.tint", "Tint", "acme", tint.uniforms);
    const s = state(panel("acme.layers", "acme", { ownsBag: ["acme.layers."] }));
    expect(panelChangesPhoto("acme.layers", look({}, { "acme.tint.amount": 0.4 }), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("acme.layers", look({}, { "acme.layers.list": [{ id: "a" }] }), AS_SHOT, s)).toBe(true);
  });

  it("counts the display transform a photo draws with, at its defaults, and not one it doesn't (#446)", () => {
    registerStageParams("acme.film", "Film", "acme", [{ key: "contrast", glslType: "float", default: 1 }]);
    const s = {
      ...state(panel("acme.panel", "acme")),
      pipelines: { "acme.film": { id: "acme.film", name: "Film", extensionId: "acme" } },
    };
    expect(panelChangesPhoto("acme.panel", look({ displayTransform: "acme.film" }), AS_SHOT, s)).toBe(true);
    expect(panelChangesPhoto("acme.panel", look(), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("acme.panel", look({}, { "acme.film.contrast": 1.4 }), AS_SHOT, s)).toBe(false);
  });

  it("counts an effect its own switch turns on, untouched, unless its stage is dormant (#388)", () => {
    const sharp: ProcessingStageContribution & { extensionId: string } = {
      ...tint,
      id: "acme.sharp",
      uniforms: [{ key: "on", glslType: "float", default: 1 }],
      dormantWhen: undefined,
    };
    registerStageParams("acme.sharp", "Sharp", "acme", sharp.uniforms);
    registerStageParams("acme.tint", "Tint", "acme", tint.uniforms);
    const stages = { [tint.id]: tint, [sharp.id]: sharp } as ReturnType<typeof useRegistry.getState>["processingStages"];
    const s = {
      ...state(
        panel("acme.sharpen", "acme", { switch: { param: "acme.sharp.on" } }),
        panel("acme.tinted", "acme", { switch: { param: "acme.tint.on" }, ownsBag: ["acme.tint."] }),
      ),
      processingStages: stages,
    };
    expect(panelChangesPhoto("acme.sharpen", look(), AS_SHOT, s)).toBe(true);
    expect(panelChangesPhoto("acme.sharpen", look({}, { "acme.sharp.on": 0 }), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("acme.tinted", look(), AS_SHOT, s)).toBe(false);
    expect(panelChangesPhoto("acme.tinted", look({}, { "acme.tint.amount": 0.4 }), AS_SHOT, s)).toBe(true);
  });
});
