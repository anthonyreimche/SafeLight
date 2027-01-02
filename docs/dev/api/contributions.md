# Contribution Types

← [API Reference](README.md)

Signatures for every `register*` call except the UI-mount ones (modules, panels, header accessories, slots, layouts), which are in [UI Shell](ui-shell.md). The exact types are in [`src/extensions/api/contributions.ts`](../../../src/extensions/api/contributions.ts). Every contribution is tagged with your extension's id and removed when it is disabled or uninstalled. Re-registering the same `id` replaces a contribution. An `id` belongs to the extension that registered it first: if another extension registers the same `id`, the call is ignored and a warning names both extensions. Pick ids with your extension's prefix, as the examples do.

For where GPU code runs and what values it sees, read [How a photo is rendered](../rendering.md) first.

**Jump to:** [Theme](#themecontribution) · [SliderIcon](#slidericoncontribution) · [Pipeline](#pipelinecontribution--display-transform) · [ProcessingStage](#processingstagecontribution--gpu-stage) · [KeyAction](#keyactioncontribution) · [Settings](#settingscontribution) · [ExportProcessor](#exportprocessorcontribution) · [FilenameTemplate](#filenametemplatecontribution) · [CatalogHooks](#cataloghookscontribution) · [PresetImporter](#presetimportercontribution) · [GridFilter](#gridfiltercontribution) · [LibrarySort](#librarysortcontribution) · [LibraryGrouping](#librarygroupingcontribution) · [GridMenuItem](#gridmenuitemcontribution) · [Cursor](#cursorcontribution) · [Stylesheet](#stylesheetcontribution)

## `ThemeContribution`

```typescript
interface ThemeContribution {
  id: string; name: string;
  colorScheme?: "light" | "dark";
  vars: Record<string, string>; // CSS custom properties applied to :root
  window?: { material: "acrylic" | "mica" }; // 3.2.1: a glass window
}
```

The variables you can set are listed in [UI Components → Theming tokens](components.md#theming-tokens).

**Glass themes (3.2.1).** With `window.material`, the system draws the window's backdrop and your translucent `--color-surface-*` values show it: acrylic or mica on Windows 11 22H2 and later, vibrancy on macOS. Elsewhere, on the software graphics backend, and while Reduce transparency is on, the window stays opaque, and so do your surfaces: Safelight writes each `--color-surface-*` at full opacity until the window confirms it draws the material. Your other colours keep their alpha. The Develop canvas surround is always opaque. The choice is remembered, so the next launch opens with it.

## `SliderIconContribution`

```typescript
interface SliderIconContribution { id: string; svg: string; } // inline SVG, drawn 12×12
```

`id` is the slider's `icon` id, such as `core.exposure`.

## `PipelineContribution` — display transform

A display transform turns scene-linear light into display values (step 6 in [the render order](../rendering.md#the-steps-in-order)). Users pick one per photo in Develop's bottom bar. **Preferences ▸ Rendering ▸ Default display transform** covers photos without a pick.

```typescript
interface PipelineContribution {
  id: string; name: string; description?: string;
  glsl?: string;              // defines vec3 pipelineToDisplay(vec3 lin)
  skipBaseCurve?: boolean;    // drop the RAW tone baseline
  skipToneShoulder?: boolean; // drop the core highlight shoulder
  params?: UniformDeclaration[]; // per-photo settings (3.1.0)
  helpers?: string;           // GLSL functions for glsl (3.1.0)
  derive?: {                  // uniforms computed from params (3.1.0)
    uniforms: UniformDeclaration[];
    fn(values: Record<string, unknown>): Record<string, UniformValue>;
  };
  prepass?: {                 // GPU passes over the transform's input (3.2.6)
    passes: StagePass[];
    dormantWhen?: Record<string, UniformValue>;
  };
}
```

- **Input and output.** `lin` is scene-linear, Rec.709 primaries, and can be above 1 or below 0. Guard channels before `log`, `pow` or `sqrt`. Return sRGB-encoded values. Don't convert to the output colour space: the core does that once at the end.
- **The two flags.** `skipBaseCurve` drops the default RAW tone baseline, so your transform is the whole look. `skipToneShoulder` drops the core's highlight roll-off, so you get the full headroom and must bound your own output. Set both for scene-linear input with no curve or roll-off applied. A RAW still arrives at its camera's exposure (its camera match, else its maker's offset), since that isn't part of the look. `skipToneShoulder` only affects [process version](#process-versions) 2 photos.
- **Helpers.** `luma()`, `srgbToLinear()`, `linearToSrgb()` and `linearToSrgbU()` are always there. The `sl*` space helpers exist on version 2 photos only, so a transform that must also work on version 1 copies the maths under its own names (not starting with `sl` or `SL_`).
- **Encoding out-of-range values.** `linearToSrgb()` is a display encode that clips: it clamps its input to 0..1 first, so highlights above 1.0 and anything below 0 are lost. Use it only for a final, display-bound value. To keep HDR highlights, use `linearToSrgbU()`, which clamps at 0 but lets values above 1.0 through (the curve continues past 1.0). To keep negative values too, which wide-gamut and noise-reduced pixels can have, use `slEncodePerceptual()` (version 2 photos only), which encodes the magnitude and keeps the sign. There is no signed variant that also works on version 1; copy the maths under your own name if you need one there.
- **`params`** are float, int or bool settings stored per photo under `"{id}.{key}"`. Without `derive`, each is a uniform named by its key. Changing one never recompiles. Presets and copy/paste carry all of them. `api.pipelines.paramKeys(id)` lists them. Don't give a stage and a transform the same id: they share the bag.
- **`derive`** computes uniforms from the params in JavaScript, for coefficients or matrices that are costly or precision-sensitive to compute in GLSL. It runs on the main thread, memoized. A throw or a bad result binds the uniforms' defaults.
- **`prepass`** gives a transform a pixel's neighbourhood, for a local-contrast or detail term. Its passes run like a [stage's passes](#passes), only while the photo renders with this transform. The first draw reads `lin` as the transform receives it: linear Rec.709 after every edit and stage ahead of it, but before the core shoulder's path to white when the transform doesn't set `skipToneShoulder`. The last draw's rgb reaches `glsl` and `helpers` as the global `vec3 slTransformPass`, sampled at the pixel `pipelineToDisplay` is drawing. A pass uniform binds the bag's `"{id}.{key}"`, so a pass that declares a param's key reads that param. A pass uniform whose key is a `derive.uniforms` key, with the same `glslType`, binds the derived value instead (since 3.2.8), and the passes draw again whenever it changes. A key that is both a param and a derived uniform can't be named by a pass uniform, and a type that differs from the derived uniform's refuses the registration. `dormantWhen` follows the same rule: naming a derived key tests the derived value. `dormantWhen` names the pass uniform values at which the passes change nothing: then no pass runs, and the live view leaves them out of a version 2 photo's program. Without `dormantWhen` the passes run on every frame. Read `slTransformPass` only where `bool slTransformPassValid` is true (since 3.2.8). It's true on a frame where the passes drew their own result, or kept it from an earlier frame of the same image, from the image as the transform receives it on float render targets. It's false while `dormantWhen` holds, and wherever `slTransformPass` holds anything else: without float render targets (the passes then run at 8 bits on the unedited source), when the GPU refuses a target they draw into, when they get no texture unit or result layer, and when a pass throws. Then draw the transform's own path from `lin`. A pass that fails to build, or that the GPU crash guard blames for a driver reset, takes the photo to the built-in transform until the transform is registered changed, as a transform whose own `glsl` fails does; the error is in the console. Don't name a param or derived uniform `stageResult` or `stageResultLayer` in a transform with a pre-pass. It needs Safelight 3.2.6: older builds don't declare `slTransformPass`, so the transform fails to compile there and renders with the built-in one.
- Omit `glsl` to reuse the built-in transform with different flags. A transform that fails to compile renders with the built-in one and logs the error. Invalid fields refuse the registration, with the reason in the console. `params`, `helpers` and `derive` need Safelight 3.1.0.

## `ProcessingStageContribution` — GPU stage

A stage is GLSL that Safelight compiles into the develop program at a chosen phase. See [How a photo is rendered](../rendering.md) for the phases and an example.

```typescript
type ProcessingPhase =
  | "geometry"        // srcUv, before the image is sampled
  | "decode"          // lin, after the RAW baseline, before noise reduction
  | "noise-reduction" // lin, replaces the built-in denoiser
  | "scene-linear"    // lin, after the core tone edits and masks
  | "tone-map"        // lin, right after scene-linear
  | "display-adjust"  // c, after the display tools
  | "effects"         // c, core Vignette (50) and Grain (60) live here
  | "output-encode";  // c, last, before the output conversion

interface ProcessingStageContribution {
  id: string; name: string;
  phase: ProcessingPhase;
  priority?: number;          // order inside the phase, lower first (100)
  glsl: string;               // reads and writes srcUv, lin or c
  helpers?: string;           // GLSL functions, namespaced for you
  uniforms: UniformDeclaration[];
  passes?: StagePass[];       // pre-passes; result is vec3 stageResult
  textures?: TextureRequirement[];
  space?: StageSpace;         // ask for other values (see below)
  reads?: "source" | "current"; // what the first pass reads (see below)
  after?: string[];           // stage ids to run after, same phase
  mask?: { maskable: true };  // run again inside masks
  presetScope?: "global" | "per-image"; // in presets or not ("global")
  dataKeys?: (string | DataKeyDeclaration)[]; // 3.2.8: bag keys that aren't uniforms but go with presets
  produces?: InterStageVariable[]; // values for later stages
  consumes?: string[];        // values from earlier stages
  dormantWhen?: Record<string, number | number[] | boolean>; // 3.2.1, see below
  viewOnly?: boolean;         // 3.2.4: a view aid, see below
  transform?: string;         // 3.2.7: runs only with this display transform, see below
  keepsDetail?: boolean;      // 3.2.4: keeps Dynamic's detail on, see below
  fillsFrame?: boolean;       // 3.3.1: a geometry stage that draws past the photo's edge, see below
  redrawsSource?: boolean;    // 3.4.1: the passes redraw the photo's source ahead of everything, see below
  edgeResult?: EdgeResult;    // 3.3.1: how the passes' result carries on past the photo's edge, see below
  windowSafe?: boolean;       // 3.2.9: runs on a native window when zoomed in, see below
  plainSource?: boolean;      // 3.2.6: the decode without the camera look, see below
  deriveUniforms?(values: Record<string, UniformValue>): Record<string, UniformValue>; // 3.2.9, see below
}

interface UniformDeclaration {
  key: string;                // GLSL name; bag key "{stageId}.{key}"
  glslType: GlslType;         // float, int, bool, vec2..4, mat3, mat4, ...
  length?: number;            // an array of 1 to 64 (not mats or samplers)
  default: number | number[] | boolean;
  range?: { min: number; max: number; step?: number };
  label?: string;
  computed?: boolean;         // 3.2.7: worked out for each photo, never an edit, see below
  derived?: boolean;          // 3.2.9: worked out every frame from the stage's other values, never stored
  display?: ParamDisplay;     // 3.2.10: how your slider shows the value, see below
}

interface ParamDisplay {      // shown = stored × scale + offset
  scale?: number;             // default 1, never 0
  offset?: number;            // default 0
  unit?: string;              // "%" and "°" join the number, any other unit follows a space
  decimals?: number;          // the most shown; default: the range's step as shown, else 2
  options?: string[] | { value: number; label: string }[]; // names the choices a stored value picks, see below
}

interface DataKeyDeclaration { // 3.2.10: a dataKey described as a uniform is, never bound
  key: string;
  glslType: "float" | "int" | "bool";
  default: number | boolean;
  range?: { min: number; max: number; step?: number };
  label?: string;
  display?: ParamDisplay;
}
```

Notes:

- **Uniform values** live in the photo's param bag under `"{stageId}.{key}"`. Write the bag from your panel; the renderer binds the value every frame. With no bag value, `default` is used.
- **Be a no-op at your defaults.** Every registered stage runs on every photo, unless it declares `dormantWhen`.
- **Negative channels.** `lin` can hold negative values (colours outside sRGB). Guard before `log`, `pow` or `sqrt`.
- **Many stages at once.** When a photo's stages need more samplers or uniforms than the GPU takes in one program, Safelight 3.2.10 draws the photo with a few programs one after another, each holding some of the stages, rather than leaving stages out. Your stage sees what this page says it sees: `lin` or `c`, `srcUv`, your uniforms, textures and results, and the `isv_` values you consume. Don't rely on other names `main()` happens to hold at your stage, such as `lin` in a display stage: in a later program they hold that program's own values.
- **`geometry`** stages change `srcUv`, the source position, so everything downstream samples the warped spot.
- **`decode`** stages see the image after the RAW baseline, before noise reduction. Use `decode`, not `noise-reduction`, for anything that isn't a denoiser.
- **The RAW baseline.** On a RAW, `lin` reaches the `decode` and `noise-reduction` phases with `baselineTone` laid over the decode wherever the bool `uApplyBaseCurve` is true; a display transform that sets `skipBaseCurve` turns it off. For maths that needs the decode itself (flat fields, sensor noise models), take `lin` back with `vec3 slUntone(vec3)` and hand your change back through `baselineTone`, so your stage keeps working if Safelight retunes the baseline in a later process version. `bool uIsFallbackPreview` is true while a stored camera preview stands in for the RAW: 8-bit values with no headroom. A pass reads the decode with [`readDecoded`](#passes). `slUntone` needs Safelight 3.2.9.

  ```glsl
  vec3 x = uApplyBaseCurve ? slUntone(lin) : lin;      // the decode
  vec3 y = x * gain;                                   // your maths, on the decode
  lin += uApplyBaseCurve ? baselineTone(y) - baselineTone(x) : y - x;
  ```
- **Blend modes.** A stage that lays one colour over another (a paint layer, another photo) calls `vec3 slBlend(int mode, vec3 cb, vec3 cs)`: the W3C Compositing and Blending mode `mode` of `cs` over `cb`, both display-encoded in [0, 1], so blend in a display phase and clamp `c` first. It returns B(Cb, Cs); mix it in by your own opacity:
  ```glsl
  c = mix(c, slBlend(mode, clamp(c, 0.0, 1.0), layer.rgb), layer.a * opacity);
  ```
  A mode's number is its index in [`api.develop.blendModes`](stores.md#apidevelop), which lists each mode's `id` and `label` for your panel, and is the number to store in the edit: the order never changes. Core declares `slBlend` only in a program that names it, inline or in a pass. Needs Safelight 3.2.10.
- **`noise-reduction`** stages replace Safelight's denoiser and its Noise Reduction sliders. Supply your own controls.
- **`scene-linear` and `tone-map`** get the core shoulder's headroom only when the photo's display transform sets `skipToneShoulder`. Elsewhere a stage whose maths needs the scene before the shoulder (a paper or film curve with its own roll-off) takes it back in its inline `glsl` with `float slShoulderGain`: the pixel's luminance before the shoulder over its luminance after it, 1.0 where no shoulder runs. `lin * slShoulderGain` is what [`slSceneLuma`](#scene-luminance-after-the-transform-slsceneluma) measures, Highlights included. Version 1 photos don't have it, so read it inside `#if SL_PROCESS_VERSION >= 2`. Needs Safelight 3.2.10.
- **`presetScope: "per-image"`** is for settings tied to one photo's content, such as warp, heal or red-eye. They are left out of presets.
- **`dataKeys`** (3.2.8) names bag keys of your stage that aren't uniforms but belong to the edit (a table your variants are made from), relative to the stage or qualified `{stageId}.{key}` as a uniform's is. A preset carries them with the stage's params, and the stage's row in Save Preset and in an extension's Copy Settings list counts one in the bag as a change. A key that is also one of the stage's uniforms, inline or in a pass, is that param: it is listed once and counts as a change only off its default (3.2.9). Paste and the whole-bag paths already keep unknown keys. Older builds ignore the field, so set `minAppVersion`.
  A data key that holds one number or switch your stage reads only in `deriveUniforms` or on the CPU (a colour space pick, a smoothness) can be declared as a `DataKeyDeclaration` instead of a string (3.2.10): `{ key: "smoothness", glslType: "float", default: 0.5, range: { min: 0, max: 1 }, label: "Smoothness", display: { scale: 100, unit: "%" } }`. It is then one of the stage's params like a uniform, so `api.params`, presets, Copy Settings, History and `slu` name it and show it in its control's units, but no uniform is declared or bound for it. An entry without a `glslType` of float, int or bool and a default of that type stays a plain data key, with a warning in the console. Builds before 3.2.10 ignore an entry that isn't a string.
- **`after`** runs your stage after the named stages in the same phase, whatever the priorities. Unknown ids and ids in other phases are ignored, so you can name an optional partner.
- **Ids.** Ids under `core.` and `builtin.denoise` are reserved. An id can't end in `@` and a number (mask copies use that). `unregisterProcessingStage(id)` removes one stage.
- **Version.** `after`, `space` and `reads` are ignored by older builds. Set `minAppVersion` when you rely on them.

### How a value reads: `display`

When your slider shows a value in other units than the stage stores, say how with `display`, so tools that list your values show what your slider shows. History, shortcut readouts and `slu` read it through [`api.params.format`](stores.md#apiparams). A Detail stored as 0.25 that the slider shows as 125:

```typescript
{ key: "detail", glslType: "float", default: 0.25, range: { min: -1, max: 4 }, label: "Detail",
  display: { scale: 100, offset: 100, decimals: 0 } }
```

- `range` and `default` stay in stored units.
- A control that counts the other way, or from another start, takes a negative `scale` and an `offset`: a depth stored 0 to 1 that the strip shows as 100% to 0% is `{ scale: -100, offset: 100, unit: "%", decimals: 0 }`.
- On an array uniform (`length`) or a vector, `display` maps each of its numbers when a tool formats one with `api.params.format`. History doesn't list an array's numbers: it shows the step's [commit detail](stores.md#usedevelopstore) when the commit gives one, and otherwise "edited". Give a detail for any control that writes an array or several values at once.
- A value that picks one of a few choices names them with `options`, counting from a stored 0, so History reads "Colour" rather than a number. A film type stored as 0, 1 or 2:

  ```typescript
  { key: "stock", glslType: "int", default: 0, label: "Film type",
    display: { options: ["Off", "Colour", "B&W"] } }
  ```

  Choices stored as other whole numbers, such as -1 for none or versions 5 to 9, name each value (3.2.10): `options: [{ value: -1, label: "None" }, { value: 0, label: "Portra 400" }]`. Each value once. A value no option names shows as a number. A change (`api.params.format`'s `change`) has no name either, so a tool that shows one formats the value after it instead.
- A field that can't be used (a `scale` of 0, a `decimals` that isn't a whole number from 0 to 10) is dropped with a warning in the console, and the value shows without it.
- Needs Safelight 3.2.10. Older builds ignore it and show the stored value.

### Values you work out: `computed`

Some uniforms aren't settings the user makes but values your extension works out for each photo, such as a lens profile's coefficients found from the photo's metadata. Declare those `computed: true`, inline or in a pass.

A computed value still lives in the photo's bag, so every render of the photo draws it: Develop, thumbnails, exports, headless renders and `dormantWhen`. What changes is that it never counts as an edit:

- Writing one with `setDynParams` adds no history step and leaves the photo unedited (no Edited badge, no Edited filter). Safelight stores it on the step the photo's history stands on, in place, when the photo is left or the next edit is committed.
- Copy Settings, Paste Settings and presets leave it out, so one photo's values never land on another. A photo keeps its own through a paste, a preset and Reset.
- A history step that holds no value for it, such as one stored before your extension worked it out, draws with the live one.

Keep the user's own choices (a mode, a manual slider, a picked profile) in uniforms or bag keys that aren't computed, and work the computed ones out from them. Since undo, redo, a paste or a preset can change those choices without changing the photo, work the values out again whenever your own keys change, not only when the photo does. Older builds ignore the field and count the values as edits, as they did before.

### Values worked out for a stored photo: `computeUniforms`

A photo holds only the computed values stored the last time it was open in Develop. One never opened has none, and one pasted onto or given a preset since holds those of its old settings. Give the stage `computeUniforms` and every render of the photo outside Develop works them out afresh, from the photo, its bag and the decode it draws from:

```typescript
computeUniforms: async ({ photo, paramBag, sourceSize, readSourceSample }) => {
  const profile = await resolveProfile(photo, paramBag[STATE_KEY]);
  return profile ? { k1: profile.k1, k2: profile.k2 } : null;
},
```

- It runs for every render of a photo outside Develop: grid thumbnails and the filmstrip, the Library histogram, exports, batch exports and `api.export.renderPhotos`, `api.develop.renderPhotoFrame` and `renderPhotoFloatFrame` frames, and the frames `slu` draws. The photo open in Develop draws the values Develop holds instead, stored or not yet, except in an `slu` frame, which can't wait for them. Nothing it returns is stored.
- `paramBag` is the bag the render draws: the photo's stored bag at its history cursor, or the bag handed to `renderPhotoFrame`, your own keys among it. `sourceSize` is the decoded photo's size, as `sourceSize.fullWidth` and `fullHeight` give it for the open photo; a render drawn from a source it already holds (a thumbnail, a frame) gives the photo's size as the catalogue holds it. `readSourceSample()` reads the native centre of the decode, as `api.develop.readSourceSample` does for the open photo, or gives null where the render has none: a non-RAW photo, or a camera preview drawn in the RAW's place. A render that holds no decode reads one only when a stage calls it.
- Return the values by uniform key, inline or in a pass, as you write them for the open photo. Keys that aren't the stage's computed uniforms, and values that don't fit their type, are dropped with a warning. Return null, throw, or take longer than 30 s, and the photo draws what it has stored (3.2.10).
- Every stage of the render is handed the same input object for a photo, and the sample is read once however many stages ask, so stages that share a result can keep it in a `WeakMap` keyed by the input.
- It runs before the photo is drawn, in the window, once per render, so keep it to what the photo needs: a lookup, a measurement of the sample. A grid thumbnail is drawn again for every photo a paste or a preset changes.
- A render of the same photo that your call begins through your own `api` (`renderPhotoFrame` to measure it) draws the bag it is handed without asking again. Any other render of the photo at that moment, such as an export, asks for itself.
- Needs Safelight 3.2.10; older builds ignore it and draw the stored values.

### Values worked out every frame: `derived`

Some uniforms follow from your stage's other values alone: a pass's draw count from a radius, a table from a curve's nodes, an `active` flag from several sliders. Declare those `derived: true`, inline or in a pass, and give the stage `deriveUniforms`, which works them out:

```typescript
uniforms: [
  { key: "size", glslType: "float", default: 20 },
  { key: "draws", glslType: "float", default: 0, derived: true },
],
passes: [{ glsl: PASS, iterations: { key: "draws", max: 10 } }],
deriveUniforms: (values) => ({ draws: drawCount(values.size) }),
```

A derived value is never stored, so nothing can leave it out of step with the edit: undo, a paste, a preset or a mask panel changes only your own values, and the derived ones follow on the next frame.

- `values` holds every other uniform the stage and its passes declare, by key, as the uniform binds it: the bag's value when it fits the uniform's type, else its `default`. An array uniform's value is its numbers, flattened.
- Return a value of its type for each derived uniform. One missing or that doesn't fit takes the uniform's `default`, with one warning.
- It runs in the window wherever a frame's bag is made: Develop, captures and probes, thumbnails, exports and headless renders. Each mask copy of a maskable stage gets its own call with the mask's values, as its other uniforms bind them.
- Keep it quick and pure. Safelight calls it again only when `values` change, and it gets no settings: anything it reads besides `values` won't redraw the photo when it changes. Its results are shared by every photo with the same values, so it gets no photo size either: a pass `reach` that grows with the photo counts in shares of the long edge ([`unit: "longEdge"`](#native-window-windowsafe), 3.2.10).
- A throw gives every derived uniform its `default` for that frame. After a few the extension's row says it is off, until the extension reloads.
- The photo's bag and a mask's bag don't supply a derived uniform, and a value stored under its key is ignored, so a value an older release of your extension stored does nothing. It isn't one of the photo's params either: Save Preset and Copy Settings don't list it, and a mask whose bag holds only it runs no copy.
- A pass's `iterations: { key, max }` and `dormantWhen` may name it. A rule that a few fixed values can't state becomes a derived flag: derive `active` and declare `dormantWhen: { active: 0 }`.
- Not on a `sampler2D`, and not together with `computed`; a derived uniform without `deriveUniforms` refuses the stage.
- Needs Safelight 3.2.9. Older builds ignore both fields and read the uniform from the bag like any other, so set `minAppVersion` to `"3.2.9"`.

### Passes

`passes` are full-screen draws that run before the main program, for maths that needs neighbouring pixels (blurs, wavelets, denoisers). They ping-pong in source-pixel space. The last pass's result reaches your inline `glsl` as `vec3 stageResult`.

Your inline `glsl` and its producers can read the result two other ways (Needs Safelight 3.2.9):

- `vec4 stageResult4` is the whole texel at the current pixel, alpha included, for a `channels: 4` pass. It is the same read as `stageResult`, which still holds its rgb.
- `stageResultSampler` is the result's `sampler2D`, for reads at other points: `textureLod(stageResultSampler, uv, 0.0)` for a neighbour, or `texelFetch` and `textureSize` for a table a pass wrote. Your `helpers` can name it too.

Both hold in every program Safelight builds for the stage, and a mask's copy of the stage reads its own result through them. Use them instead of working out the sampler's hashed name (`u_<prefix>_stageResult`), which isn't part of the API. A stage that names `stageResultSampler` keeps a texture unit of its own, rather than a layer of the array Safelight shares between many stages' results, so prefer `stageResult4` where the current pixel is all you read. Don't name a uniform, helper or local `stageResult4` or `stageResultSampler`.

```typescript
interface StagePass {
  glsl: string;      // mutates vec3 c, starts as its own texel of the previous draw
  helpers?: string;
  uniforms?: UniformDeclaration[]; // share the stage's bag keys
  iterations?: number | { key: string; max: number }; // draws (1)
  channels?: 3 | 4;  // 4: glsl mutates vec4 c, alpha included
  region?: string;   // body of ivec4 passRegion(): the texels each draw writes
  keep?: boolean;    // keep the state after this pass for later frames
  reach?: number | { key: string; unit?: "pixels" | "longEdge" }; // 3.2.9: native pixels it moves information by, see windowSafe; unit 3.2.10
}
```

- `channels: 4` keeps a fourth value per pixel between draws. Your `glsl` mutates `vec4 c`, which starts as the previous draw's texel, and the draw stores all four channels. `vec4 fetchPrev4(ivec2 texel)` fetches any texel of the previous draw exactly, alpha included, and `vec4 readPrev4(vec2 uv)` samples it with linear filtering. Use `fetchPrev4` for state you carry through many draws: a filtered read mixes in a trace of the neighbours, about 3·10⁻⁵ of them, and over a long chain that adds up. On the stage's input the alpha is 1, and the first draw's `fetchPrev4` samples the input, which can be the source at another size. Without float render targets the alpha is clipped to [0, 1] at 8 bits, like the rgb. The inline still gets the last draw's rgb as `stageResult`. Needs Safelight 3.2.2.

- `region` limits each draw to a rectangle, for a pass whose draws each change a small part of the frame, such as a cascade that works on a shrinking grid. It is the body of `ivec4 passRegion()` and returns `ivec4(x0, y0, x1, y1)`: the draw writes the texels with `x0 <= x < x1` and `y0 <= y < y1`, in `ivec2(gl_FragCoord.xy)` coordinates, clipped to the frame. It can read the pass's uniforms, helpers, `uPassIndex`, `uPassCount` and `uTexel`. It runs in a vertex program, so the helpers it compiles with can't name `gl_FragCoord`, `discard`, `dFdx`, `dFdy` or `fwidth`, which exist only in fragment programs (your `glsl` can still use them). The contract check warns when a region pass's helpers or region name one. A texel outside the region keeps what that ping-pong target held two draws earlier, so the region must hold every texel this draw or the draw before it changes, and the draw before can be the previous pass's last. Data a draw writes into one ping-pong target that no later region of that target covers stays readable by every later draw that reads that target, as long as the pass has no `keep`. The stage's first two draws and its last are drawn whole, whatever the region says. Needs Safelight 3.2.2.

- `vec3 fetchInput(ivec2 texel)` returns the stage's input texel, linearized and in the stage's `space`. For `reads: "current"` that is the image up to your stage; for `reads: "source"` it is the source. It works on every draw, unlike `fetchPrev4`, whose input is gone after the first draw, and unlike `readSource`, which filters: it samples a mipmapped texture, so a pass whose fragments read far-apart positions gets a blurred level. A texel outside the frame reads the nearest edge texel. Use it to recompute the input at full precision instead of carrying it through the ping-pong. Needs Safelight 3.2.3.
  - For `reads: "current"`, Safelight keeps the image up to your stage in a full-size target of its own, at no extra draw.
  - A source uploaded at another size than the passes draw (a cached preview, say) is resampled once, as the first draw samples it, and stored at the pass format, so `fetchInput` agrees with the first draw's own read to half-float precision. That costs one draw each time the passes rerun.
  - Without float render targets, or once the GPU refuses that target (with one warning), the stage reads the source, as `reads: "current"` does then, and `fetchInput` reads the source texel each pass texel falls in. That is exact only for a source at the pass size.

- `vec3 readDecoded(vec2 uv)` samples the decoded source short of the RAW baseline: what `readSource` returns, without `baselineTone`, in the stage's `space`, on any draw and whatever the stage reads. Where `uApplyBaseCurve` is false (a bitmap, or a display transform that sets `skipBaseCurve`) it is `readSource`. `vec3 slUntone(vec3)` undoes the baseline on a value you already hold, such as the first draw's `c`. Like `readSource`, it calls `texture()`. Needs Safelight 3.2.9.
- Each pass gets `uTexel` (1 / pass size), `uPassIndex`, `uPassCount`, `readPrev(uv)` (the previous pass, or the stage's input on the first), `uSrcLinear` (true for RAW float decodes), `uSourceSize` (the decoded source's pixel size, 3.1.0; on a native window the native pixels the pass covers), `uPassRect` and `sourceUv(uv)` (3.2.9, see `windowSafe`), `uApplyBaseCurve` (true while the first read lays `baselineTone` over the source), `uIsFallbackPreview` (true while a stored camera preview stands in for the photo, and for a display-referred bitmap) and `baselineTone(vec3)`.
- A pass's `uniforms` are the stage's params like its own: each binds the bag's `"{stageId}.{key}"`, and `api.params`, presets, History and Keyframes describe it by its declaration (3.2.9; earlier builds describe only the stage's own uniforms, which is why some stages list pass keys in `dataKeys`). Declare a key on the stage and on a pass, or on several passes, and the first declaration describes it, the stage's own first.
- Passes run at a capped resolution. Scale a radius given in source pixels by `max(1.0 / uTexel.x, 1.0 / uTexel.y) / max(uSourceSize.x, uSourceSize.y)`.
- `iterations: { key, max }` reads the draw count from the bag each frame (3.0.1). A [`derived`](#values-worked-out-every-frame-derived) uniform gives a count worked out from your other values instead, which nothing stores (3.2.9). 0 skips the pass. A stage whose passes all draw 0 times runs no passes that frame, so gate your inline `glsl` on the same condition.
- `keep: true` keeps the state after a pass, so a later frame in Develop can start from it. Safelight resumes from the last kept pass whose inputs are unchanged: the source, the size, the process version, the image upstream for `reads: "current"`, the code, uniform values and draw counts of that pass and every pass before it, and whether any later pass draws at all. Declare a uniform only on the passes that use it, and put the work that depends on few params first. A noise estimate then runs once per photo, and dragging a later pass's slider redraws only the passes after the last kept one before it. Needs Safelight 3.2.3; earlier versions ignore `keep` and draw every pass.
  - A resumed frame gives exactly the result a full run gives, as long as each pass's `region` follows the rule above: its draws keep their numbers, so the same ones are drawn whole.
  - Each kept pass holds a full-size target (about 90 MB at 4096 px) while the photo is open, and each mask copy keeps its own: three kept passes in five masks hold fifteen.
  - Only Develop's view keeps them. Exports and thumbnails draw each photo once, every pass.
  - A pass that nothing draws after keeps nothing. If the GPU refuses the target, the stage draws every pass, with one warning.
- Passes run while the bag holds a non-zero value for the stage, or a `{ key, max }` count resolves above 0. A non-zero default count therefore runs on every photo.
- An array uniform's value and default are all its numbers, flattened: `float uGain[8]` takes 8, `vec2 uPairs[3]` takes 6. A bag value of the wrong count binds the default. A `mat3` or `mat4` value is column-major.
- Passes can't read inter-stage variables.
- A pass that fails to compile takes its whole stage out of the frame, inline `glsl` included, so the stage draws as if it weren't installed. The Extensions window names the failure, and the stage is built again once you register it changed. Before 3.2.0 the inline `glsl` kept running and read the raw source as `stageResult`.

#### Passes: sizes, formats and cost

- **Size.** Passes draw at the size the frame develops from, not the screen. In Develop that's the source scaled so its long edge fits the user's render cap (**Preferences ▸ Performance ▸ Develop render resolution**, 2560 to 8192 pixels, 4096 by default). An export draws large enough for the requested size, up to the source's full size, and thumbnails draw smaller. `uTexel` gives the pass size and `uSourceSize` the decoded source's.
- **Radii.** Because the pass size changes between preview and export, a radius counted in pass texels covers a different part of the photo in each. Give radii in source pixels and scale them with the formula above, and the result matches between preview and export to within resampling.
- **Format.** The two ping-pong targets are RGBA16F (half float: about three significant digits, values up to 65504) when the GPU can render to float. Otherwise they're RGBA8 and every pass result is clipped to [0, 1]. A pass carries three channels, the `vec3 c`, or four with `channels: 4`.
- **Sampling.** Linear filtering, clamped to the edge, so a tap outside 0..1 reads the nearest edge pixel.
- **When passes rerun.** The result is cached, and passes draw again only when the source, the stage's own params, the size or, for `reads: "current"`, the image upstream of the stage changes. Moving an unrelated slider doesn't rerun them. With `keep`, a change that reaches only the passes after a kept one reruns only those.
- **Draws.** A pass draws at most 1024 times per frame, whatever `iterations` asks for.
- **No render graph.** Every draw of every pass is full size, into one of the same two targets, and reads only the previous draw (`readPrev`), the source (`readSource`), the stage's input (`fetchInput`) or the stage's own `lut` and `dynamic` textures (from 3.2.7). There's no lower-resolution target, mip chain, multiple render targets or history of earlier draws. A mip-style bloom is built from widening à trous steps instead.
- **Cost.** Every draw is a full-image draw. A draw that reads hundreds of neighbours per pixel can run long enough for the operating system to reset the GPU, and Chromium then refuses WebGL for a couple of minutes. Keep each draw to tens of reads and spread a big kernel over several passes or iterations, for example an à trous blur that doubles its tap spacing each draw, as [Glow](https://github.com/anthonyreimche/Glow) and [Pyramid Local Contrast](https://github.com/anthonyreimche/Pyramid-Local-Contrast) do.
- **Direct3D 11.** On Windows, ANGLE translates your GLSL for Direct3D 11, and three patterns there make every draw cost what the whole shader costs. Together they made each draw of an uber-pass take about 60 ms instead of 0.5 ms at 4096 pixels.
  - A `const` array, such as `const float W[25] = float[](…)`, is copied into every pixel's scratch memory before anything else runs, on every draw. Compute the values in the shader, or pass them in as a uniform array. The contract check warns about a `const` array.
  - A local array indexed inside a loop also lives in that scratch memory. Keep the values in scalars or vectors, or unroll the loop from TypeScript.
  - A gradient op, `texture()` or anything else that takes screen-space derivatives, reached from a loop makes ANGLE flatten every `if` around that loop: each draw runs every branch. Read with `texelFetch`, or `textureLod` when you need filtering. `fetchPrev4`, `readPrev4` and `fetchInput` use no gradient op (from 3.2.3); `readPrev` and `readSource` call `texture()`, so in a loop use `fetchInput` or a four-channel pass's `fetchPrev4` instead.
- **Masks.** Each mask that uses a maskable stage gets its own copy of the stage, and the copy runs its passes separately. Five masks with your stage can mean six pass chains, and six sets of `keep` checkpoints. The stage and its copies whose passes are given exactly the same (the same source and size, and the same value for every uniform the passes declare and every draw count) draw one result between them, and the others read it: they draw nothing and take no texture unit or target (from 3.2.4). When the stage's values move away from its copies', for a slider drag or because the stage is switched off, the copies keep the result it last drew for them. In Develop, a copy whose passes up to a kept pass are given what the stage's are resumes from the stage's checkpoint and keeps none of its own, so a mask that changes only what later passes read costs only those passes. So keep the per-mask values (an amount, a position) to the passes after a kept one, and since a copy reads only the values its mask holds (defaults for the rest), write the photo's values for the early passes' uniforms into the mask as well. Resuming needs the stage itself to run on the photo; while it doesn't, each copy with values of its own draws all its passes.

#### Shared passes: `api.develop.passes`

Some passes several stages need, a wide blur or an edge-aware smoothing, are built from core's one copy of their GLSL. Each helper returns a `StagePass` to put in your stage's `passes`, with your `iterations`, `uniforms` and `keep`. The same values draw the same pixels in every release, so a stage that moves onto a helper from a copy of the same pass draws every photo as before. Needs Safelight 3.2.9.

```ts
const { atrousCascade, atrousDrawCount, bilateralGrid, bilateralGridDraws } = api.develop.passes;

// A glow: the light above a threshold, blurred to sigma = size * 0.0005 of the long edge.
const glow = atrousCascade({
  sigma: "size * 0.0005",
  light: "float Y = luma(p); return p * (max(Y - threshold, 0.0) / max(Y, 1e-5));",
  iterations: { key: "draws", max: 10 },   // set draws to atrousDrawCount(size * 0.0005, 10)
  uniforms: [size, threshold],
});
```

- `atrousCascade({ sigma, light?, helpers?, iterations, … })` blurs to a Gaussian of `sigma`, a fraction of the frame's long edge, given as a number or a GLSL float expression over the pass's uniforms. Each draw is a 5×5 B3-spline read at twice the last one's spacing, and the spacings are scaled so the draws' variances add up to sigma², whatever the draw count. `light` is the body of `vec3 slAtrousLight(vec3 p)`, what the first draw takes from each pixel it reads; by default the pixel itself. The draws read with `readPrev`, so the stage's `reads` decides what the first one blurs.
- `atrousDrawCount(sigma, max)` is the fewest draws whose finest step stays within a texel at an 8192-pixel long edge, from 1 to `max`, a whole number from 1 to 1024. Fewer draws leave gaps in the first one's taps; more cost a full-image draw each and change nothing you can see. Work it out for the sigma in use, as a [`derived`](#values-worked-out-every-frame-derived) uniform or in your panel.
- `bilateralGrid({ value, sigmaSpatial, sigmaRange, slice, helpers?, iterations, … })` smooths a value from 0 to 100 without crossing edges, through a bilateral grid in one `channels: 4` pass with a `region`. `value` is the body of `float slGridValue(ivec2 texel)`, such as L* of `fetchInput(texel)`. `sigmaSpatial` is in pixels of the decoded source and scaled to the pass, so preview and export match; the grid widens it where it wouldn't fit the target. `sigmaRange` is in units of `value`, and above 0. The first draw plans the grid, the draws after it splat and blur it in the target, and the last calls your `slice`, the body of `vec4 slGridSlice(float d, float value, vec4 sigmas)`, for the texel the inline reads as `stageResult4`. `d` is the slope of the blurred grid along the value axis at the pixel, trilinear, and `sigmas.z * 0.04 * (100.0 / (sigmas.x * sigmas.x)) * d` is how far the smoothed value lies from the pixel's own: scale it to take detail out or put it back. `sigmas` holds the spatial sigma in pass pixels, its inverse, the range sigma and its inverse, rounded to whole grid cells. The target holds half floats, and `slGridHalf(v)` and `slGridQuantize(v)` round as it does, for a result you split across two channels to keep its precision.
- `bilateralGridDraws(sigmaSpatial, sigmaRange)` is the draws the grid needs for any frame of 64 pixels and up, at most 1024. Give at least that many; extra draws run idle first. With too few, or where the grid can't fit, the last draw writes `vec4(0.0, 0.0, 0.0, 1.0)`.
- Your `helpers` come before the helper's own (in a grid, after `slGridHalf` and `slGridQuantize`), and its names start `slAtrous` or `slGrid`, so don't give your helpers, uniforms or locals names that start that way. Don't name a uniform `p`, `d`, `value`, `sigmas` or `texel`, the parameters your `light`, `value` and `slice` read.

### Textures

```typescript
interface TextureRequirement {
  key: string;
  kind: "lut" | "coverage" | "dynamic" | "photo" | "atlas" | "paint" | "layers";
  perPhoto?: boolean;         // 3.2.7: lut/dynamic, each photo draws its own variant
  width?: number; height?: number;
  format?: "rgba8" | "rgba16f" | "r16f" | "r8"; // r16f: 3.2.8
}
```

- **`lut` and `dynamic`** take pixels from `api.setStageTexture(stageId, key, data)`. There is one global copy, not one per photo, so they suit film LUTs, not per-photo data. Set them in `activate` or any time later (bump `version` to replace the data); they are dropped when the extension is disabled, updated or reloaded. In GLSL the texture is a `sampler2D` named by its `key`, in your `glsl` and `helpers` alike. There are no 3D textures, so a 3D LUT goes in as a 2D atlas of slices: see the [LUT recipe](../extensions/recipes.md#a-3d-lut). Only the extension that registered the stage can set its textures; the call is ignored with a warning otherwise. A texture is also refused with a warning, keeping the previous one, if its format is unknown, its size isn't positive whole numbers, its data doesn't match width × height × channels, or it is over 64 MB (256 MB across all of an extension's textures). One larger than the GPU's maximum texture size draws as blank.
- **In passes** (3.2.7) a `lut` or `dynamic` texture is sampled the same way: a pass whose `glsl`, `helpers` or `region` names the key gets it as a `sampler2D`, bound on every draw, with the variant the frame's bag names. It lies in the pass as the source does, row 0 at `vUv.y` 0, so data cut from the source (a depth map, a gain map) lines up at any size. When the data a frame draws with changes (new data under the key, or another variant named), the passes draw again from the first one that names the texture; the passes before it keep their result, and their `keep` checkpoints still hold. Older builds refuse such a pass (the key is undeclared there), so set `minAppVersion`.
- **Variants** (3.2.4) make a `lut` or `dynamic` texture per photo. `api.setStageTexture(stageId, key, data, variant)` files `data` under the name `variant` (1 to 64 letters, digits, `-` or `_`), beside the texture's other variants; clear one with `null` and its name. A photo whose param bag holds a variant's name under `"{stageId}.{key}"` draws with that variant, and one without draws with the plain texture. The name travels with the edit, so undo, presets, Copy/Paste, thumbnails and exports pick the same data, and every renderer holds every variant, uploading each to the GPU when a frame first draws with it. A name you have supplied no data for draws as opaque black, so put a marker texel in your data and leave the stage's work undone when it doesn't match. The size limits count every variant.
- **Variants on demand** (3.2.4) suit variants too many to hold at once, one per calibration master and blur radius, say. `api.setStageTextureProvider(stageId, key, provide)` hands core `provide(variant)`, which resolves with that variant's data (as `setStageTexture` takes it) or `null` when there is none. Core asks for a variant when a frame whose bag names it first needs it, once however many frames need it at the same time. Exports, `renderPhotoFrame`, float frames, edited thumbnails, the Library histogram and captures of the live photo (`captureFrame`, `captureFloatFrame`, `readDevelopedPixels`) wait for it; when `provide` throws or takes over 30 s, that photo fails with your error's message (an export lists it with its other failures) instead of drawing without it, and so does an export still running when your extension is turned off. A `null` draws without it, and isn't asked for again. The live Develop view never waits: it draws now and again once the variant lands. Provided variants count against the extension's 256 MB, and core lets go of the least recently drawn to make room, never one the open photo's bag names or a frame in flight draws with, and asks again when it is next needed; making room for a texture you set yourself lets go of provided variants first. `provide` gets an `AbortSignal` too, aborted once nothing needs the variant any more (one the live view passed by in a drag, with no frame waiting): skip work not started yet. From 3.2.8 it gets a third argument, `bag`, the full param bag (read-only) of the frame that first asked for the variant, so a variant can be made from values that live in the bag. A variant is still made once per name, so name it by content when you read the bag; a provider taking two arguments works as before. While `api.develop.setViewValues` keeps the live view on another variant, core asks for the one the photo's own bag names and keeps both. To point the open photo at a variant without a frame drawn before it lands (a slider drag), `await api.prepareStageTextureVariant(stageId, key, variant)` first: it resolves once the variant is held, or rejects with the reason. When what a variant was made from changes, `api.dropStageTextureVariants(stageId, key, variant?)` lets go of it (of every variant of the key without `variant`), and it is asked for again. Pass `null` as `provide` to stop; the provider goes with the extension. Only the extension that set a provider can stop it or drop its variants. A provider set while a photo is open is asked at once for what that photo names. From 3.2.10 `provide` gets a fourth argument, `use`, and `setStageTextureProvider` takes `options` after it: with `{ exportCopies: true }` an export's frame asks for its own copy of each variant (`use.export` true), held apart from the one the live view, thumbnails and headless renders draw (`use.export` false), so a costly variant can be made quickly at the screen's size for the view and at full size for the export; dropping a variant drops both copies. From 3.2.11 an export's copy is let go as soon as no export draws with it, so the next export asks for it again. Composite draws the other photo this way.
- **Per-photo textures** (3.2.7): `perPhoto: true` on a `lut` or `dynamic` texture holding one photo's own data (a fitted lookup, a warp field) has every frame of a photo draw the variant named by the photo's id, in Develop, thumbnails, exports and every headless render, unless the photo's bag names another variant. A frame that leaves the stage dormant (`dormantWhen`), in the photo and in every mask, names none and waits for no provider, so a provider may draw its own photo at the defaults to make a variant (3.2.10). Supply the open photo's with `setStageTexture(stageId, key, data, photoId)` as it is edited, and the others with a provider that makes them from what you saved with each photo (`api.develop.getPhotoData(key, photoId)`); a photo whose variant has no data draws the texture with none (opaque black), never another photo's. Without it, data you set for the open photo alone is drawn into every thumbnail and export made meanwhile, of other photos too. A photo whose id isn't a variant name names none and draws the plain texture. Older builds ignore the field, so set `minAppVersion`.
- **`photo`** is for Safelight's own stages: their `derive` fills it per photo from the photo's params (the tone curve's table). Any other stage that declares one is refused.
- **`atlas`** is for Safelight's own stages too (3.2.0): `derive` returns up to four `{ id, dabs }` brush strokes under the texture's key, and core bakes them into the texture's four channels in order (Heal's brush spots).
- **`coverage`** is painted. The photo's bag value at `"{stageId}.{key}"` is a `BrushDab[]`, the same shape core brush masks use, and your inline `glsl` reads it as `float key(vec2 uv)` (0 to 1). It persists, undoes and exports like any edit. Replace the array when it changes (`[...dabs, dab]`); an array edited in place doesn't reach the renderer. Add dabs at the end while the brush moves: dabs appended to the list are baked and uploaded on their own, at the cost of the area they reach however many came before, while any other change (an undo, a dab edited or removed) bakes the texture again. Not readable inside passes.
- **`paint`** is painted in colour, on up to four layers (`MAX_PAINT_LAYERS`). The photo's bag value at `"{stageId}.{key}"` is a `PaintLayer[]`: `{ id, dabs }`, where each dab is a `BrushDab` plus `color: [r, g, b]`, display-encoded sRGB from 0 to 1. Other fields on a layer, such as a name, are left alone. A stroke lays its colour over the strokes before it by its coverage, an erase stroke takes coverage away, and a change of colour starts a new stroke. Your inline `glsl` reads layer *n* as `vec4 key(int layer, vec2 uv)`: its colour in `rgb` (not premultiplied) and its coverage in `a`, or `vec4(0.0)` where nothing is painted. A malformed layer reads as unpainted and keeps its place, so the layers after it keep their numbers. One paint texture per stage; it takes a stage texture unit, as `lut` and `dynamic` do. Replace the array when it changes, as for `coverage`. Not readable inside passes. Needs a Safelight build that has it: set `minAppVersion`.

#### The photo's layers: `layers` (3.4.0)

A photo can have up to four pixel layers, which any extension makes with [`api.layers`](stores.md#apilayers-340). Core keeps them, loads their pixels, places them and works out their masks; an extension's stage draws them. This is the whole stage:

```typescript
api.registerProcessingStage({
  id: "acme.layers.draw",
  name: "Layers",
  phase: "effects",
  priority: 40,                       // ahead of Vignette (50) and Grain (60)
  space: { encoding: "perceptual" },
  textures: [{ key: "layers", kind: "layers" }],
  dormantWhen: { layers: 0 },         // left out while no layer shows
  uniforms: [],
  glsl: `for (int i = 0; i < ${api.layers.max}; i++) {
    vec4 picture = layers(i, srcUv);  // straight colour; a is alpha × opacity × mask
    if (picture.a > 0.0) c = mix(c, slBlend(layersBlend(i), clamp(c, 0.0, 1.0), picture.rgb), picture.a);
  }`,
});
```

| Name | Reads |
|---|---|
| `vec4 layers(int i, vec2 uv)` | Layer `i`'s display-encoded sRGB colour in `rgb`, not premultiplied, and in `a` how much it covers: its picture's alpha times its opacity times its mask |
| `int layersBlend(int i)` | Its blend mode, for `slBlend(mode, below, above)` |
| `int layersCount` | How many layers show |

- The names follow the texture's `key`, which is `layers` here.
- Layer 0 is the bottom one. Hidden layers, those at no opacity and those whose mask is gone aren't counted. Past the picture, past `layersCount` and where its mask doesn't cover, a layer reads `vec4(0.0)`.
- Opacity and masks are in `a` already: don't apply them again. Any of the photo's masks can limit a layer, and you need do nothing for it.
- Read it at `srcUv`. Crop, straighten, Transform, lens correction and 90° turns are followed for you.
- `slBlend` is core's, with the modes of `api.develop.blendModes` in their order. Call it once, inside the loop: each call in the text slows the program's build on Windows. To blend in your own way, use `layersBlend` as you like.
- The texture takes one unit however many layers there are. The stage must be in a display phase and can't be maskable, its passes can't read the layers, and `setStageTexture` can't write them. One such stage draws at a time: while two extensions have one, the other's `layersCount` stays 0.
- In Develop and in thumbnails a photo's layers are held to 96 MB together: one or two at up to 4096 px, four at 3072 px. An export draws them at their own size, and fails with the reason when the graphics card can't hold them.

[`api.layers`](stores.md#a-whole-extension) has a whole extension with this stage, a panel and a layer of its own.

### Values a stage sees: `space`

Without `space`, a stage before the display transform gets `lin` as linear Rec.709, signed and unclamped. A stage after it gets `c` sRGB-encoded and clipped to [0, 1].

Declare `space` and Safelight converts your variable in before your `glsl` and back out after it. The variable names stay the same.

```typescript
interface StageSpace {
  encoding: "linear" | "perceptual"; // perceptual = sRGB curve, sign kept, no ceiling
  primaries?: "rec709" | "rec2020";  // default rec709
}
```

- After the display transform, declaring `space` also gets you the unclipped values (on version 2 photos).
- **A display stage without `space` clips `c` for everything after it**, on every version 2 photo, even when the stage does nothing. If you only need [0, 1] while active, declare `space: { encoding: "perceptual" }` (no conversion, no clip) and clamp inside your own `if`.
- Conversions are exact. Neighbouring stages with the same space share one conversion.
- `perceptual` is `sign(x) · srgbEncode(|x|)`. On [0, 1] it equals the display encoding.
- An invalid `space` refuses the stage, with a console error. `space` on a `geometry` stage is ignored.

### Scene luminance after the transform: `slSceneLuma`

Stages in `display-adjust`, `effects` and `output-encode` can read `float slSceneLuma`: the pixel's scene luminance before the core shoulder compressed it, for HDR or highlight-aware effects. It exists only in the inline `glsl` (pass it to helpers as an argument). On version 1 photos it carries no headroom. The shoulder is part of the Basic extension's tone block: while Basic is off, nothing compresses the luminance and `slSceneLuma` is what the transform receives. Needs Safelight 3.0.0.

### Process versions

Each edit stores `params.processVersion`, the rendering version it was made with, so old edits never change look.

- **Version 1:** edits made before versions existed. Frozen. Clips to [0, 1] at more points, and stages after the display transform get clipped values even with `space`.
- **Version 2:** every new edit. Keeps the full range after the display transform wherever no tool needs [0, 1]. Tools that need [0, 1] (Whites, Blacks, Contrast, Dehaze, Tone Curve, HSL, Vibrance, Saturation, Colour Grading, mask display edits) clip only while in use. Vignette and Grain don't clip.
- Users move a photo to the current version with **Update processing** or **Reset all edits**. Nothing else changes it.
- On a RAW, version 2 also applies the camera baseline after highlight reconstruction, and keeps what `decode` stages did when the denoiser runs. Version 1 loses it.
- Extensions read `processVersion` and never write it. When you render from params you pass in (`captureFrame`, `renderPhotoFrame`), start from a copy of the photo's own params: params without a version render as version 1.

#### Version-gated GLSL: `SL_PROCESS_VERSION`

A stage's GLSL can tell which process version it renders, so a fix that changes your output can apply to new edits and leave older photos as they were.

Every program Safelight compiles for a photo defines `SL_PROCESS_VERSION` as that photo's process version: `1`, `2` or `3`. It reaches your inline `glsl`, your `helpers` and your passes. Test it with the preprocessor:

```glsl
#if SL_PROCESS_VERSION >= 2
  c = max(c, 0.0);         // new edits: keep values above 1
#else
  c = clamp(c, 0.0, 1.0);  // older photos: the look they were edited with
#endif
```

- Put each directive on a line of its own.
- Compare with `>=`, not `==`: a later version keeps your version 2 path unless you add one for it.
- It is a compile-time constant, so the branch not taken costs nothing. Safelight builds a program per version, and a pass's result is kept per version too.
- Needs Safelight 3.2.0. Older builds don't define it, and `#if` on an undefined name fails to compile: set `minAppVersion` when you use it.

### Reading the current image: `reads`

A stage's passes normally start from the decoded source (`reads: "source"`), with none of the user's edits. `reads: "current"` starts them from the image as edited up to your stage, for tools that should respond to exposure, white balance and earlier stages.

- Safelight draws everything up to your stage into a float texture first. That costs one extra draw whenever something upstream changes. Dragging your own inline-only params is free.
- Works from `decode` through `display-adjust`. `effects` and `output-encode` readers all read the end of `display-adjust`.
- The extra draw skips crop and geometry. Stages that may sit ahead of a reader should key on `srcUv`.
- A `decode` or `noise-reduction` reader is redrawn only when the stages before it, the source or retouching change, not on Exposure or White Balance.
- Without float render targets the stage reads the source instead, with one warning. `reads: "current"` on a stage without passes, or on `geometry`, is ignored.
- Any pass can still sample the decoded source with `vec3 readSource(vec2 uv)`, on any draw. It returns what a `reads: "source"` stage's first read gets: linearized, in the stage's `space`. `readSource` itself adds no draw, but the extra draw `reads: "current"` asks for still runs, on every process version, even where a pass reads only `readSource`. Needs Safelight 3.2.0.
- `readsCurrentFrom: n` reads the current image only on photos of process version `n` and later. Older photos read the source, as a `reads: "source"` stage does: no extra draw, and the passes don't rerun when something upstream changes. Use it when a stage switches to reading the current image and older photos must keep their look. A whole number, 1 (every version) by default; ignored without `reads: "current"`. Needs Safelight 3.2.0.

```typescript
reads: "current",
readsCurrentFrom: 2, // version 1 photos read the source, as before
```

### Inter-stage variables: `produces` / `consumes`

A stage can hand a per-pixel value to a later stage in the same draw.

```typescript
interface InterStageVariable {
  name: string;               // becomes the global isv_{name}
  glslType: "float" | "vec2" | "vec3" | "vec4";
  producer?: string;          // GLSL expression assigned after your glsl
}
```

- The producer lists it in `produces`. Consumers list the name in `consumes` and read `isv_{name}`. A stage that reads an `isv_` name it doesn't list is refused.
- Names are global. Prefix them with your extension's name. Letters, digits and underscores, no `__`.
- A consumer ordered before its producer reads 0. A consumer whose producer is missing is left out of the program, with a warning.
- Passes can't use them. Needs Safelight 3.0.1.

### Ahead of the tone mapping: `anchor: "tone"`

Every stage in `scene-linear` runs after the tone block: Basic's Exposure, Highlights and Shadows and the default highlight shoulder have already acted. A stage that works on exposure itself can run ahead of all that by naming the tone anchor:

```typescript
api.registerProcessingStage({
  id: "acme.exposure", name: "Exposure", phase: "scene-linear", priority: 10, anchor: "tone",
  uniforms: [{ key: "stops", glslType: "float", default: 0 }],
  glsl: "if (stops != 0.0) lin *= exp2(stops);",
});
```

- It runs on `lin`, linear Rec.709 with White Balance applied, with Safelight's own stages at the anchor (Basic's tone block) by priority: lower first, Basic's at the default 100.
- It is written as your own namespaced block, like any stage. It can't declare `passes`, `space`, `mask`, `reads` or `produces`, and its phase must be `scene-linear`; registration refuses it otherwise. The other anchors stay Safelight's own.
- As everywhere, it must change nothing at its defaults. `dormantWhen` keeps it out of the live view while it does nothing.
- Needs Safelight 3.2.5. Older builds ignore the anchor (with a warning) and run the stage in `scene-linear`.

### Dormant stages: `dormantWhen`

A stage that declares `dormantWhen` is left out of the live view's develop program while it has nothing to do, so an installed but untouched tool costs no shader time. The rule maps uniform keys to values: the stage is dormant while every listed uniform's value (the photo's, or its `default`) equals the given one. List the switches that make the stage an exact no-op, for example `{ amount: 0 }`.

- An array uniform takes all of its numbers, flattened, and is compared element by element: `{ gains: [1, 1, 1, 1, 1, 1, 1, 1] }` for a curve at rest (3.2.9; older builds refuse the stage, so set `minAppVersion`).
- A [`derived`](#values-worked-out-every-frame-derived) uniform is judged by the value derived for the frame, so a condition no fixed values can state becomes a derived flag (3.2.9).

- Once a stage is needed, it stays in the program for the rest of the session, so moving between photos doesn't rebuild it again and again.
- Opening or hovering your panel starts building the program with your stages in it, in the background, so the first slider move rarely waits for a compile.
- It applies to version 2 photos. Version 1 photos run every stage, as before, unless that set is past what the graphics card holds in one program: their dormant stages are then left out too, rather than refusing stages the photo uses (3.2.10).
- Each distinct set of stages is a program of its own, built the first time it is needed. Chromium keeps every program it builds, so a set seen before builds in milliseconds, in any window and after a restart. A few seconds after the stages change and Develop goes quiet, Safelight builds the program with every stage in, in the background, for exports and thumbnails.
- Prepasses follow the same rule.
- Declare it only where the stage is an exact no-op. Leaving a dormant stage out may differ from running it by float rounding, and nothing more.
- The rule is ignored, with a warning, on `geometry` stages (but for one that sets [`fillsFrame`](#past-the-photos-edge-fillsframe), 3.3.1) and `noise-reduction` stages, stages that `produces` values, and patch stages. It is also ignored on display stages without a `space`, whose input is clipped on version 2 photos, unless they are official Safelight extensions' stages, which never are. A malformed rule refuses the stage.
- Older builds ignore the field and run the stage as before.

### Dynamic detail: `keepsDetail`

With **Dynamic** chosen as the render resolution, Develop adds the full-size photo's fine detail to the zoomed-in view, after the noise-reduction step. A stage in the decode or noise-reduction phase that writes the colour turns that off for a photo while it is at work there, because the detail would put back what a denoiser or a moiré filter took out.

A stage whose result keeps the photo's own detail in place, such as a chromatic-aberration or flat-field correction, sets `keepsDetail: true`, and the detail stays on. Leave it out for any stage that smooths or removes detail.

A stage is at work on a photo once the photo holds a value of its own that isn't zero or false and its passes draw. A stage with `dormantWhen` is at work while that rule doesn't hold. A stage that is only installed costs no photo its detail.

### Redrawing the source: `redrawsSource`

Most stages change a colour on its way through. A tool that takes something out of the photo needs more: every blur, denoiser, sharpening and mask after it reads the photo around each pixel, and would still find what was taken out there, as a halo or a selection of something that's gone. A `decode` stage that sets `redrawsSource: true` has its passes redraw the decoded photo itself, ahead of Heal and everything after it:

```typescript
api.registerProcessingStage({
  id: "acme.patch", name: "Patch", phase: "decode", redrawsSource: true,
  uniforms: [{ key: "on", glslType: "float", default: 0 }],
  dormantWhen: { on: 0 },
  glsl: "",
  passes: [{ glsl: `if (distance(vUv, vec2(0.5)) < 0.1) c = readPrev(vUv + vec2(0.2, 0.0));` }],
});
```

- `c`, `readPrev` and `readSource` give the values as the source stores them, and `c` is stored back the same way, so a pixel a pass leaves alone stays exactly the photo's. `uSrcLinear` is true while they are proportional to light, as a RAW's are, with whites above 1 and colours below 0; false while they are display-encoded, as a JPEG's are.
- `vUv` and the places you read run from the photo's top left across the whole uncropped photo. The passes draw at the size the source is held at, which differs between Develop, a thumbnail and an export: work in shares of the photo.
- The result is kept until the stage's values, its textures or the photo change, so an exposure drag doesn't draw it again.
- Give `dormantWhen`, or a copy of every photo is made. A zoomed-in view stays at the size Develop holds while the stage is at work, as it does under Heal.
- The stage has no inline `glsl`, and can't have a `mask`, `space`, `produces`, `consumes`, `viewOnly`, `anchor` or `reads: "current"`; its passes can't `keep`, name a `region` or call `fetchInput` or `readDecoded`.
- `api.develop.readSource` reads the photo as these stages leave it, to work out what to draw.
- Needs Safelight 3.4.1. Older builds run the passes and throw the result away: set `minAppVersion`.

### Past the photo's edge: `fillsFrame`

A straighten, a perspective correction or a warp can leave parts of the frame that lie past the photo's edge, drawn blank. A `geometry` stage that sets `fillsFrame: true` draws those from inside the photo, by sending `srcUv` to the place to copy:

```typescript
api.registerProcessingStage({
  id: "acme.mirror", name: "Mirror edges", phase: "geometry", fillsFrame: true,
  uniforms: [{ key: "mirrorOn", glslType: "float", default: 0 }],
  glsl: `if (mirrorOn > 0.5) {
    slFilled = true;
    srcUv = abs(srcUv);
    srcUv = 1.0 - abs(1.0 - srcUv);
  }`,
});
```

- It runs after every other geometry stage, whatever the priorities, so `srcUv` is where the pixel reads once the crop, the transform and any lens correction have moved it. Below 0 or above 1 is past an edge.
- Set `slFilled = true` in every pixel while the stage is on, moved or not, and leave it alone while it is off. Declare `dormantWhen` for that off state, so an unused stage costs no shader time. A pixel still outside the photo afterwards stays blank.
- The copy develops with the place it was sent to: denoising, sharpening and every pass result are read there, so it looks as the photo does at any size. Masks measure it from where the pixel is, so a gradient carries on past the edge.
- Any stage can read that place as `vec2 slPlaceUv`, with or without a filling stage installed. Use it instead of `srcUv` for an effect tied to a position in the photo, such as a graduated filter, a light or a picture laid over the photo. What the copy shows is still found at `srcUv`: a sky mask is read there, and the new sky at `slPlaceUv`. Where no stage fills the frame the two are equal, to the bit.
- A [`paint`](#textures) texture needs nothing: read it at `srcUv` as ever, and Safelight reads each stroke where it was painted, past the edge too. Don't read it at `slPlaceUv`, which would move it twice.
- `vec2 slPlaceShift` is how far the pixel lies from where it is copied from, `slPlaceUv - srcUv`, for a helper function that is given only one of the two: `place - slPlaceShift` is where the copy came from. It is zero in a photo's own pixels and where no stage fills the frame. Needs Safelight 3.4.0.
- A stage that reads the photo's brush masks itself, as Masking does, calls `vec4 slBrushCoverage(vec2 place)` with the pixel's own place: the coverage of the first four brushes, one a channel, past the photo's edge too. Safelight only keeps the strokes past the edge while a stage that names it is in use and the frame is filled. Needs Safelight 3.4.0.
- A filling stage that lights its copy ahead of the tone mapping sets `vec3 slFillGain` to the gain it used, so that a later stage's [`edgeResult`](#pass-results-past-the-edge-edgeresult) can give it to a colour made without it.
- To change the copy's colour, hand a value on with [`produces`](#inter-stage-variables-produces--consumes) to a stage of your own at the [tone anchor](#ahead-of-the-tone-mapping-anchor-tone).
- While the stage is at work, a zoomed-in view that reaches past an edge stays on the size Develop holds, so copy and photo are as sharp as each other. Exports draw both at full size.
- Needs Safelight 3.3.1. Older builds ignore the field and leave those places blank, and a stage that reads `slPlaceUv` or sets `slFilled` doesn't build there: set `minAppVersion`, or register the stage without them on an older build.

#### Don't count an effect twice

An extension that fills the frame may also match its copies to the light around them. Fill Edges measures what the photo's tools do to the light at each place, from a frame of one grey, and gives a copy the light of the photo's edge nearest it. That is right for a tool that lights the photo by `srcUv`, such as a lens's vignetting correction. An effect drawn by `slPlaceUv` already carries on past the edge, so measuring it too would count it twice.

So while a filling stage measures the light, it sets `slPlaceUv` to `vec2(-1000.0)` in every pixel: nothing lies in the photo, and no place differs from another.

- **An effect drawn by `slPlaceUv` alone** then comes out even and isn't counted. An effect that ends somewhere (an overlay, a stroke) isn't there at all. Fill Edges does this from 1.0.1.
- **An effect that mixes the two**, by reading a mask at `srcUv` and drawing at `slPlaceUv`, say, must leave the pixel alone there: put `slPlaceUv.x > -100.0` in its condition.
- **An effect that reads `srcUv` alone** is measured and matched as before, up to the edge. To carry it on from there, multiply it by how much it changes from the edge to the pixel: its value at `slPlaceUv` over its value at `clamp(slPlaceUv, vec2(0.0), vec2(1.0))`. Graduated Density 1.3.1 does this.
- In a mask's copy of a stage nothing is measured: use `slPlaceUv`.
- To check yours, straighten a photo by 8°, fill it, and compare the effect just inside the photo's edge and just past it.

#### Pass results past the edge: `edgeResult`

Passes run on the photo alone. In a copy, `stageResult` is the result at the place copied from, whose surroundings and light differ from those at the edge, so a blur or a local contrast can show a line there. `edgeResult` says what the result is, and Safelight makes the copy's meet the photo's:

```typescript
edgeResult: { as: "colour", fade: "reach" }   // the inline puts the result in lin's place: a blur
edgeResult: { as: "offset" }                  // the inline adds it: a lift
edgeResult: { as: "factor" }                  // the inline multiplies by it: a gain
```

- `colour` goes on from the edge's own result and turns into the copy's over `fade`: a share of the photo's long edge, or the key of a float uniform of the stage that holds one, such as a blur's reach. The copy's own gets `slFillGain`. It must be linear light.
- `offset` and `factor` move or scale the copy's result by how the result round the nearest edge differs from the one beside the place copied from.
- A result that follows a position in the photo as well, such as a light's, is only matched up to the edge: carry it on with `slPlaceUv`, as above.
- It works in masks' copies too, changes nothing in a frame no stage fills, and costs no texture unit.
- Needs Safelight 3.3.1. Older builds ignore it.

### Native window: `windowSafe`

With **Dynamic** chosen as the render resolution, a RAW zoomed in past the size Develop holds it at shows the photo's own pixels once the view settles: Develop cuts that part of the full-size photo and runs the stages on it, so the frame is the one an export of that window draws. Drags and pans show the held size at once, and the native frame replaces it a moment after they stop.

A stage with passes takes part only if it sets `windowSafe: true`, which says its passes and inline are correct on a crop of the photo:

- Photo positions come from `sourceUv(vUv)`, which maps pass UV to the photo's own UV through `uPassRect` (the part of the photo the pass covers: x, y, width, height; (0, 0, 1, 1) on the whole photo). Both are declared only in a pass that names them.
- `uSourceSize` is read only as a density: on a window it is the native pixels the pass covers, so `texture size / uSourceSize` is still the pass's density. The photo's own size is `uSourceSize / uPassRect.zw`.
- The inline reads its result as `stageResult` or `stageResult4`, never through its sampler by name.

Each pass also says its `reach`: how far, in native pixels, it moves information on every side, which Develop adds around the view when it cuts the window. A number is one draw's reach and counts once for every draw the pass takes (an à trous pass at dilation 16 reaching two taps out says 32). A pass whose draws reach very differently names one of the stage's uniforms instead, `reach: { key }`, usually a `derived` one, whose value this frame is the pass's whole reach; registration refuses a key the stage doesn't declare or that isn't an `int` or `float`. While that value isn't a finite number of 0 or more, the view stays on the held size. A reach that grows with the photo, as a blur measured against the photo's size does, says `reach: { key, unit: "longEdge" }` (3.2.10) and holds shares of the photo's native long edge: 0.01 is 1% of it. Develop measures that against the photo it draws, rounds it up to whole pixels and adds one for each draw the pass takes, for the filtered reads between texels, so `deriveUniforms` stays a function of the values alone and never needs the photo's size. Older builds read the value as pixels, so a stage that uses it needs Safelight 3.2.10.

A stage at work without `windowSafe` keeps the whole view on the held size, as does a retouch, process version 1, and a stage set too large for a sampler per stage. Exports, thumbnails, the histogram, probes and captures never use the window. Older builds ignore both fields; set `minAppVersion` to 3.2.9 for a stage that reads `sourceUv` or `uPassRect`.

### The decode as recorded: `plainSource`

A RAW photo reaches the stages with Safelight's camera look already in it: the baseline tone (applied before the decode phase), the camera baseline after it (the refit, the camera exposure and the camera match's Shadows lift), and channel reconstruction of clipped highlights. A stage whose maths needs the sensor's own values, such as a film negative inversion reading the film's densities, sets `plainSource: true`. While it is at work on a photo, that photo renders without all three, in Develop, thumbnails, exports, captures and every stage's passes; at rest, nothing changes.

The stage must declare `dormantWhen`, which says when it is at rest; registration refuses it otherwise, because the stage would take the camera look off every photo. A stage whose `dormantWhen` is ignored (see above) never takes it off. Photos other than RAWs carry no baseline and render as before. Older builds ignore the field.

### View aids: `viewOnly`

`viewOnly: true` makes a stage a view aid, such as a focus or exposure overlay, that is drawn only in the frames the live Develop view shows. Everything else draws the photo without it, whatever the bag holds: exports, thumbnails, `renderPhotoFrame` and the other headless renders, captures and float captures (unless `asShown`), probes and colour pickers, the histogram, Auto Tone, Auto White Balance and Upright.

- Drive it with [`api.develop.setViewValues`](stores.md#apidevelop), not the photo's bag, so nothing of it is saved, undone, pasted or put in a preset, and turning it on doesn't mark the photo as edited.
- Nothing of it reaches a frame that leaves it out: the conversion into its `space`, and on version 2 the clip a display stage without a `space` is handed, happen inside its switch, so the frame is exactly the one drawn without the stage.
- Its passes still follow the bag, so they don't run while your view values are off. They never run, and hold no target or texture unit, in a frame that leaves the stage out, and a renderer that doesn't draw view aids never builds the program with it for its values. Turned off in the live view, it gives its result target back; turned on again, its passes run anew.
- A stage that reads the current image never sees a view aid in its input, so no measurement inherits one through a kept result.
- The live view runs its block in every frame, the aid off included. Read your result inside your own switch through your result sampler (`textureLod(stageResultSampler, srcUv, 0.0)`, from 3.2.9) rather than through `stageResult` or `stageResult4`, which the block fetches for every pixel whenever it names them.
- To have it appear the moment it is turned on, leave `dormantWhen` off: the stage then stays in the live view's program behind its uniforms, and turning it on builds no program. Call [`api.develop.prewarmStages`](stores.md#apidevelop) once the user is idle in Develop so its passes are built ahead too. `dormantWhen` instead leaves it out of the shader until it is first turned on, which rebuilds the program then.
- It is refused on `geometry` and `noise-reduction` stages (an extension's noise reduction replaces the built-in denoiser in exports too), on stages that `produces` values, and together with `mask`, `anchor` or `reads: "current"`.
- Needs Safelight 3.2.4. Older builds ignore the field and draw the stage everywhere: set `minAppVersion`.

### A display transform's stage: `transform`

`transform: "<transform id>"` ties a stage to a display transform you register (`registerPipeline`): it runs only in frames of photos that render with that transform, their own pick or the Preferences default, in Develop, thumbnails, exports and every headless render. Photos that render with another transform draw without it, whatever their bag holds. Use it for what a transform needs and a pipeline can't hold, such as a per-photo lookup texture, and register the stage once rather than whenever the open photo picks the transform: a stage registered for the open photo is drawn into every thumbnail and export made meanwhile, of other photos too.

- A transform with no `glsl` of its own renders with the built-in look under its own id, so its stage still knows its photos.
- Its textures are the stage's, shared by every photo that draws it. For data of each photo's own, declare the texture [`perPhoto`](#textures).
- It is refused on `geometry` stages and on stages that `produces` values.
- Needs Safelight 3.2.7. Older builds ignore the field and draw the stage everywhere: set `minAppVersion`.

### Masks

`mask: { maskable: true }` lets a stage run again inside local adjustments. A mask whose bag holds any of your stage's keys gets its own copy of the stage, right after it, bound to that mask's values and blended by its coverage. A [per-mask panel](ui-shell.md#per-mask-panels-panelcontributionmask) writes those keys.

- Only `scene-linear`, `tone-map`, `display-adjust`, `effects` and `output-encode` stages can be masked.
- Copies run on version 2 photos only.
- A copy shares the stage's textures and passes' programs, and the stage's pass results where its passes would be given the same values (see [Passes](#passes-sizes-formats-and-cost)). What it `produces` stays inside the copy.
- If the GPU can't fit every copy, the frame is drawn without them and Develop shows a "Too many effects" notice.

## `KeyActionContribution`

```typescript
interface KeyActionContribution {
  id: string; label: string;
  category?: "General" | "Develop" | "Library";
  defaultCombo: string;       // e.g. "Ctrl+Shift+I"; "" for unbound
  kind?: "press" | "hold" | "wheel"; // 3.2.9; "press" when left out
  handler(): void;
  onRelease?(): void;         // 3.2.9
  enabled?(): boolean;        // 3.4.0
}
```

The action shows in **Preferences ▸ Shortcuts** and users can rebind it. `api.unregisterKeybinding(id)` removes one of your own, such as the shortcut of an item the person deleted (Safelight 3.2.6); their rebind is kept, so registering it again brings it back. `<api.components.ShortcutField actionId={id} />` lets the person bind one of yours from your own UI, with the recorder Preferences ▸ Shortcuts uses (Safelight 3.2.6). `api.keybindings.getBinding(id)` returns the current combo (`""` when unbound). `api.keybindings.list()` returns every built-in action with its live combo, so you can avoid clashes; from Safelight 3.2.9 it lists every extension's actions after them too, each with the `extensionId` that registered it and its `kind`. Combo format: [Subsystems → Keybindings](subsystems.md#keybindings).

When keys are already taken (Safelight 3.2.10; earlier, the first extension to register had them):

- Keys the person bound come first.
- A default that is one of Safelight's own shortcuts, in any module, gets no keys. Safelight keeps them until the person binds yours to them.
- Two extensions' defaults on the same keys go to an official or verified extension (installed from a repository on the verified list) before any other.
- Between two of the same standing, the one whose extension id sorts first has them, whichever loaded first.
- Once the extensions have loaded, one notice in the top bar names the extensions that clash and which one has the keys, and **Preferences ▸ Shortcuts** marks both rows so the person can choose other keys.

### In the command palette

Safelight 3.4.0. The command palette (**Ctrl+Shift+P**) finds what you register without any work from you:

- every `"press"` action, with its live shortcut. Register one with `defaultCombo: ""` to put a command in the palette without taking keys. `"hold"` and `"wheel"` actions are left out, since they need their key or wheel.
- your [photo menu items](#gridmenuitemcontribution), run on the selected photos. One with the same label as one of your actions is listed once, as the action.
- your panels, layouts, themes, settings and top-bar buttons, your extension itself, and your [console commands](stores.md#apicommands-326).

`enabled` says whether an action can run now. The palette asks each time it opens, and greys the action out on `false`. A press of the keys calls `handler` either way, so keep your own check there.

```typescript
api.registerKeybinding({
  id: "acme.dust.find",
  label: "Find dust spots",
  category: "Library",
  defaultCombo: "",
  enabled: () => api.catalog.targetIds().length > 0,
  handler: () => findSpots(api.catalog.targetIds()),
});
```

Labels are searched in the person's language and in the English you registered, so name an action by what it does.

### Held keys and the wheel

Safelight 3.2.9. `kind` says how the keys are taken:

- **`"press"`**, the default, calls `handler` on every keydown, key repeat included, as a step does.
- **`"hold"`** calls `handler` once a press, for something that lasts while the key is down, such as showing the original photo. Key repeat calls nothing.
- **`"wheel"`** is a roll of the mouse wheel, with any modifiers (`"Alt+Wheel"`). **Preferences ▸ Shortcuts** and `ShortcutField` record a roll for it rather than keys. Core never calls its `handler`: read your own wheel events with `api.keybindings.matches`.

`onRelease` is called once when the key that called `handler` comes up, after any key repeats, for either kind. It also comes when the key-up can't: the window loses focus or is hidden, or you unregister the action while it is held. Every press is matched by one release, so a held state never sticks. The key-up counts whatever holds the keyboard by then, such as a dialogue that opened mid-hold, and the key coming up after its modifiers still counts.

```typescript
api.registerKeybinding({
  id: "acme.compare.peek",
  label: "Show original while held",
  category: "Develop",
  defaultCombo: "\\",
  kind: "hold",
  handler: () => showOriginal(),
  onRelease: () => showEdit(),
});
```

`api.keybindings.matches(e, actionId)` says whether an event your own listener heard is an action's live shortcut, read the way core reads its own: the person's rebind, a built-in's second combo, the key's place on a layout that types something else there (AZERTY's `&` on the 1 key), Windows AltGr, a key typing into a text field left to the field, and a key the focused element keeps through [`data-own-keys`](subsystems.md#keybindings) left to it. A keyup matches as a keydown with the modifiers still down would, so a modifier let go first no longer counts (`onRelease` hears the key either way), and a `WheelEvent` matches a `"wheel"` action. It is false for an unbound action, while a dialogue holds the keyboard or a shortcut is being recorded, and inside an open native `<dialog>`. Use it rather than building a combo from the event yourself.

```typescript
window.addEventListener("wheel", (e) => {
  if (!api.keybindings.matches(e, "acme.scrub.wheel")) return;
  e.preventDefault();
  scrub(e.deltaY);
}, { capture: true, passive: false });
```

## `SettingsContribution`

```typescript
interface SettingsContribution {
  title?: string;             // defaults to the extension name
  fields: SettingsField[];    // rendered for you, searchable
  order?: number;
  component?: ComponentType;  // fully custom UI instead (no props)
  keywords?: string[];        // extra Preferences search terms
}

type SettingsField =
  | { key; label; hint?; type: "boolean"; default: boolean }
  | { key; label; hint?; type: "number";  default: number; min?; max?; step? }
  | { key; label; hint?; type: "string";  default: string; placeholder? }
  | { key; label; hint?; type: "select";  default: string; options: { value; label }[] };
```

Your section in **Preferences ▸ Extensions**. There is one per extension, so a second `registerSettings` call replaces the first. Read and write values with `api.settings.get/set`, watch them with `api.settings.onChange`.

## `ExportProcessorContribution`

A step in every export, with its own section and settings in the Export panel.

```typescript
interface ExportProcessorContribution {
  id: string; label: string;
  settings?: ExportProcessorField[]; // same shape as SettingsField
  processPixels?(frame: ExportFrame, photo: CatalogPhoto,
    settings: Record<string, unknown>, context: ExportProcessorContext)
    : Promise<ExportFrame | void>;   // pixels before encoding (3.1.0)
  process?(blob: Blob, photo: CatalogPhoto,
    settings: Record<string, unknown>, context: ExportProcessorContext)
    : Promise<Blob>;                 // the encoded file
}

interface ExportProcessorContext {
  longEdge: number | null;            // null = original size
  settings: Readonly<ExportOutput>;   // the output this export asks for (3.2.0)
}

interface ExportFrame {
  data: Uint16Array;          // RGBA, top-down, 0..65535, in the file's colour space
  width: number; height: number;
  colorSpace: "srgb" | "display-p3" | "adobe-rgb" | "prophoto-rgb";
  icc: Uint8Array | null;     // profile the file will embed
  bitDepth: 8 | 16;
}
```

- Declare `processPixels`, `process` or both. Every `processPixels` runs before any `process`, in registration order, each getting the previous result.
- **`processPixels`** is the better choice for mats, borders and watermarks: it keeps the file's bit depth and ICC profile and works for TIFF. Edit `frame.data` in place or return a new frame. You may change the size. An 8-bit export's values arrive multiplied by 257.
- **`process`** gets the encoded file. Return a Blob of another image type and the file takes that type's extension.
- A processor that throws, or returns a frame that can't be saved, fails that photo. No file is written for it, the batch goes on, and the user reads your extension's name and your error's message: `G'MIC failed: …`. So throw when a file without your work would mislead, with a message that says what to do. When it wouldn't, catch the error and return what you were given. Before Safelight 3.4.0 a throw was only logged and the photo was exported without your work.
- You can render more of the photo with `api.export.renderPhotos`; started from here through your own `api`, that render runs no export processors. Render with `context.longEdge` to match the file's pixel grid.
- **`context.settings`** (`ExportOutput`) is the output the user asked for: `format`, `quality`, `longEdge`, `tiffBitDepth`/`pngBitDepth`, `colorSpace`, `sharpenAmount`/`sharpenRadius`, `includeMetadata`/`includeLocation`, those fields of [`ExportSettings`](stores.md#apiexport). The delivery, the filename template and the other processors' settings are not in it. Pass it to `api.export.renderPhotos` to build your own render of the photo with the same output choices. An optional field that isn't there takes its default: sRGB, no sharpening, 8-bit, no metadata. It is frozen, so changing it doesn't change the export. Needs Safelight 3.2.0.
- Needs Safelight 3.1.0 for `processPixels`. Keep a `process` if you must run on older builds.

## `FilenameTemplateContribution`

```typescript
interface FilenameTemplateContribution { id: string; label: string; template: string; }
```

Variables: `{filename}` (without extension), `{ext}`, `{year}`, `{month}`, `{day}`, `{rating}`, `{camera}`, `{lens}`. Unknown variables are left as written.

## `CatalogHooksContribution`

Lets an extension own a side concern, such as XMP sidecars, without the core knowing about it.

```typescript
interface CatalogHooksContribution {
  id: string;
  onPhotoImport?(ctx: { photo: CatalogPhoto; dir: FileSystemDirectoryHandle; fileName: string })
    : Promise<Partial<CatalogPhoto> | void>; // fields to merge onto the record
  onMetadataChange?(ctx: { photos: CatalogPhoto[]; getEditState(id: string): Promise<EditState | null> })
    : Promise<void>;                         // rating, label, flag, keywords committed
  onEditCommit?(ctx: { photo: CatalogPhoto; editState: EditState }): Promise<void>;
  onPhotoRemove?(ctx: { photo: CatalogPhoto; dir: FileSystemDirectoryHandle; fileName: string })
    : Promise<void>;
}
```

Handlers are awaited, one after another. One that throws, or doesn't finish within 60 seconds, is logged and skipped, so it can't break or stall an import or a save. When several `onPhotoImport` handlers return fields, the later ones win. When several photos are removed at once, `onPhotoRemove` may run for up to eight of them at the same time; the handlers for any one photo still run in order.

## `PresetImporterContribution`

```typescript
interface PresetImporterContribution {
  id: string; label: string;       // e.g. "Lightroom preset (.xmp)"
  extensions: string[];            // lowercase with dot, e.g. [".xmp"]
  parse(file: File): Promise<{ name: string; params: Partial<DevelopParams> } | null>;
}
```

Adds a file type to the Presets panel's Import picker. Several importers may claim the same extension: Safelight asks each in turn and uses the first that returns settings. Return `null` or empty `params` when nothing maps, and the panel tells the user. A `parse` that throws, or doesn't finish within 15 seconds, is reported as a failed import (with the error message) instead of "no settings". The picker only offers `.json` plus the extensions your importers claim. Params use Safelight's scales: exposure in EV, temperature in Kelvin, most sliders ±100. They are merged over the photo's current edit.

## `GridFilterContribution`

```typescript
interface GridFilterContribution {
  id: string;
  test(photo: CatalogPhoto): boolean; // false hides it from the grid and culling
  reads?: readonly (keyof CatalogPhoto)[]; // the photo fields test reads
  readsEdits?: boolean;               // test calls api.catalog.editedAt (3.2.6)
  onClear?(): void;                   // called by Library "Clear filters"
}
```

Combined with the Library's own filters (AND). Re-register with the same id when your query changes.

Give `onClear` when the Library's "Clear filters" should reset your filter, as for a search box or a keyword tree. While a filter with `onClear` hides any photo, `api.library.isFilterActive` is true, so Library Filters lights its "Clear filters" button for your filter alone (3.2.9). A filter without `onClear`, such as a session's scope, is left alone by "Clear filters" and doesn't light it.

Set `reads` to the photo fields `test` reads, by their top-level name: `["keywords"]`, or `["exif"]` for anything inside `photo.exif`. The grid then filters and sorts again only when one of those fields changes on some photo, or when you register the filter again. Without it, every rating, flag, keyword and background metadata read runs the filter and the sort over the whole catalogue, which a large one feels on each key press. While your filter is off and `test` passes every photo, register it with `reads: []`. Data `test` reads from outside the photo (a collection's members, a keyword tree) is yours to follow: register again when it changes. Edit times are the exception: set `readsEdits: true` when `test` calls `api.catalog.editedAt`, and the grid filters again each time an edit is stored.

## `LibrarySortContribution`

```typescript
interface LibrarySortContribution {
  id: string; label: string;          // id is also the saved sort id
  compare(a: CatalogPhoto, b: CatalogPhoto): number; // ascending; the toolbar flips it
  reads?: readonly (keyof CatalogPhoto)[]; // the photo fields compare reads
  readsEdits?: boolean;               // compare calls api.catalog.editedAt (3.2.6)
}
```

Adds an entry to the Library toolbar's sort menu. Set `reads` and `readsEdits` as for a grid filter: while your sort is the one in use, the grid then sorts again only when one of those fields changes, or an edit is stored.

## `LibraryGroupingContribution`

```typescript
interface LibraryGroupingContribution {  // 3.3.1
  id: string; label: string;          // id is also the saved choice
  groupOf(photo: CatalogPhoto, stacked: boolean): { id: string; label: string } | null; // null: Unknown; stacked: 3.4.0
  alwaysAscending?: boolean;          // keep A to Z whichever way the photos are sorted
  inPhotoOrder?: boolean;             // 3.4.0: the groups in the order of their first photos
  ungroupedLabel?: string;            // 3.4.0: the heading over the null photos, in place of Unknown
}
```

Gathers the Library's photos into groups, such as by month or camera. Register it with `api.registerLibraryGrouping`; it takes effect while `useUIStore`'s `groupBy` is its id, which a control of yours sets with `setGroupBy`. Core draws a heading over each group in the grid and the list, with its name and how many photos it shows, and clicking one closes or opens the group.

```typescript
api.registerLibraryGrouping({
  id: "my-ext.day",
  label: "Day",
  groupOf: ({ dateCreated }) => {
    if (!dateCreated) return null;
    const day = new Date(dateCreated);
    const two = (n: number) => String(n).padStart(2, "0");
    return {
      id: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
      label: day.toLocaleDateString(api.i18n.language(), { dateStyle: "long" }),
    };
  },
});
api.stores.useUIStore.getState().setGroupBy("my-ext.day");
```

- Groups come in the order of their `id`, with the numbers in it read as numbers, and the toolbar's direction turns them unless you set `alwaysAscending`. Photos keep the sort's order inside a group. Photos you return `null` for come last, under Unknown, or under `ungroupedLabel` when you give one (3.4.0).
- With `inPhotoOrder` (3.4.0), the groups stand in the order of their first photos instead, so the sort orders them too. Use it when your ids have no order of their own, such as a stack's.
- `stacked` (3.4.0) says whether the photo shows as part of a stack. Its `stackId` alone doesn't: a filter can leave a stack one photo, which is then no stack.
- Core asks for a photo's group once, and once more when it joins or leaves a stack, and keeps the answer until the photo's record changes, so read nothing but the photo and `stacked`. Register the same `id` again when something else changes, such as the language of your labels (`api.i18n.onChange`).
- A stack is one photo to a group while it is collapsed. Expanded, it stays whole in its cover's group.
- `api.catalog.useVisiblePhotos` returns every photo in the groups' order, those of closed groups included: the filmstrip and other surfaces show them all. In the Library, the arrow keys, Select all and a Shift-range pass over closed groups.
- The Recent scope keeps its own order, newest edit first, and has no headings.
- With your extension off, the grid shows ungrouped and the choice is kept for when it is back.

## `ThumbnailBadgeContribution`

```typescript
interface ThumbnailBadgeContribution {
  id: string;
  component: ComponentType<{ photo: CatalogPhoto }>; // null for a photo it doesn't mark
  order?: number;                     // lower = further from the corner; default 100
}
```

Draws a badge in the top-right corner of every Library grid and Filmstrip thumbnail, such as a duplicate, collection or location marker. Register it with `api.registerThumbnailBadge` and take it back with `api.unregisterThumbnailBadge(id)`. Core lays the badges out in one row, yours by `order`, then the edited pencil and the file type (Preferences ▸ Library ▸ Mark edited photos, Show file type on thumbnails) and the flag nearest the corner. Draw yours with [`components.ThumbnailBadge`](components.md#thumbnailbadge) so it matches them:

```tsx
api.registerThumbnailBadge({
  id: "my-ext.gps",
  component: ({ photo }) =>
    photo.exif.gpsLatitude === undefined ? null : (
      <api.components.ThumbnailBadge title="Has a location">GPS</api.components.ThumbnailBadge>
    ),
});
```

The component renders once per visible cell, so keep it cheap: read your own state through a hook that selects just this photo's answer. A badge that throws shows a "!" whose tooltip says why, and the cell carries on. Needs Safelight 3.2.6.

## `ThumbnailFinisherContribution`

```typescript
interface ThumbnailFinisherContribution {
  id: string;
  describe(edit: { params: DevelopParams; paramBag: Readonly<Record<string, unknown>> }): string | null;
  finish(
    picture: { data: Uint8ClampedArray; width: number; height: number }, // RGBA, top-down, sRGB
    context: { photo: CatalogPhoto; edit: ThumbnailEdit; signal: AbortSignal },
  ): Promise<ThumbnailPicture | void>;
}
```

Finishes the thumbnails of photos whose look your extension makes outside the render stages, as [`processPixels`](#exportprocessorcontribution) does for an export: a filter run by a program, or a frame. A look made by a [stage](#processingstagecontribution--gpu-stage) needs none of this, since core draws stages on thumbnails. Register it with `api.registerThumbnailFinisher` and take it back with `api.unregisterThumbnailFinisher(id)`.

```typescript
api.registerThumbnailFinisher({
  id: "my-ext.mat",
  describe: ({ paramBag }) => (paramBag["my-ext.mat"] ? JSON.stringify(paramBag["my-ext.mat"]) : null),
  finish: async (picture, { edit, signal }) => addMat(picture, edit.paramBag["my-ext.mat"], signal),
});
```

- `describe` says what you would do to the thumbnail of a photo with this edit, as any text, or `null` for a photo you leave alone. Those are drawn and stored as if you weren't there. Put in the text all your result depends on, your own settings included: two edits with the same text are taken to look the same. Core calls it often, so answer at once and without side effects.
- `finish` gets the photo as its thumbnail shows it, cropped, and its edit. Change `picture.data` in place and return nothing, or return a picture, which may have another size: it is shown whole, scaled down to the thumbnail size when larger. Transparent pixels show as black.
- It runs in the background, one photo at a time, once the edit has settled and Develop is still. `signal` aborts when the photo's edit changes, when the person goes on working in Develop (core asks again later) and after a minute. Stop your work then; core asks nothing more of a finisher that goes on after that until it ends.
- A throw, a minute without an answer or something that isn't a picture leaves the thumbnail without your part, with one warning in the console. You aren't asked again for that photo until its edit or your `describe` changes, or you register the finisher again, such as once the person has set up the program it runs.
- Only thumbnails that are drawn anyway are finished: after an edit, a paste or a turn, and when a photo whose thumbnail is out of date opens in Develop. Installing your extension or changing a setting never redraws a folder; when your extension is turned back on, only the thumbnails drawn while it was off, of photos whose edit holds your keys, are drawn again.
- Finishers run in registration order, each on the picture the one before returned.
- Needs Safelight 3.4.0: set `minAppVersion`.

## `GridMenuItemContribution`

```typescript
interface GridMenuItemContribution {
  id: string;
  label: string | ((ids: string[]) => string); // e.g. add "(3)"
  order?: number;                            // among extension items (100)
  danger?: boolean;                          // red, for destructive actions
  enabled?: (ids: string[]) => boolean;      // false = greyed out
  onClick: (ids: string[]) => void;
}
```

Adds an action to the Library grid's right-click menu, below the built-in items. `ids` is the right-clicked photo, or the whole selection when that photo is part of it. `api.unregisterGridMenuItem(id)` takes an item of yours back (3.3.1). The same menu appears on extension photo surfaces that use [`api.catalog.usePhotoActions`](components.md#photo-surfaces-menu-and-shortcuts).

## `CursorContribution`

```typescript
interface CursorContribution {
  id: string;
  css?: string;               // a CSS cursor value, e.g. "crosshair"
  image?: string;             // inline <svg> or an image/data URL (≤ ~128×128)
  hotspotX?: number; hotspotY?: number;
  fallback?: string;          // keyword if the image can't load
}
```

A named cursor for the Develop canvas. Give `css` or `image`, and select it with [`api.develop.setCanvasCursor`](stores.md#apidevelop). Registering a built-in token id (`"pick"`, `"pan"`, ...) overrides it app-wide, which is how cursor themes work.

The built-in `"crop-rotate"` (3.2.9) is the turning cursor, named Rotate, for a handle whose drag rotates, as Crop's does outside the box. `api.cursors.labels` gives the built-in tokens' display names. `api.cursors.resolve(token)` returns the CSS cursor the app uses for a token right now, theme included. Both are read at render, not reactive.

## `StylesheetContribution`

```typescript
interface StylesheetContribution {
  id: string;
  css: string;                // plain CSS; @import is refused
}
```

CSS applied in every window after the core styles. Target the [styling hooks](components.md#styling-hooks) (`.sl-slider-thumb`, `.sl-select`, `button`, ...), not Tailwind class names, which change between releases. Your rules beat Tailwind utilities at equal specificity without `!important`; inline styles still win. `api.unregisterStylesheet(id)` removes one sheet.
