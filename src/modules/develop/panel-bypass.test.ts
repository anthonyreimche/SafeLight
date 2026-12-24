// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A held panel's preview-off eye resets the develop params the panel owns: the
// ones its contribution declares (PanelContribution.owns), else the built-in
// list for the Essentials that don't declare them yet.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_DEVELOP_PARAMS, type DevelopParams } from "@/catalog/types";
import {
  useRegistry,
  type RegisteredPanel,
  type RegisteredPipeline,
  type RegisteredProcessingStage,
} from "@/extensions/registry";
import { registerComputedParams, registerStageParams, unregisterExtensionParams } from "@/extensions/param-registry";
import { DEFAULT_PIPELINE, usePipelineStore } from "@/extensions/pipelines";
import { pasteLook } from "@/catalog/paste-look";
import { applyPanelBypass, bypassParamBag, panelIsPreviewable, switchPanelsOff } from "./panel-bypass";

const panel = (id: string, extensionId: string, owns?: RegisteredPanel["owns"]): RegisteredPanel => ({
  id,
  title: id,
  component: () => null,
  extensionId,
  ...(owns && { owns }),
});

const withPanels = (...panels: RegisteredPanel[]) => ({
  ...useRegistry.getState(),
  panels: Object.fromEntries(panels.map((p) => [p.id, p])),
  processingStages: {},
});

const edited: DevelopParams = {
  ...DEFAULT_DEVELOP_PARAMS,
  exposure: 1,
  contrast: 30,
  vignette: { ...DEFAULT_DEVELOP_PARAMS.vignette, amount: -20 },
  sharpening: 60,
  luminanceNR: 40,
};

afterEach(() => unregisterExtensionParams("my-ext"));

describe("a panel that declares owns", () => {
  const state = withPanels(panel("my-ext.tone", "my-ext", ["exposure", "vignette"]));
  const held = { "my-ext.tone": true };

  it("resets those params while held, and nothing else", () => {
    const drawn = applyPanelBypass(edited, held, state);
    expect(drawn.exposure).toBe(DEFAULT_DEVELOP_PARAMS.exposure);
    expect(drawn.vignette).toEqual(DEFAULT_DEVELOP_PARAMS.vignette);
    expect(drawn.contrast).toBe(30);
    expect(edited.exposure).toBe(1);
  });

  it("can be previewed off without a stage of its own", () => {
    expect(panelIsPreviewable("my-ext.tone", state)).toBe(true);
    expect(panelIsPreviewable("my-ext.info", withPanels(panel("my-ext.info", "my-ext")))).toBe(false);
  });

  // Its owned params are what the eye hides; the extension's other stages
  // belong to its other panels.
  it("leaves its extension's stage params alone", () => {
    registerStageParams("my-ext.glow", "Glow", "my-ext", [{ key: "amount", glslType: "float", default: 0 }]);
    const bag = { "my-ext.glow.amount": 5 };
    expect(bypassParamBag(bag, held, state)).toBe(bag);
  });

  it("drops an extension panel's stage params when it owns none", () => {
    registerStageParams("my-ext.glow", "Glow", "my-ext", [{ key: "amount", glslType: "float", default: 0 }]);
    const bare = withPanels(panel("my-ext.glow-panel", "my-ext"));
    const bag = { "my-ext.glow.amount": 5, "other.x.y": 1 };
    expect(bypassParamBag(bag, { "my-ext.glow-panel": true }, bare)).toEqual({ "other.x.y": 1 });
  });

  it("drops its stages' texture values too, which have no uniform of their own", () => {
    const stage = { id: "my-ext.paint", extensionId: "my-ext" } as RegisteredProcessingStage;
    const other = { id: "other.paint", extensionId: "other" } as RegisteredProcessingStage;
    const bare = {
      ...withPanels(panel("my-ext.paint-panel", "my-ext")),
      processingStages: { [stage.id]: stage, [other.id]: other },
    };
    const bag = { "my-ext.paint.layers": [{ id: "a", dabs: [] }], "other.paint.layers": [] };
    expect(bypassParamBag(bag, { "my-ext.paint-panel": true }, bare)).toEqual({ "other.paint.layers": [] });
  });

  it("takes the place of the built-in list for an Essential's panel", () => {
    const declared = withPanels(panel("core.detail", "safelight.detail", ["sharpening"]));
    const drawn = applyPanelBypass(edited, { "core.detail": true }, declared);
    expect(drawn.sharpening).toBe(DEFAULT_DEVELOP_PARAMS.sharpening);
    expect(drawn.luminanceNR).toBe(40);
  });
});

