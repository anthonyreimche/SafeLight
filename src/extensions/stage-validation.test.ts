// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extensions are plain JavaScript, so `space` and `reads` arrive untyped. A
// value the core can't honour refuses the stage at registration rather than
// compiling it with values it never asked for.

import { describe, expect, it } from "vitest";
import { BUILTIN_DENOISE_ID } from "@/rendering/webgl/builtin-denoise";
import { CORE_EXTENSION_ID } from "./core-extension";
import { PROCESSING_PHASE_ORDER, type ProcessingStageContribution } from "./types";
import { checkStageContract, dormancyIgnored } from "./stage-validation";

const base: ProcessingStageContribution = {
  id: "acme.stage",
  name: "Stage",
  phase: "scene-linear",
  glsl: "",
  uniforms: [],
};

const withFields = (fields: Record<string, unknown>): ProcessingStageContribution =>
  // The point is passing values TypeScript would reject, as plain JS can.
  ({ ...base, ...fields }) as ProcessingStageContribution;

describe("checkStageContract", () => {
  it("accepts a stage without the new fields", () => {
    expect(checkStageContract(base)).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it.each([
    ["linear", undefined],
    ["linear", "rec709"],
    ["linear", "rec2020"],
    ["perceptual", undefined],
    ["perceptual", "rec709"],
    ["perceptual", "rec2020"],
  ])("accepts encoding %s with primaries %s", (encoding, primaries) => {
    const check = checkStageContract(withFields({ space: { encoding, primaries } }));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([]);
  });

  it.each([
    [{ encoding: "log" }],
    [{ encoding: "linear", primaries: "p3" }],
    ["linear"],
    [null],
  ])("refuses space that isn't an object or has invalid values: %o", (space) => {
    expect(checkStageContract(withFields({ space })).error).toMatch(/^stage "acme\.stage": /);
  });

  it("refuses an unknown reads value", () => {
    expect(checkStageContract(withFields({ reads: "edited" })).error).toMatch(/reads/);
  });

  it("accepts a whole process version to read the current image from", () => {
    const check = checkStageContract(withFields({ reads: "current", readsCurrentFrom: 2, passes: [{ glsl: "c = c;" }] }));
    expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it.each([[0], [1.5], ["2"], [null], [Infinity]])("refuses readsCurrentFrom %o", (readsCurrentFrom) => {
    expect(checkStageContract(withFields({ reads: "current", readsCurrentFrom, passes: [{ glsl: "c = c;" }] })).error).toMatch(
      /readsCurrentFrom/,
    );
  });

  it("warns that readsCurrentFrom without reads current is ignored", () => {
    const check = checkStageContract(withFields({ readsCurrentFrom: 2, passes: [{ glsl: "c = c;" }] }));
    expect(check.error).toBeNull();
    expect(check.warnings.join(" ")).toMatch(/readsCurrentFrom/);
  });

  it("accepts reads source explicitly", () => {
    const check = checkStageContract(withFields({ reads: "source" }));
    expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it("ignores reads current on a stage without passes, and says why", () => {
    const check = checkStageContract(withFields({ reads: "current" }));
    expect(check.error).toBeNull();
    expect(check.readsIgnored).toMatch(/has none/);
    expect(check.warnings).toEqual([]);
  });

  it("ignores reads current with empty passes array", () => {
    const check = checkStageContract(withFields({ reads: "current", passes: [] }));
    expect(check.error).toBeNull();
    expect(check.readsIgnored).toMatch(/has none/);
    expect(check.warnings).toEqual([]);
  });

  it("ignores reads current on a geometry stage", () => {
    const check = checkStageContract(
      withFields({ phase: "geometry", reads: "current", passes: [{ glsl: "" }] }),
    );
    expect(check.error).toBeNull();
    expect(check.readsIgnored).toMatch(/geometry/);
    expect(check.warnings).toEqual([]);
  });

  it("keeps reads current on a stage with passes", () => {
    const check = checkStageContract(withFields({ reads: "current", passes: [{ glsl: "" }] }));
    expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it("warns on unknown keys in space object", () => {
    const check = checkStageContract(
      withFields({ space: { encoding: "linear", primary: "rec2020" } }),
    );
    expect(check.error).toBeNull();
    expect(check.warnings).toContainEqual(expect.stringContaining("primary"));
  });

  it("warns when space is given to a geometry stage", () => {
    const check = checkStageContract(
      withFields({ phase: "geometry", space: { encoding: "linear" } }),
    );
    expect(check.error).toBeNull();
    expect(check.warnings).toContainEqual(expect.stringContaining("geometry"));
  });

  it.each([
    [{ space: { encoding: "toString" } }],
    [{ space: { encoding: "linear", primaries: "toString" } }],
    [{ reads: "toString" }],
  ])("refuses built-in names like toString that Object.hasOwn rejects", (fields) => {
    const check = checkStageContract(withFields(fields));
    expect(check.error).toMatch(/stage "acme\.stage":/);
  });

  it("handles JSON.stringify failures on BigInt gracefully", () => {
    const check = checkStageContract(withFields({ reads: 10n as unknown }));
    expect(check.error).toMatch(/stage "acme\.stage": reads/);
  });

  it("handles circular object in space gracefully", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const check = checkStageContract(withFields({ space: { encoding: circular as unknown } }));
    expect(check.error).toMatch(/space\.encoding/);
  });
});

// A message that quotes a bad value must not be what throws. Plain JavaScript can hand
// the check an object that `String()` refuses (one made with Object.create(null)) and
// that JSON.stringify won't print either; it is quoted by its tag. One that refuses
// even that (a revoked Proxy, a throwing Symbol.toStringTag getter, throwing traps) is
// quoted as "[unprintable]", so no message the check builds can throw.
describe("a value that can't be printed", () => {
  /** A kind of value, a way to make one, and what a message quotes it as. */
  const UNPRINTABLE: [string, () => Record<string, unknown>, string][] = [
    [
      "a cycle, with no prototype",
      () => {
        const value: Record<string, unknown> = Object.create(null);
        value.self = value;
        return value;
      },
      "[object Object]",
    ],
    [
      "a toJSON that answers nothing, with no prototype",
      () => {
        const value: Record<string, unknown> = Object.create(null);
        value.toJSON = () => undefined;
        return value;
      },
      "[object Object]",
    ],
    [
      "a revoked Proxy",
      () => {
        const { proxy, revoke } = Proxy.revocable<Record<string, unknown>>({}, {});
        revoke();
        return proxy;
      },
      "[unprintable]",
    ],
    [
      "a throwing Symbol.toStringTag getter, with no prototype and a toJSON that answers nothing",
      () => {
        const value: Record<string, unknown> = Object.create(null);
        value.toJSON = () => undefined;
        Object.defineProperty(value, Symbol.toStringTag, {
          get() {
            throw new Error("no tag");
          },
        });
        return value;
      },
      "[unprintable]",
    ],
    [
      "a Proxy whose every trap throws",
      () => {
        const everyTrapThrows = new Proxy(
          {},
          {
            get: () => () => {
              throw new Error("trap");
            },
          },
        );
        return new Proxy<Record<string, unknown>>({}, everyTrapThrows);
      },
      "[unprintable]",
    ],
  ];

  describe.each(UNPRINTABLE)("%s", (_kind, make, shown) => {
    it(`refuses it as space.encoding, quoting it as ${shown}`, () => {
      const check = checkStageContract(withFields({ space: { encoding: make() } }));
      expect(check.error).toBe(
        `stage "acme.stage": space.encoding must be "linear" or "perceptual", got ${shown}`,
      );
    });

    it(`refuses it as space.primaries, quoting it as ${shown}`, () => {
      const check = checkStageContract(
        withFields({ space: { encoding: "linear", primaries: make() } }),
      );
      expect(check.error).toBe(
        `stage "acme.stage": space.primaries must be "rec709" or "rec2020", got ${shown}`,
      );
    });

    it(`refuses it as reads, quoting it as ${shown}`, () => {
      const check = checkStageContract(withFields({ reads: make() }));
      expect(check.error).toBe(
        `stage "acme.stage": reads must be "source" or "current", got ${shown}`,
      );
    });

    it(`warns about it as the phase, quoting it as ${shown}, and still accepts the stage`, () => {
      const check = checkStageContract(withFields({ phase: make() }));
      expect(check.error).toBeNull();
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toContain(`stage "acme.stage": phase ${shown} is not one of `);
    });

    it(`names the stage ${shown} in a message when it is the id`, () => {
      const check = checkStageContract(withFields({ id: make(), phase: "post-effects" }));
      expect(check.error).toBeNull();
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toContain(`stage "${shown}": phase "post-effects" is not one of `);
    });
  });

  it("names a stage whose id is a symbol by the symbol", () => {
    const check = checkStageContract(withFields({ id: Symbol("acme"), phase: "post-effects" }));
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toContain(
      'stage "Symbol(acme)": phase "post-effects" is not one of ',
    );
  });
});

// A maskable stage runs again inside masks, which only the phases after mask
// coverage can do. A stage that asks elsewhere still registers, unmasked, and
// its author hears why.
describe("mask", () => {
  const clean = { error: null, readsIgnored: null, warnings: [] };

  it.each(["scene-linear", "tone-map", "display-adjust", "effects", "output-encode"])(
    "accepts a maskable %s stage without a warning",
    (phase) => {
      expect(checkStageContract(withFields({ phase, mask: { maskable: true } }))).toEqual(clean);
    },
  );

  it.each(["geometry", "decode", "noise-reduction"])(
    "warns that a %s stage, ahead of mask coverage, is never masked",
    (phase) => {
      const check = checkStageContract(withFields({ phase, mask: { maskable: true } }));
      expect(check.error).toBeNull();
      expect(check.warnings).toEqual([
        `stage "acme.stage": ${phase} stages run before mask coverage is known, so mask is ignored`,
      ]);
    },
  );

  it.each([true, { maskable: false }, "yes"])("warns that mask %j is ignored", (mask) => {
    const check = checkStageContract(withFields({ mask }));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([`stage "acme.stage": mask must be { maskable: true }, so it is ignored`]);
  });

  // Mask copies are named "{stageId}@{n}"; a stage named so would share a copy's names.
  it("refuses an id ending in @ and a number", () => {
    const check = checkStageContract(withFields({ id: "acme.stage@2" }));
    expect(check.error).toMatch(/ends in "@2", which mask copies of stages are named with/);
  });
});

describe("inter-stage variables", () => {
  const clean = { error: null, readsIgnored: null, warnings: [] };

  it("accepts a producer with an expression, without a warning", () => {
    const fields = { produces: [{ name: "refT", glslType: "float", producer: "1.0" }] };
    expect(checkStageContract(withFields(fields))).toEqual(clean);
  });

  it("accepts a producer that assigns the variable from its own glsl", () => {
    const fields = { produces: [{ name: "refT_2", glslType: "vec3" }] };
    expect(checkStageContract(withFields(fields))).toEqual(clean);
  });

  it("accepts a consumer, without a warning", () => {
    expect(checkStageContract(withFields({ consumes: ["refT"] }))).toEqual(clean);
  });

  it.each([
    ["produces that isn't an array", { produces: { name: "a", glslType: "float" } }, /produces must be an array/],
    ["an entry that isn't an object", { produces: ["a"] }, /each produces entry must be an object/],
    ["a name with a symbol", { produces: [{ name: "a-b", glslType: "float" }] }, /produces name must be/],
    ["a name starting with a digit", { produces: [{ name: "1a", glslType: "float" }] }, /produces name must be/],
    ["a name with a double underscore", { produces: [{ name: "a__b", glslType: "float" }] }, /produces name must be .*without "__"/],
    ["an unknown type", { produces: [{ name: "a", glslType: "mat3" }] }, /produces "a" glslType must be/],
    ["a producer that isn't text", { produces: [{ name: "a", glslType: "float", producer: 1 }] }, /produces "a" producer must be a non-empty GLSL expression/],
    ["an empty producer", { produces: [{ name: "a", glslType: "float", producer: "" }] }, /produces "a" producer must be a non-empty GLSL expression/],
    ["a blank producer", { produces: [{ name: "a", glslType: "float", producer: " \t " }] }, /produces "a" producer must be a non-empty GLSL expression/],
    ["a name produced twice", { produces: [{ name: "a", glslType: "float" }, { name: "a", glslType: "vec2" }] }, /produces "a" twice/],
    ["consumes that isn't an array", { consumes: "a" }, /consumes must be an array/],
    ["a consumed name with a symbol", { consumes: ["a.b"] }, /consumes must hold variable names/],
    ["a consumed name with a double underscore", { consumes: ["a__b"] }, /consumes must hold variable names .*without "__"/],
  ])("refuses %s", (_what, fields, message) => {
    expect(checkStageContract(withFields(fields)).error).toMatch(message);
  });
});

// A stage that reads isv_x without listing x works while some other stage
// produces it and takes down every develop frame once that stage goes, because
// the orphan filter only sees `consumes`. So every read has to be listed.
describe("inter-stage variable references", () => {
  const clean = { error: null, readsIgnored: null, warnings: [] };
  const unlisted = (where: string) =>
    new RegExp(`^stage "acme\\.stage": ${where} reads isv_x but neither produces nor consumes "x"$`);

  it.each([
    ["glsl", { glsl: "c = vec3(isv_x);" }, unlisted("glsl")],
    ["helpers", { helpers: "float readX() { return isv_x; }" }, unlisted("helpers")],
    [
      "a producer expression",
      { produces: [{ name: "a", glslType: "float", producer: "isv_x * 2.0" }] },
      unlisted('produces "a" producer'),
    ],
    [
      "glsl of a stage that lists other names",
      { glsl: "c = vec3(isv_x);", consumes: ["y"], produces: [{ name: "a", glslType: "float" }] },
      unlisted("glsl"),
    ],
    ["a name that is only a prefix of a listed one", { glsl: "c = vec3(isv_x);", consumes: ["xy"] }, unlisted("glsl")],
  ])("refuses an unlisted read in %s", (_where, fields, message) => {
    expect(checkStageContract(withFields(fields)).error).toMatch(message);
  });

  it.each([
    ["consumes, in glsl", { glsl: "c = vec3(isv_x);", consumes: ["x"] }],
    ["consumes, in helpers", { helpers: "float readX() { return isv_x; }", consumes: ["x"] }],
    ["produces, in glsl", { glsl: "isv_x = lin.g;", produces: [{ name: "x", glslType: "float" }] }],
    ["produces, in its own producer", { produces: [{ name: "x", glslType: "float", producer: "isv_x + 1.0" }] }],
    [
      "consumes, in a producer of another name",
      { consumes: ["x"], produces: [{ name: "a", glslType: "float", producer: "isv_x" }] },
    ],
  ])("accepts a read that is listed in %s", (_where, fields) => {
    expect(checkStageContract(withFields(fields))).toEqual(clean);
  });

  it.each([
    ["a line comment", "lin *= 2.0; // reads isv_x\nlin += 1.0;"],
    ["a block comment", "/* isv_x */ lin *= 2.0;"],
    ["a block comment over several lines", "lin *= 2.0;\n/* the old way:\n   c = vec3(isv_x);\n*/\nlin += 1.0;"],
    ["a line comment holding a block opener", "// reads isv_x /*\nlin *= 2.0;"],
    ["a block comment holding a line comment", "/* // */ lin *= 2.0; /* isv_x */"],
    ["a line comment ended by CRLF", "lin *= 2.0; // isv_x\r\nlin += 1.0;"],
  ])("ignores a mention in %s", (_what, text) => {
    expect(checkStageContract(withFields({ glsl: text }))).toEqual(clean);
    expect(checkStageContract(withFields({ helpers: text }))).toEqual(clean);
  });

  it.each(["1.0 // isv_x", "1.0 /* isv_x */"])("ignores a mention in the producer %j", (producer) => {
    const produces = [{ name: "a", glslType: "float", producer }];
    expect(checkStageContract(withFields({ produces }))).toEqual(clean);
  });

  it("still reads code after a line comment that holds a block opener", () => {
    const glsl = "// note /*\nc = vec3(isv_x);";
    expect(checkStageContract(withFields({ glsl })).error).toMatch(unlisted("glsl"));
  });

  it("does not take a longer identifier ending in isv_x for a read", () => {
    expect(checkStageContract(withFields({ glsl: "float myisv_x = 1.0; lin *= myisv_x;" }))).toEqual(clean);
  });

  // Pass programs are separate draws that never see the globals, so a pass
  // can't read one whether or not its stage lists the name.
  it.each([
    ["glsl", { glsl: "lin *= isv_x;" }],
    ["helpers", { glsl: "", helpers: "float readX() { return isv_x; }" }],
  ])("refuses a pass that reads a variable in its %s", (_where, pass) => {
    const stage = { consumes: ["x"], passes: [{ glsl: "" }, pass] };
    expect(checkStageContract(withFields(stage)).error).toBe(
      'stage "acme.stage": passes[1] reads isv_x; inter-stage variables are not visible to passes',
    );
  });

  it("accepts a pass whose only mention is in a comment", () => {
    const pass = { glsl: "c *= 2.0; // not isv_x", helpers: "/* isv_x */ float f() { return 1.0; }" };
    expect(checkStageContract(withFields({ passes: [pass] }))).toEqual(clean);
  });
});

describe("pass draw counts", () => {
  const counted = (iterations: unknown, uniforms: unknown = [{ key: "draws", glslType: "int", default: 0 }]) =>
    withFields({ uniforms, passes: [{ glsl: "", iterations }] });

  it("accepts a key naming an int or a float uniform of the stage", () => {
    expect(checkStageContract(counted({ key: "draws", max: 8 })).error).toBeNull();
    const float = [{ key: "draws", glslType: "float", default: 0 }];
    expect(checkStageContract(counted({ key: "draws", max: 1024 }, float)).error).toBeNull();
  });

  it("accepts a key naming one of the pass's own uniforms", () => {
    const stage = withFields({
      passes: [{ glsl: "", uniforms: [{ key: "n", glslType: "int", default: 1 }], iterations: { key: "n", max: 4 } }],
    });
    expect(checkStageContract(stage).error).toBeNull();
  });

  it("still accepts a fixed count", () => {
    expect(checkStageContract(counted(3)).error).toBeNull();
  });

  it.each([1, 3, 2.5, 1024])("accepts the fixed count %s without a warning", (iterations) => {
    expect(checkStageContract(counted(iterations))).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  // A fixed count the renderer clamps (to 1…1024, a non-finite one to 1) stays
  // registrable: an extension written before the bound would otherwise stop loading.
  it.each([
    [0, "0"],
    [-4, "-4"],
    [0.5, "0.5"],
    [1025, "1025"],
    [1e9, "1000000000"],
    [Infinity, "Infinity"],
    [-Infinity, "-Infinity"],
    [NaN, "NaN"],
  ])("warns that the fixed count %s is clamped, and still accepts the stage", (iterations, shown) => {
    const check = checkStageContract(counted(iterations));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([
      `stage "acme.stage": passes[0].iterations ${shown} is out of range; it is clamped to 1…1024`,
    ]);
  });

  it("names the pass whose fixed count is out of range", () => {
    const stage = withFields({ passes: [{ glsl: "", iterations: 2 }, { glsl: "" }, { glsl: "", iterations: 5000 }] });
    expect(checkStageContract(stage).warnings).toEqual([
      'stage "acme.stage": passes[2].iterations 5000 is out of range; it is clamped to 1…1024',
    ]);
  });

  it.each([
    ["a string", "draws", /passes\[0\]\.iterations must be a number or \{ key, max \}/],
    ["a max of 0", { key: "draws", max: 0 }, /passes\[0\]\.iterations\.max must be an integer from 1 to 1024/],
    ["a max above 1024", { key: "draws", max: 2000 }, /passes\[0\]\.iterations\.max must be an integer from 1 to 1024/],
    ["a fractional max", { key: "draws", max: 2.5 }, /passes\[0\]\.iterations\.max must be an integer from 1 to 1024/],
    ["an undeclared key", { key: "other", max: 4 }, /passes\[0\]\.iterations\.key must name a uniform the stage declares/],
  ])("refuses %s", (_what, iterations, message) => {
    expect(checkStageContract(counted(iterations)).error).toMatch(message);
  });

  it("refuses a key naming a vector uniform", () => {
    const vec = [{ key: "draws", glslType: "vec2", default: [0, 0] }];
    expect(checkStageContract(counted({ key: "draws", max: 4 }, vec)).error).toMatch(
      /passes\[0\]\.iterations\.key "draws" must name an int or float uniform/,
    );
  });
});

// A pass carries three channels, or four when it asks: anything else would
// compile a program whose `c` the author didn't write for.
describe("a pass's channels", () => {
  it.each([3, 4, undefined])("accepts %s", (channels) => {
    const check = checkStageContract(withFields({ passes: [{ glsl: "", channels }] }));
    expect(check.error).toBeNull();
  });

  it.each([2, 5, 3.5, "4", null])("refuses %o", (channels) => {
    const stage = withFields({ passes: [{ glsl: "" }, { glsl: "", channels }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[1\]\.channels must be 3 or 4/);
  });
});

// A region is GLSL the vertex program runs; anything else would build a
// program that can't compile, or one that draws nothing.
describe("a pass's region", () => {
  it("accepts GLSL text", () => {
    expect(checkStageContract(withFields({ passes: [{ glsl: "", region: "return ivec4(0);" }] })).error).toBeNull();
  });

  it.each(["", "  ", 4, null, ["return ivec4(0);"]])("refuses %o", (region) => {
    const stage = withFields({ passes: [{ glsl: "" }, { glsl: "", region }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[1\]\.region must be GLSL text/);
  });
});

// keep is a flag; anything else is a mistake the author should hear about.
describe("a pass's keep", () => {
  it.each([true, false, undefined])("accepts %s", (keep) => {
    expect(checkStageContract(withFields({ passes: [{ glsl: "", keep }] })).error).toBeNull();
  });

  it.each([1, "true", null])("refuses %o", (keep) => {
    const stage = withFields({ passes: [{ glsl: "" }, { glsl: "", keep }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[1\]\.keep must be true or false/);
  });
});

// A pass's reach sizes the native window the zoomed view cuts; a wrong one
// would cut too little and show the crop's edge.
describe("a pass's reach", () => {
  it.each([0, 4, 4096, undefined])("accepts %s", (reach) => {
    expect(checkStageContract(withFields({ passes: [{ glsl: "", reach }] })).error).toBeNull();
  });

  it.each([-1, 1.5, 4097, Infinity, "8", null])("refuses %o", (reach) => {
    const stage = withFields({ passes: [{ glsl: "" }, { glsl: "", reach }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[1\]\.reach must be a whole number from 0 to 4096/);
  });

  const total = { key: "total", glslType: "float", default: 0 };

  it("accepts a key naming a number uniform of the stage's or the pass's", () => {
    expect(checkStageContract(withFields({ uniforms: [total], passes: [{ glsl: "", reach: { key: "total" } }] })).error).toBeNull();
    expect(
      checkStageContract(withFields({ passes: [{ glsl: "", uniforms: [{ ...total, glslType: "int" }], reach: { key: "total" } }] })).error,
    ).toBeNull();
  });

  it.each(["pixels", "longEdge", undefined])("accepts a keyed reach in %s", (unit) => {
    expect(checkStageContract(withFields({ uniforms: [total], passes: [{ glsl: "", reach: { key: "total", unit } }] })).error).toBeNull();
  });

  it.each(["inches", 1, null])("refuses a keyed reach in %o", (unit) => {
    const stage = withFields({ uniforms: [total], passes: [{ glsl: "", reach: { key: "total", unit } }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[0\]\.reach\.unit must be "pixels" or "longEdge"/);
  });

  it("refuses a key the stage doesn't declare", () => {
    const stage = withFields({ uniforms: [total], passes: [{ glsl: "", reach: { key: "other" } }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[0\]\.reach\.key must name a uniform the stage declares/);
  });

  it("refuses a key naming a uniform that isn't a number", () => {
    const stage = withFields({ uniforms: [{ ...total, glslType: "vec2", default: [0, 0] }], passes: [{ glsl: "", reach: { key: "total" } }] });
    expect(checkStageContract(stage).error).toMatch(/passes\[0\]\.reach\.key "total" must name an int or float uniform/);
  });
});

describe("windowSafe", () => {
  it("takes true or false", () => {
    expect(checkStageContract(withFields({ phase: "decode", windowSafe: true })).error).toBeNull();
    expect(checkStageContract(withFields({ phase: "decode", windowSafe: false })).error).toBeNull();
  });

  it("refuses anything else", () => {
    expect(checkStageContract(withFields({ phase: "decode", windowSafe: 1 })).error).toMatch(/windowSafe must be true or false/);
  });
});

// A region pass's helpers compile into the vertex program as well, where the
// fragment-only built-ins don't exist; the stage registers, the build fails.
describe("fragment-only built-ins in a region pass", () => {
  const withPass = (pass: Record<string, unknown>) =>
    checkStageContract(withFields({ passes: [{ glsl: "" }, { glsl: "", ...pass }] }));

  it("warns for a built-in in the region, naming the stage, the pass and the identifier", () => {
    const check = withPass({ region: "return ivec4(ivec2(gl_FragCoord.xy), 1, 1);" });
    expect(check.error).toBeNull();
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toMatch(/^stage "acme\.stage": passes\[1\] uses gl_FragCoord /);
    expect(check.warnings[0]).toContain("vertex program");
  });

  it.each(["gl_FragCoord", "discard", "dFdx", "dFdy", "fwidth"])("warns for %s in the helpers", (name) => {
    const check = withPass({ region: "return ivec4(0);", helpers: `float h(float x) { return ${name}(x); }` });
    expect(check.warnings).toContainEqual(expect.stringContaining(`passes[1] uses ${name} `));
  });

  it("makes one warning per pass and lists each identifier once", () => {
    const check = withPass({
      region: "return ivec4(int(fwidth(1.0)));",
      helpers: "void h() { discard; } float g() { return dFdx(1.0) + dFdx(2.0); }",
    });
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toContain("discard, dFdx, fwidth");
  });

  it("stays quiet for gl_FragCoord in the fragment body", () => {
    const check = withPass({ region: "return ivec4(0);", glsl: "c *= gl_FragCoord.x; if (c.r < 0.) discard;" });
    expect(check.warnings).toEqual([]);
  });

  it("stays quiet for a pass without a region", () => {
    const check = withPass({ helpers: "float h() { return dFdx(1.0); }" });
    expect(check.warnings).toEqual([]);
  });

  it("stays quiet for identifiers in comments or inside longer names", () => {
    const check = withPass({
      region: "// gl_FragCoord is not here\nreturn ivec4(0); /* discard */",
      helpers: "float my_discard() { return 1.0; } float dFdxy = 1.0;",
    });
    expect(check.warnings).toEqual([]);
  });
});

// A constant array is copied into every pixel's scratch memory on Direct3D 11.
describe("constant arrays", () => {
  const stageWith = (fields: Record<string, unknown>) => checkStageContract(withFields(fields));

  it.each([
    "const float k[5] = float[5](1., 2., 3., 4., 5.);",
    "const vec3 w[3] = vec3[](vec3(1.), vec3(2.), vec3(3.));",
    "const float[5] k = float[5](1., 2., 3., 4., 5.);",
    "const highp float k[2] = float[](1., 2.);",
  ])("warns for %s in a pass's glsl", (decl) => {
    const check = stageWith({ passes: [{ glsl: decl }] });
    expect(check.error).toBeNull();
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toMatch(/^stage "acme\.stage": passes\[0\]\.glsl declares a constant array/);
    expect(check.warnings[0]).toContain("scratch memory");
  });

  it("warns in the stage's glsl, the stage's helpers, a pass's helpers and a pass's region", () => {
    const decl = "const float k[2] = float[](1., 2.);";
    expect(stageWith({ glsl: decl }).warnings).toContainEqual(expect.stringContaining("glsl declares a constant array"));
    expect(stageWith({ helpers: decl }).warnings).toContainEqual(expect.stringContaining("helpers declares"));
    expect(stageWith({ passes: [{ glsl: "", helpers: decl }] }).warnings).toContainEqual(
      expect.stringContaining("passes[0].helpers declares"),
    );
    expect(stageWith({ passes: [{ glsl: "", region: `${decl} return ivec4(0);` }] }).warnings).toContainEqual(
      expect.stringContaining("passes[0].region declares"),
    );
  });

  it("makes one warning for each text that has one", () => {
    const decl = "const float k[2] = float[](1., 2.); const float m[2] = float[](3., 4.);";
    expect(stageWith({ passes: [{ glsl: decl }] }).warnings).toHaveLength(1);
  });

  it.each([
    "uniform float uK[5];",
    "float k[5] = float[5](1., 2., 3., 4., 5.);",
    "const float x = 1.0;",
    "const float x = k[2];",
    "float y = sum(float[](1., 2.));",
    "float constant[2] = float[](1., 2.); float my_const = 1.0;",
    "// const float k[2] = float[](1., 2.);\n/* const float m[2] */",
  ])("stays quiet for %s", (text) => {
    const check = stageWith({ glsl: text, passes: [{ glsl: text }] });
    expect(check.warnings).toEqual([]);
  });

  it("still validates a stage that has only these warnings", () => {
    const check = stageWith({
      passes: [{ glsl: "const float k[2] = float[](1., 2.);", region: "return ivec4(gl_FragCoord);" }],
    });
    expect(check.error).toBeNull();
    expect(check.warnings.length).toBeGreaterThan(0);
  });
});

// The ordering reads `after` as a list of stage ids and ignores anything else, so
// a value it can't use is a warning: the author would otherwise get no effect and
// no word about it.
describe("after", () => {
  it.each([[[]], [["acme.base"]], [["acme.base", "acme.other"]]])(
    "accepts the list %o without a warning",
    (after) => {
      const check = checkStageContract(withFields({ after }));
      expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
    },
  );

  it.each(["acme.base", 3, null, true, { 0: "acme.base" }])(
    "warns that %o isn't an array of stage ids, and still accepts the stage",
    (after) => {
      const check = checkStageContract(withFields({ after }));
      expect(check.error).toBeNull();
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toMatch(
        /^stage "acme\.stage": after must be an array of stage ids, so it is ignored$/,
      );
    },
  );

  it.each([[[1, "acme.base"]], [[null]], [[["acme.base"]]]])(
    "warns that the list %o holds more than stage ids, and still accepts the stage",
    (after) => {
      const check = checkStageContract(withFields({ after }));
      expect(check.error).toBeNull();
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toMatch(
        /^stage "acme\.stage": after must hold stage ids \(strings\) only, so the other entries are ignored$/,
      );
    },
  );
});

// The injection places a stage in a phase its table lacks (after every listed
// one), so an unlisted phase is a warning, not a refusal.
describe("phase", () => {
  it.each(PROCESSING_PHASE_ORDER)("accepts %s without a warning", (phase) => {
    const check = checkStageContract(withFields({ phase }));
    expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it.each(["post-effects", "toString", "", 3, undefined])(
    "warns that phase %o isn't one of the phases, and still accepts the stage",
    (phase) => {
      const check = checkStageContract(withFields({ phase }));
      expect(check.error).toBeNull();
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toMatch(/^stage "acme\.stage": phase /);
    },
  );
});

// Ids under "core." and the built-in denoiser's id get core treatment in the
// injection: raw uniform names, no param-bag bindings, version 2's helper
// rewrite. An extension that took one would bring that treatment to its own GLSL.
describe("ids that belong to Safelight's own stages", () => {
  const OWN = ["core.vignette", "core.something.new", BUILTIN_DENOISE_ID];
  const ACCEPTED = { error: null, readsIgnored: null, warnings: [] };

  it.each(OWN)("refuses %s from an extension", (id) => {
    const { error } = checkStageContract(withFields({ id }), "acme");
    expect(error).toContain(`stage "${id}"`);
    expect(error).toMatch(/reserved for Safelight's own stages/);
  });

  it.each(OWN)("refuses %s when no extension is named, as an extension's", (id) => {
    expect(checkStageContract(withFields({ id })).error).not.toBeNull();
  });

  it.each(OWN)("accepts %s from the core extension", (id) => {
    expect(checkStageContract(withFields({ id }), CORE_EXTENSION_ID)).toEqual(ACCEPTED);
  });

  // The other built-in extensions (core.masks, core.retouch) register panels, not stages.
  it("refuses them from another extension in the core. namespace", () => {
    const check = checkStageContract(withFields({ id: "core.vignette" }), "core.masks");
    expect(check.error).not.toBeNull();
  });

  it.each(["acme.stage", "core", "corex.stage", "my.core.stage", `${BUILTIN_DENOISE_ID}.extra`])(
    "leaves %s to any extension",
    (id) => {
      expect(checkStageContract(withFields({ id }), "acme")).toEqual(ACCEPTED);
    },
  );

  // Extensions are plain JavaScript; the check must not be the thing that throws.
  it.each([undefined, null, 4])("doesn't throw for the id %o", (id) => {
    expect(() => checkStageContract(withFields({ id }), "acme")).not.toThrow();
  });
});

describe("paint textures", () => {
  it("lets any extension's stage declare one", () => {
    const check = checkStageContract(withFields({ textures: [{ key: "layers", kind: "paint" }] }), "acme");
    expect(check.error).toBeNull();
  });

  it("refuses a second paint texture on one stage", () => {
    const check = checkStageContract(
      withFields({ textures: [{ key: "a", kind: "paint" }, { key: "b", kind: "paint" }] }),
      "acme",
    );
    expect(check.error).toMatch(/^stage "acme\.stage": .*paint texture/);
  });
});

// dormantWhen lets the live view leave a stage out while its values change
// nothing. A rule the renderer can't read refuses the stage; a stage whose
// absence would change the frame anyway registers, its rule ignored.
describe("dormantWhen", () => {
  const amount = { key: "amount", glslType: "float", default: 0 };
  const tint = { key: "tint", glslType: "vec3", default: [0, 0, 0] };
  const clean = { error: null, readsIgnored: null, warnings: [] };

  it("accepts a rule naming the stage's uniforms with values that fit them", () => {
    const check = checkStageContract(withFields({ uniforms: [amount, tint], dormantWhen: { amount: 0, tint: [0, 0, 0] } }));
    expect(check).toEqual(clean);
  });

  it("accepts a rule naming a pass's uniform", () => {
    const passes = [{ glsl: "c = c;", uniforms: [{ key: "radius", glslType: "float", default: 0 }] }];
    expect(checkStageContract(withFields({ passes, dormantWhen: { radius: 0 } }))).toEqual(clean);
  });

  it.each([
    ["not an object", 0],
    ["a list", [0]],
    ["empty", {}],
    ["naming a uniform the stage lacks", { strength: 0 }],
    ["a value that doesn't fit the uniform", { amount: [0, 0] }],
    ["a vector of the wrong size", { tint: [0, 0] }],
  ])("refuses a rule %s", (_, dormantWhen) => {
    const check = checkStageContract(withFields({ uniforms: [amount, tint], dormantWhen }));
    expect(check.error).toMatch(/^stage "acme\.stage": dormantWhen/);
  });

  it("accepts a rule naming an array uniform with all of its numbers", () => {
    const bands = { key: "bands", glslType: "vec2", default: [0, 0, 0, 0], length: 2 };
    expect(checkStageContract(withFields({ uniforms: [bands], dormantWhen: { bands: [0, 0, 0, 0] } }))).toEqual(clean);
  });

  it.each([
    ["too few numbers", [0, 0]],
    ["a scalar", 0],
    ["a number that isn't finite", [0, 0, 0, Number.NaN]],
  ])("refuses a rule for an array uniform with %s", (_, value) => {
    const bands = { key: "bands", glslType: "vec2", default: [0, 0, 0, 0], length: 2 };
    const check = checkStageContract(withFields({ uniforms: [bands], dormantWhen: { bands: value } }));
    expect(check.error).toMatch(/^stage "acme\.stage": dormantWhen "bands"/);
  });

  it.each([
    ["a geometry stage", { phase: "geometry" }, "geometry"],
    ["a noise-reduction stage", { phase: "noise-reduction" }, "noise-reduction"],
    ["a display stage without space", { phase: "effects" }, "space"],
    ["a stage that produces values", { produces: [{ name: "acme_v", glslType: "float", producer: "0.0" }] }, "produces"],
    ["a stage that patches the source", { patch: { active: ["amount"] } }, "patches"],
  ])("ignores the rule of %s, with a warning", (_, fields, why) => {
    const check = checkStageContract(withFields({ uniforms: [amount], dormantWhen: { amount: 0 }, ...fields }));
    expect(check.error).toBeNull();
    expect(check.warnings).toHaveLength(1);
    expect(check.warnings[0]).toMatch(new RegExp(`^stage "acme\.stage": .*${why}.*, so dormantWhen is ignored$`));
  });

  it("keeps the rule of a display stage that declares its space", () => {
    const check = checkStageContract(
      withFields({ phase: "effects", space: { encoding: "perceptual" }, uniforms: [amount], dormantWhen: { amount: 0 } }),
    );
    expect(check).toEqual(clean);
  });

  // An official extension's stage writes the develop program's own names and
  // never has its input clipped, so leaving it out clips nothing either.
  it("keeps the rule of an official extension's display stage without space", () => {
    const stage = withFields({ id: "safelight.basic.presence", phase: "display-adjust", uniforms: [amount], dormantWhen: { amount: 0 } });
    expect(checkStageContract(stage, "safelight.basic").warnings).toEqual([]);
    expect(dormancyIgnored({ ...stage, extensionId: "safelight.basic" })).toBeNull();
  });

  it("still ignores the rule of another extension's display stage without space", () => {
    const stage = withFields({ phase: "display-adjust", uniforms: [amount], dormantWhen: { amount: 0 } });
    expect(dormancyIgnored({ ...stage, extensionId: "acme" })).toMatch(/space/);
  });
});

describe("keepsDetail", () => {
  it("takes true or false", () => {
    expect(checkStageContract(withFields({ phase: "decode", keepsDetail: true })).error).toBeNull();
    expect(checkStageContract(withFields({ phase: "decode", keepsDetail: false })).error).toBeNull();
  });

  it("refuses anything else", () => {
    expect(checkStageContract(withFields({ phase: "decode", keepsDetail: "yes" })).error).toMatch(/keepsDetail must be true or false/);
  });
});

describe("fillsFrame", () => {
  it("takes true or false on a geometry stage", () => {
    expect(checkStageContract(withFields({ phase: "geometry", fillsFrame: true })).error).toBeNull();
    expect(checkStageContract(withFields({ phase: "geometry", fillsFrame: false })).error).toBeNull();
  });

  it("refuses anything else, and a stage of another phase", () => {
    expect(checkStageContract(withFields({ phase: "geometry", fillsFrame: 1 })).error).toMatch(/fillsFrame must be true or false/);
    expect(checkStageContract(withFields({ phase: "decode", fillsFrame: true })).error).toMatch(/only a geometry stage/);
  });
});

describe("redrawsSource", () => {
  const pass = { glsl: "c = c;" };
  const errorOf = (over: object) =>
    checkStageContract(withFields({ phase: "decode", glsl: "", passes: [pass], redrawsSource: true, ...over })).error;

  it("takes a decode stage whose passes do the work", () => {
    expect(errorOf({})).toBeNull();
    expect(errorOf({ uniforms: [{ key: "on", glslType: "float", default: 0 }], dormantWhen: { on: 0 } })).toBeNull();
  });

  it("refuses what has no place ahead of the develop program", () => {
    expect(errorOf({ redrawsSource: 1 })).toMatch(/redrawsSource must be true or false/);
    expect(errorOf({ phase: "scene-linear" })).toMatch(/decode phase/);
    expect(errorOf({ passes: [] })).toMatch(/has none/);
    expect(errorOf({ glsl: "lin *= 2.0;" })).toMatch(/no inline glsl/);
    expect(errorOf({ mask: { maskable: true } })).toMatch(/a mask/);
    expect(errorOf({ space: { encoding: "linear" } })).toMatch(/a space/);
    expect(errorOf({ reads: "current" })).toMatch(/reads "current"/);
    expect(errorOf({ viewOnly: true })).toMatch(/viewOnly/);
    expect(errorOf({ passes: [{ glsl: "c = fetchInput(ivec2(0));" }] })).toMatch(/fetchInput/);
    expect(errorOf({ passes: [{ glsl: "c = c;", keep: true }] })).toMatch(/keep/);
  });
});

describe("edgeResult", () => {
  const blur = { passes: [{ glsl: "c = c;" }], uniforms: [{ key: "reach", glslType: "float", default: 0 }, { key: "on", glslType: "bool", default: false }] };
  const errorOf = (edgeResult: unknown, over = {}) => checkStageContract(withFields({ ...blur, ...over, edgeResult })).error;

  it("takes a colour with its fade, an offset or a factor", () => {
    expect(errorOf({ as: "colour", fade: 0.02 })).toBeNull();
    expect(errorOf({ as: "colour", fade: "reach" })).toBeNull();
    expect(errorOf({ as: "offset" })).toBeNull();
    expect(errorOf({ as: "factor" })).toBeNull();
  });

  it("refuses anything else, and a stage without passes", () => {
    expect(errorOf(0.02)).toMatch(/edgeResult must be an object/);
    expect(errorOf({ fade: 0.02 })).toMatch(/as must be "colour", "offset" or "factor"/);
    expect(errorOf({ as: "colour", fade: -1 })).toMatch(/share of the photo's long edge/);
    expect(errorOf({ as: "colour" })).toMatch(/share of the photo's long edge/);
    expect(errorOf({ as: "colour", fade: "on" })).toMatch(/must name a float uniform/);
    expect(errorOf({ as: "colour", fade: "missing" })).toMatch(/must name a float uniform/);
    expect(errorOf({ as: "offset" }, { passes: undefined })).toMatch(/it has none/);
  });
});

describe("dormantWhen on a geometry stage that fills the frame", () => {
  const off = { phase: "geometry", uniforms: [{ key: "on", glslType: "float", default: 0 }], dormantWhen: { on: 0 } };

  it("keeps the rule: turned off, the stage moves no pixel", () => {
    expect(checkStageContract(withFields({ ...off, fillsFrame: true })).warnings).toEqual([]);
    expect(dormancyIgnored(withFields({ ...off, fillsFrame: true }))).toBeNull();
  });

  it("ignores it on any other geometry stage", () => {
    expect(dormancyIgnored(withFields(off))).toMatch(/geometry/);
  });
});

describe("plainSource", () => {
  const atRest = { uniforms: [{ key: "on", glslType: "float", default: 0 }], dormantWhen: { on: 0 } };

  it("takes true or false on a stage that says when it is at rest", () => {
    expect(checkStageContract(withFields({ phase: "decode", ...atRest, plainSource: true })).error).toBeNull();
    expect(checkStageContract(withFields({ phase: "decode", ...atRest, plainSource: false })).error).toBeNull();
  });

  it("refuses anything else", () => {
    expect(checkStageContract(withFields({ phase: "decode", ...atRest, plainSource: 1 })).error).toMatch(
      /plainSource must be true or false/,
    );
  });

  it("refuses a stage without dormantWhen, which would take the baseline off every photo", () => {
    expect(checkStageContract(withFields({ phase: "decode", plainSource: true })).error).toMatch(
      /plainSource needs dormantWhen/,
    );
  });
});

// A derived uniform is worked out by the stage's deriveUniforms from its other
// values on every frame, so a declaration nothing would fill, or one that is
// also stored, refuses the stage.
describe("derived uniforms", () => {
  const amount = { key: "amount", glslType: "float", default: 0 };
  const draws = { key: "draws", glslType: "float", default: 0, derived: true };
  const deriveUniforms = (values: Readonly<Record<string, unknown>>) => ({ draws: values.amount === 0 ? 0 : 4 });
  const clean = { error: null, readsIgnored: null, warnings: [] };

  it("accepts a derived uniform inline or in a pass, filled by deriveUniforms", () => {
    expect(checkStageContract(withFields({ uniforms: [amount, draws], deriveUniforms }))).toEqual(clean);
    const passes = [{ glsl: "c = c;", iterations: { key: "draws", max: 8 }, uniforms: [draws] }];
    expect(checkStageContract(withFields({ uniforms: [amount], passes, deriveUniforms }))).toEqual(clean);
  });

  it("accepts a draw count and a dormantWhen rule that name a derived uniform", () => {
    const passes = [{ glsl: "c = c;", iterations: { key: "draws", max: 8 } }];
    const stage = withFields({ uniforms: [amount, draws], passes, deriveUniforms, dormantWhen: { draws: 0 } });
    expect(checkStageContract(stage)).toEqual(clean);
  });

  it("refuses a derived uniform without deriveUniforms", () => {
    expect(checkStageContract(withFields({ uniforms: [amount, draws] })).error).toMatch(
      /^stage "acme\.stage": uniform "draws" is derived, which needs deriveUniforms/,
    );
  });

  it.each([
    ["deriveUniforms that isn't a function", { uniforms: [amount, draws], deriveUniforms: { draws: 1 } }, /deriveUniforms must be a function/],
    ["derived that isn't true or false", { uniforms: [amount, { ...draws, derived: "yes" }], deriveUniforms }, /uniform "draws": derived must be true or false/],
    ["a derived sampler", { uniforms: [amount, { key: "draws", glslType: "sampler2D", default: 0, derived: true }], deriveUniforms }, /uniform "draws" can't be derived/],
    ["a derived uniform that is also computed", { uniforms: [amount, { ...draws, computed: true }], deriveUniforms }, /uniform "draws" can't be both derived and computed/],
  ])("refuses %s", (_, fields, message) => {
    expect(checkStageContract(withFields(fields)).error).toMatch(message);
  });

  it("ignores deriveUniforms with no derived uniform to fill, with a warning", () => {
    const check = checkStageContract(withFields({ uniforms: [amount], deriveUniforms }));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([
      'stage "acme.stage": deriveUniforms has no derived uniform to fill, so it is ignored',
    ]);
  });
});

// computeUniforms works a stage's computed uniforms out for a stored photo a
// render draws (an export), so it needs computed uniforms to fill.
describe("computeUniforms", () => {
  const k1 = { key: "k1", glslType: "float", default: 0, computed: true };
  const amount = { key: "amount", glslType: "float", default: 0 };
  const computeUniforms = () => ({ k1: 0.1 });

  it("accepts a stage with computed uniforms, inline or in a pass", () => {
    const clean = { error: null, readsIgnored: null, warnings: [] };
    expect(checkStageContract(withFields({ uniforms: [k1, amount], computeUniforms }))).toEqual(clean);
    const passes = [{ glsl: "c = c;", uniforms: [k1] }];
    expect(checkStageContract(withFields({ uniforms: [amount], passes, computeUniforms }))).toEqual(clean);
  });

  it("refuses a computeUniforms that isn't a function", () => {
    expect(checkStageContract(withFields({ uniforms: [k1], computeUniforms: { k1: 0.1 } })).error).toMatch(
      /computeUniforms must be a function/,
    );
  });

  it("ignores computeUniforms with no computed uniform to fill, with a warning", () => {
    const check = checkStageContract(withFields({ uniforms: [amount], computeUniforms }));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([
      'stage "acme.stage": computeUniforms has no computed uniform to fill, so it is ignored',
    ]);
  });
});

describe("a uniform's display mapping", () => {
  const amount = (display: unknown) => ({ key: "amount", glslType: "float", default: 0, display });

  it("accepts a sound mapping without a word", () => {
    const check = checkStageContract(withFields({ uniforms: [amount({ scale: 100, offset: 100, unit: "%", decimals: 0 })] }));
    expect(check).toEqual({ error: null, readsIgnored: null, warnings: [] });
  });

  it("accepts option names, and warns about a list that names nothing", () => {
    const named = checkStageContract(withFields({ uniforms: [amount({ options: ["Off", "Colour", "B&W"] })] }));
    expect(named).toEqual({ error: null, readsIgnored: null, warnings: [] });
    const valued = checkStageContract(withFields({ uniforms: [amount({ options: [{ value: -1, label: "None" }] })] }));
    expect(valued).toEqual({ error: null, readsIgnored: null, warnings: [] });
    expect(checkStageContract(withFields({ uniforms: [amount({ options: ["Off", 2] })] })).warnings).toEqual([
      'stage "acme.stage": uniform "amount": display options can\'t be used, so they are ignored',
    ]);
  });

  it("keeps the stage and warns about the fields it ignores", () => {
    const check = checkStageContract(withFields({ uniforms: [amount({ scale: 0, offset: 100, decimals: 1.5 })] }));
    expect(check.error).toBeNull();
    expect(check.warnings).toEqual([
      'stage "acme.stage": uniform "amount": display scale, decimals can\'t be used, so they are ignored',
    ]);
    const pass = [{ glsl: "c = c;", uniforms: [amount("percent")] }];
    expect(checkStageContract(withFields({ passes: pass })).warnings).toEqual([
      'stage "acme.stage": uniform "amount": display must be an object, so it is ignored',
    ]);
  });
});
