// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A uniform's display mapping (UniformDeclaration.display): the descriptor
// carries it, and core's formatter shows a stored value as its slider does.
// The cases are Local Contrast's, whose Detail stores 0.25 and shows 125.

import { afterEach, describe, expect, it } from "vitest";
import { getParamDescriptor, registerStageParams, unregisterExtensionParams } from "./param-registry";
import { formatParamValue, shownParamValue } from "./param-display";
import type { UniformDeclaration } from "./types";

const EXT = "test.display";
const STAGE = "test.display.s";

const UNIFORMS: UniformDeclaration[] = [
  {
    key: "detail",
    glslType: "float",
    default: 0.25,
    range: { min: -1, max: 4 },
    label: "Detail",
    display: { scale: 100, offset: 100, decimals: 0 },
  },
  {
    key: "midtone",
    glslType: "float",
    default: 0.5,
    range: { min: 0.001, max: 1, step: 0.001 },
    display: { scale: 100, unit: "%" },
  },
  { key: "amount", glslType: "float", default: 0, range: { min: -1, max: 1, step: 0.01 } },
  { key: "radius", glslType: "float", default: 10, display: { unit: "px" } },
  { key: "stock", glslType: "int", default: 0, label: "Film type", display: { options: ["Off", "Colour", "B&W"] } },
];

const descriptor = (key: string) => {
  const d = getParamDescriptor(`${STAGE}.${key}`);
  if (!d) throw new Error(`no descriptor for ${key}`);
  return d;
};

afterEach(() => unregisterExtensionParams(EXT));

describe("a uniform's display mapping", () => {
  it("rides the descriptor as declared", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(descriptor("detail").display).toEqual({ scale: 100, offset: 100, decimals: 0 });
    expect(descriptor("amount").display).toBeUndefined();
  });

  it("keeps only the fields that make sense", () => {
    // Untyped on purpose: a stage from an extension's JS can declare anything.
    const raw: unknown = { scale: 0, offset: "100", unit: 7, decimals: 2.5 };
    const odd: unknown = { scale: Number.NaN, offset: 5, unit: "°", decimals: -1 };
    registerStageParams(STAGE, "S", EXT, [
      { key: "a", glslType: "float", default: 0, display: raw as UniformDeclaration["display"] },
      { key: "b", glslType: "float", default: 0, display: odd as UniformDeclaration["display"] },
      { key: "c", glslType: "float", default: 0, display: "x" as unknown as UniformDeclaration["display"] },
    ]);
    expect(descriptor("a").display).toBeUndefined();
    expect(descriptor("b").display).toEqual({ offset: 5, unit: "°" });
    expect(descriptor("c").display).toBeUndefined();
  });

  it("keeps option names only as a list of words", () => {
    const names: unknown = { options: ["Off", "On"] };
    const empty: unknown = { options: [] };
    const mixed: unknown = { options: ["Off", 1] };
    const blank: unknown = { options: ["Off", ""] };
    const loose: unknown = { options: "Off" };
    const declared = { names, empty, mixed, blank, loose };
    registerStageParams(
      STAGE,
      "S",
      EXT,
      Object.entries(declared).map(([key, display]) => ({
        key,
        glslType: "int" as const,
        default: 0,
        display: display as UniformDeclaration["display"],
      })),
    );
    expect(descriptor("names").display).toEqual({ options: ["Off", "On"] });
    for (const key of ["empty", "mixed", "blank", "loose"]) expect(descriptor(key).display).toBeUndefined();
  });

  it("maps a stored value to the one the slider shows", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(shownParamValue(descriptor("detail"), 1.75)).toBe(275);
    expect(shownParamValue(descriptor("detail"), 1.75, { change: true })).toBe(175);
    expect(shownParamValue(descriptor("amount"), 0.5)).toBe(0.5);
  });
});

describe("formatParamValue", () => {
  it("shows a value as its slider does, at the declared decimals", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("detail"), 1.75)).toBe("275");
    expect(formatParamValue(descriptor("detail"), -1)).toBe("0");
    expect(formatParamValue(descriptor("detail"), 0.123456)).toBe("112");
  });

  it("takes the decimals from the step as shown and drops trailing zeros", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("midtone"), 0.5)).toBe("50%");
    expect(formatParamValue(descriptor("midtone"), 0.0125)).toBe("1.3%");
  });

  it("signs a value whose shown range has a negative side, as the slider does", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("amount"), 0.25)).toBe("+0.25");
    expect(formatParamValue(descriptor("amount"), -0.25)).toBe("-0.25");
    expect(formatParamValue(descriptor("amount"), 0)).toBe("0");
  });

  it("signs a change and leaves the offset out of it", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("detail"), 1, { change: true })).toBe("+100");
    expect(formatParamValue(descriptor("detail"), -0.5, { change: true })).toBe("-50");
    expect(formatParamValue(descriptor("midtone"), 0.1, { change: true })).toBe("+10%");
  });

  it("puts a space before a unit that is a word", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("radius"), 12.5)).toBe("12.5 px");
  });

  it("names a stored value by its option, counting from 0", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("stock"), 0)).toBe("Off");
    expect(formatParamValue(descriptor("stock"), 1)).toBe("Colour");
    expect(formatParamValue(descriptor("stock"), 2)).toBe("B&W");
  });

  it("shows the number of a value no option names", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("stock"), 3)).toBe("3");
    expect(formatParamValue(descriptor("stock"), -1)).toBe("-1");
    expect(formatParamValue(descriptor("stock"), 0.5)).toBe("0.5");
  });

  it("leaves a change of a named value a number, since no option names it", () => {
    registerStageParams(STAGE, "S", EXT, UNIFORMS);
    expect(formatParamValue(descriptor("stock"), 1, { change: true })).toBe("+1");
  });

  it("shows a value with no descriptor to two decimals at most", () => {
    expect(formatParamValue(undefined, 1.23456)).toBe("1.23");
    expect(formatParamValue(undefined, 0.5, { change: true })).toBe("+0.5");
  });
});