// One extension can run many panels off the same stage (a filter store whose
// filters each get a panel), so a panel can name the bag keys its own effect
// lives in and the eye hides only those.
describe("a panel that declares ownsBag", () => {
  const stage = { id: "gmic.f", extensionId: "gmic" } as RegisteredProcessingStage;
  const withBagPanels = (...panels: RegisteredPanel[]) => ({
    ...withPanels(...panels),
    processingStages: { [stage.id]: stage },
  });
  const bagPanel = (id: string, ownsBag: readonly string[], owns?: RegisteredPanel["owns"]): RegisteredPanel => ({
    ...panel(id, "gmic", owns),
    ownsBag,
  });
  const bag = {
    "gmic.f.abc.amount": 5,
    "gmic.f.abc.mode": 2,
    "gmic.f.abcd.amount": 3,
    "gmic.f.def.amount": 7,
    "gmic.f.order": ["abc", "def"],
  };

  it("drops only the keys under its prefixes and exact keys", () => {
    const state = withBagPanels(bagPanel("gmic.abc", ["gmic.f.abc.", "gmic.f.order"]), bagPanel("gmic.def", ["gmic.f.def."]));
    expect(bypassParamBag(bag, { "gmic.abc": true }, state)).toEqual({
      "gmic.f.abcd.amount": 3,
      "gmic.f.def.amount": 7,
    });
  });

  it("leaves the bag alone while its eye isn't held", () => {
    const state = withBagPanels(bagPanel("gmic.abc", ["gmic.f.abc."]));
    expect(bypassParamBag(bag, { "gmic.abc": false }, state)).toBe(bag);
  });

  it("drops only its own keys from the extension's view values drawn over the bag", () => {
    const state = withBagPanels(bagPanel("gmic.abc", ["gmic.f.abc."]));
    const shown = { ...bag, "gmic.f.abc.highlight": 1, "gmic.f.def.highlight": 1 };
    expect(bypassParamBag(shown, { "gmic.abc": true }, state)).toEqual({
      "gmic.f.abcd.amount": 3,
      "gmic.f.def.amount": 7,
      "gmic.f.order": ["abc", "def"],
      "gmic.f.def.highlight": 1,
    });
  });

  it("previews both off when it also declares owns", () => {
    const state = withBagPanels(bagPanel("gmic.abc", ["gmic.f.abc."], ["exposure"]));
    const held = { "gmic.abc": true };
    expect(applyPanelBypass(edited, held, state).exposure).toBe(DEFAULT_DEVELOP_PARAMS.exposure);
    expect(bypassParamBag(bag, held, state)).toEqual({
      "gmic.f.abcd.amount": 3,
      "gmic.f.def.amount": 7,
      "gmic.f.order": ["abc", "def"],
    });
  });

  it("can be previewed off without a stage of its extension's", () => {
    expect(panelIsPreviewable("gmic.abc", withPanels(bagPanel("gmic.abc", ["gmic.f.abc."])))).toBe(true);
    expect(panelIsPreviewable("gmic.none", withPanels(bagPanel("gmic.none", [])))).toBe(false);
  });

  it("an empty list owns nothing, even beside its extension's stages: no eye, nothing held off", () => {
    const state = withBagPanels(bagPanel("gmic.store", []));
    expect(panelIsPreviewable("gmic.store", state)).toBe(false);
    expect(bypassParamBag(bag, { "gmic.store": true }, state)).toBe(bag);
  });
});

describe("an Essential's panel that doesn't declare owns", () => {
  it("resets the built-in list's params, noise reduction with Detail's sharpening", () => {
    const state = withPanels(panel("core.detail", "safelight.detail"));
    const drawn = applyPanelBypass(edited, { "core.detail": true }, state);
    expect(drawn.sharpening).toBe(DEFAULT_DEVELOP_PARAMS.sharpening);
    expect(drawn.luminanceNR).toBe(DEFAULT_DEVELOP_PARAMS.luminanceNR);
    expect(panelIsPreviewable("core.detail", state)).toBe(true);
  });

  it("is the same object back when nothing held owns params", () => {
    expect(applyPanelBypass(edited, { "core.detail": false }, withPanels())).toBe(edited);
  });
});

// A tone mapper's effect is the photo drawing with it, its settings at their
// defaults too (#446, #449). Off, the photo follows the Preferences default, as
// it does with no pick: the built-in transform only by that choice, since it can
// look nothing like what the photo drew with before (#389).
describe("a panel whose extension registers a display transform", () => {
  const builtin = { id: DEFAULT_PIPELINE, name: "Built-in", extensionId: "core" } as RegisteredPipeline;
  const filmic = { id: "tonemap.filmic", name: "Filmic", extensionId: "tonemap" } as RegisteredPipeline;
  const other = { id: "other.look", name: "Look", extensionId: "other" } as RegisteredPipeline;
  const state = {
    ...withPanels(panel("tonemap.panel", "tonemap"), panel("core.about", "core")),
    pipelines: { [builtin.id]: builtin, [filmic.id]: filmic, [other.id]: other },
  };
  const held = { "tonemap.panel": true };
  const picked = { ...edited, displayTransform: filmic.id };
  const bag = { "tonemap.filmic.contrast": 1.4, "other.look.amount": 2 };

  beforeEach(() => registerStageParams(filmic.id, filmic.name, "tonemap", [{ key: "contrast", glslType: "float", default: 1 }]));
  afterEach(() => {
    unregisterExtensionParams("tonemap");
    usePipelineStore.setState({ activeId: DEFAULT_PIPELINE });
  });

  it("can be previewed off, unlike a panel of the extension holding the built-in transform", () => {
    expect(panelIsPreviewable("tonemap.panel", state)).toBe(true);
    expect(panelIsPreviewable("core.about", state)).toBe(false);
  });

  it("draws with the Preferences default while held, as the photo does without the pick", () => {
    expect(applyPanelBypass(picked, held, state).displayTransform).toBeNull();
    expect(applyPanelBypass(picked, held, state).exposure).toBe(1);
    expect(bypassParamBag(bag, held, state)).toEqual({ "other.look.amount": 2 });
  });

  it("draws with the built-in transform while held when that default is one of its extension's", () => {
    usePipelineStore.setState({ activeId: filmic.id });
    expect(applyPanelBypass(edited, held, state).displayTransform).toBe(DEFAULT_PIPELINE);
    expect(applyPanelBypass(picked, held, state).displayTransform).toBe(DEFAULT_PIPELINE);
  });

  it("leaves another extension's transform alone", () => {
    const params = { ...edited, displayTransform: other.id };
    expect(applyPanelBypass(params, held, state)).toBe(params);
  });

  it("switches off for good with nothing but the pick to take", () => {
    const { edit, taken } = switchPanelsOff({ params: picked, paramBag: {} }, ["tonemap.panel"], 5200, state);
    expect(edit.params.displayTransform).toBeNull();
    expect(taken).toEqual({ params: { displayTransform: filmic.id }, paramBag: {} });
    expect(switchPanelsOff(edit, ["tonemap.panel"], 5200, state).taken).toEqual({ params: {}, paramBag: {} });
  });

  it("takes its settings with the pick, and hands both back", () => {
    const { edit, taken } = switchPanelsOff({ params: picked, paramBag: bag }, ["tonemap.panel"], 5200, state);
    expect(edit.paramBag).toEqual({ "tonemap.filmic.contrast": 1, "other.look.amount": 2 });
    expect(taken).toEqual({
      params: { displayTransform: filmic.id },
      paramBag: { "tonemap.filmic.contrast": 1.4 },
    });
  });

  it("switches off for good to the built-in transform when the photo follows a default of its extension's", () => {
    usePipelineStore.setState({ activeId: filmic.id });
    const { edit, taken } = switchPanelsOff({ params: edited, paramBag: {} }, ["tonemap.panel"], 5200, state);
    expect(edit.params.displayTransform).toBe(DEFAULT_PIPELINE);
    expect(taken.params).toEqual({ displayTransform: null });
  });

  it("takes nothing while the photo draws with another transform, its own settings changed or not", () => {
    const params = { ...edited, displayTransform: other.id };
    const { edit, taken } = switchPanelsOff({ params, paramBag: bag }, ["tonemap.panel"], 5200, state);
    expect(edit.params).toBe(params);
    expect(edit.paramBag).toBe(bag);
    expect(taken).toEqual({ params: {}, paramBag: {} });
  });
});

// Switching a panel off for good is an edit, not a view: the photo's edit with
// the panel's settings at their defaults, and the values that took out, so a
// switch can save them and put them back.
describe("switchPanelsOff", () => {
  const AS_SHOT = 5200;

  it("puts a panel's settings at their defaults and hands back the ones it changed", () => {
    const state = withPanels(panel("core.basic", "safelight.basic"));
    const { edit, taken } = switchPanelsOff({ params: edited, paramBag: {} }, ["core.basic"], AS_SHOT, state);
    expect(edit.params.exposure).toBe(DEFAULT_DEVELOP_PARAMS.exposure);
    expect(edit.params.contrast).toBe(DEFAULT_DEVELOP_PARAMS.contrast);
    expect(edit.params.sharpening).toBe(60);
    expect(taken.params).toEqual({ exposure: 1, contrast: 30 });
    expect(edited.exposure).toBe(1);
  });

  it("puts white balance back to the photo's as shot, as the panel's reset does", () => {
    const state = withPanels(panel("core.white-balance", "safelight.white-balance"));
    const warm = { ...edited, temperature: 7000, tint: 10 };
    const { edit, taken } = switchPanelsOff({ params: warm, paramBag: {} }, ["core.white-balance"], AS_SHOT, state);
    expect(edit.params.temperature).toBe(AS_SHOT);
    expect(edit.params.tint).toBe(0);
    expect(taken.params).toEqual({ temperature: 7000, tint: 10 });
  });

  it("takes nothing from a panel already at its defaults, and leaves the edit as it was", () => {
    const state = withPanels(panel("core.basic", "safelight.basic"));
    const plain = { params: { ...DEFAULT_DEVELOP_PARAMS, sharpening: 60 }, paramBag: { "other.x.y": 1 } };
    const { edit, taken } = switchPanelsOff(plain, ["core.basic"], AS_SHOT, state);
    expect(taken).toEqual({ params: {}, paramBag: {} });
    expect(edit.params).toBe(plain.params);
    expect(edit.paramBag).toBe(plain.paramBag);
  });

  it("drops the extension values the panel owns and hands them back", () => {
    const state = withPanels({ ...panel("gmic.abc", "gmic"), ownsBag: ["gmic.f.abc."] });
    const paramBag = { "gmic.f.abc.amount": 5, "gmic.f.def.amount": 7 };
    const { edit, taken } = switchPanelsOff({ params: edited, paramBag }, ["gmic.abc"], AS_SHOT, state);
    expect(edit.paramBag).toEqual({ "gmic.f.def.amount": 7 });
    expect(edit.params).toBe(edited);
    expect(taken).toEqual({ params: {}, paramBag: { "gmic.f.abc.amount": 5 } });
  });

  it("keeps the values an extension works out for the photo, which are no setting", () => {
    registerStageParams("my-ext.glow", "Glow", "my-ext", [
      { key: "amount", glslType: "float", default: 0 },
      { key: "level", glslType: "float", default: 0 },
    ]);
    registerComputedParams("my-ext.glow", "my-ext", ["level"]);
    const state = withPanels(panel("my-ext.glow-panel", "my-ext"));
    const paramBag = { "my-ext.glow.amount": 5, "my-ext.glow.level": 0.4 };
    const { edit, taken } = switchPanelsOff({ params: edited, paramBag }, ["my-ext.glow-panel"], AS_SHOT, state);
    expect(edit.paramBag).toEqual({ "my-ext.glow.amount": 0, "my-ext.glow.level": 0.4 });
    expect(taken.paramBag).toEqual({ "my-ext.glow.amount": 5 });
  });

  // A bag holds a setting at its default by leaving it out, and a paste lays
  // the copied bag over the target's: a switch that only dropped the values
  // would leave a target's own on. Off is a setting like any other, so the
  // stage's declared settings are written at their defaults; values it
  // declares no default for are taken out.
  it("writes the panel's settings at their defaults, so a paste carries it off", () => {
    registerStageParams("my-ext.blur", "Blur", "my-ext", [
      { key: "amount", glslType: "float", default: 0 },
      { key: "near", glslType: "float", default: 1 },
    ]);
    const blur = { id: "my-ext.blur", extensionId: "my-ext" } as RegisteredProcessingStage;
    const state = { ...withPanels(panel("my-ext.blur-panel", "my-ext")), processingStages: { [blur.id]: blur } };
    const on = { "my-ext.blur.amount": 50, "my-ext.blur.near": 0.8, "my-ext.blur.method": "simple" };
    const { edit, taken } = switchPanelsOff({ params: edited, paramBag: on }, ["my-ext.blur-panel"], AS_SHOT, state);
    expect(edit.paramBag).toEqual({ "my-ext.blur.amount": 0, "my-ext.blur.near": 1 });
    expect(taken.paramBag).toEqual(on);
    const target = { params: edited, paramBag: { ...on, "my-ext.blur.near": 0.5 } };
    expect(pasteLook(target, { params: {}, paramBag: edit.paramBag }).paramBag["my-ext.blur.amount"]).toBe(0);
  });

  it("takes nothing from settings already written at their defaults", () => {
    registerStageParams("my-ext.blur", "Blur", "my-ext", [{ key: "amount", glslType: "float", default: 0 }]);
    const state = withPanels(panel("my-ext.blur-panel", "my-ext"));
    const off = { params: edited, paramBag: { "my-ext.blur.amount": 0 } };
    const { edit, taken } = switchPanelsOff(off, ["my-ext.blur-panel"], AS_SHOT, state);
    expect(taken).toEqual({ params: {}, paramBag: {} });
    expect(edit.paramBag).toBe(off.paramBag);
  });
});

// #366: Panel Switches reads a panel as on only when its own settings move away
// from their defaults. Another extension's values never do that; the panel's
// own control does, by design.
describe("switchPanelsOff after a panel was switched off", () => {
  const AS_SHOT = 5200;
  const nothing = { params: {}, paramBag: {} };

  it("takes nothing from HSL when only Relight's values change", () => {
    registerStageParams("relight.light", "Relight", "relight", [{ key: "strength", glslType: "float", default: 0 }]);
    const state = withPanels(panel("core.hsl", "hsl", ["hsl"]), panel("relight.panel", "relight"));
    const off = { params: DEFAULT_DEVELOP_PARAMS, paramBag: { "relight.light.strength": 0.6 } };
    expect(switchPanelsOff(off, ["core.hsl"], AS_SHOT, state).taken).toEqual(nothing);
    unregisterExtensionParams("relight");
  });

  it("takes Saturation Curve's values once its own curve is dragged", () => {
    registerStageParams("saturation-curve.curve", "Saturation Curve", "saturation-curve", [
      { key: "lift", glslType: "float", default: 0 },
    ]);
    const state = withPanels(panel("saturation-curve.panel", "saturation-curve"));
    const dragged = { params: DEFAULT_DEVELOP_PARAMS, paramBag: { "saturation-curve.curve.lift": 0.2 } };
    expect(switchPanelsOff(dragged, ["saturation-curve.panel"], AS_SHOT, state).taken).toEqual({
      params: {},
      paramBag: { "saturation-curve.curve.lift": 0.2 },
    });
    unregisterExtensionParams("saturation-curve");
  });
});

// #388: the frame Crop & Straighten draws is Transform's to take only once
// Transform corrects something, as the frame is then drawn against it.
describe("Transform beside Crop & Straighten's frame", () => {
  const state = withPanels(panel("core.transform", "transform"), panel("core.crop", "crop"));
  const framed: DevelopParams = {
    ...DEFAULT_DEVELOP_PARAMS,
    straighten: 2,
    crop: { ...DEFAULT_DEVELOP_PARAMS.crop, x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
  };
  const keystoned: DevelopParams = { ...framed, transform: { ...DEFAULT_DEVELOP_PARAMS.transform, perspectiveV: 20 } };

  it("takes nothing from a photo that is only cropped and straightened", () => {
    expect(switchPanelsOff({ params: framed, paramBag: {} }, ["core.transform"], 5200, state).taken).toEqual({
      params: {},
      paramBag: {},
    });
  });

  it("leaves the frame in place while its eye is held on such a photo", () => {
    const drawn = applyPanelBypass(framed, { "core.transform": true }, state);
    expect(drawn.crop).toEqual(framed.crop);
    expect(drawn.straighten).toBe(2);
  });

  it("takes the frame along with a correction of its own", () => {
    const { taken } = switchPanelsOff({ params: keystoned, paramBag: {} }, ["core.transform"], 5200, state);
    expect(Object.keys(taken.params).sort()).toEqual(["crop", "straighten", "transform"]);
    const drawn = applyPanelBypass(keystoned, { "core.transform": true }, state);
    expect(drawn.crop).toEqual(DEFAULT_DEVELOP_PARAMS.crop);
    expect(drawn.straighten).toBe(DEFAULT_DEVELOP_PARAMS.straighten);
  });

  it("leaves Crop & Straighten taking its own frame", () => {
    const { taken } = switchPanelsOff({ params: framed, paramBag: {} }, ["core.crop"], 5200, state);
    expect(Object.keys(taken.params).sort()).toEqual(["crop", "straighten"]);
  });
});
