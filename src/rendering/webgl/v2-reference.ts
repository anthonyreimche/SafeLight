// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Process version 2, frozen: SHA-256 of each normalized piece Safelight 3.0.1
// built for the fixtures in v2-identity.fixtures.ts. Run v2Snapshot() on the
// commit that adds this file for the text behind a hash; normalizeGlsl and the
// snapshot format are part of the freeze too.
//
// Edited on purpose. On 2026-10-26 Anthony moved the camera baseline
// (baseline-tone.ts) into version 2 so every RAW gets it, existing edits
// included. That changed the 18 `*/shader/*` hashes; the stage injections,
// their metadata and the pass programs stayed as 3.0.1 built them.
//
// Edited again on 2026-10-27, the same 18 hashes: the camera match learned a
// shadows lift for Active D-Lighting (uBaselineShadows), which the tone block
// applies to each pixel and its region before the photo's own Shadows.

// Re-baselined as the core tools move onto the stage path (#178), each time
// with the programs in program-reference.ts unchanged:
// - 2026-10-30, Effects: the six `*/meta` hashes, for Vignette's and Grain's
//   bindings from the frame's bag.
// - 2026-10-30, Color Grading: `*/uniforms`, `*/helpers` and `*/meta` (its
//   bindings and anchor), as its block moved from the template to its stage.
// - 2026-10-30, HSL: the same three per config, for applyHSL and its bands.
// - 2026-10-30, Tone Curve: the same three, for applyToneCurve and its table.
// - 2026-10-30, White Balance: `*/uniforms` and `*/meta`, for its sliders.
// - 2026-10-30, Basic and Sharpening: `*/uniforms` and `*/meta`, for their
//   sliders and anchors.
// - 2026-10-31, Effects left core (Phase 4): the six `*/meta` hashes, for
//   Vignette's and Grain's bindings under the Effects extension's stage ids.
// - 2026-10-31, Color Grading left core: the six `*/meta` hashes, for its
//   bindings under the Color Grading extension's stage id.
// - 2026-10-31, HSL left core: `*/uniforms` and `*/meta`, as its stage took
//   over uHslRange and uHslSmooth from the program and its id changed.
// - 2026-10-31, Tone Curve left core: the six `*/meta` hashes, for its table's
//   texture binding under the Tone Curve extension's stage id.
// - 2026-10-31, White Balance left core: the six `*/meta` hashes, for its two
//   sliders' bindings under the White Balance extension's stage id.
// - 2026-11-01, Basic left core: the six `*/meta` hashes, for its thirteen
//   sliders' bindings under the Basic extension's five stage ids.
// - 2026-11-01, Detail left core: the six `*/meta` hashes, for its four
//   sharpening sliders' bindings under the Detail extension's stage id.
// - 2026-11-01, Crop & Straighten left core: `*/uniforms`, `*/helpers` and
//   `*/meta`, for its geometry uniforms, cropTransformUV and their bindings.
// - 2026-11-01, Heal left core: `*/uniforms`, `*/helpers` and `*/meta`, for
//   its spot uniforms and constants, its helpers and their bindings.
// - 2026-11-01, Masking left core: `*/uniforms`, `*/helpers` and `*/meta`,
//   for its mask and component uniforms, compCoverage and their bindings.
// - 2026-11-03, Tone Curve range fix (Anthony approved range fixes on version
//   2 and later; version 1 frozen): the six `*/helpers` hashes. Lines 2 and 3
//   read the table at the clipped colour and add back what the clip took,
//   under SL_PROCESS_VERSION >= 2.
// - 2026-11-03, Shadows fix (Anthony approved making ±100 a smooth
//   continuation of ±50 on version 2 and later; version 1 frozen): the six
//   `*/helpers` and six `*/meta` hashes, for Basic's basicShadows helper,
//   which its tone block calls for the slider.
// - 2026-11-08, exact pass reads (Anthony approved it for every version):
//   the six `*/meta` hashes, for the pass programs. A three-channel pass
//   starts every draw after its first from its own texel fetched exactly.
//   Every hardware backend tested already read it exactly; SwiftShader mixed
//   in a trace of the neighbours (pass-reads-exact.webgl.test.ts).
// - 2026-11-24: #287 Masking line 3 reads extension component rasters
//   (Anthony approved re-baselining version 2): the six `*/uniforms`,
//   `*/helpers` and `*/meta` hashes. Version 2 photos draw with the installed
//   Masking release, whose line 3 declares the uMaskRasters sampler and reads a
//   type 5 component from its channel, nothing while no raster is held.
//   Existing edits draw the same pixels.
// - 2026-12-02: native window view (its spec in docs/superpowers/specs, for
//   process version 2 and later): the `*/uniforms`, `*/noiseReduction` and
//   `*/meta` hashes, and the splits config's `sceneLinear` and `effects`. A
//   stage reads its result through a rect uniform, (0, 0, 1, 1) but on a
//   native window; a layered pass-through reads slSrc; the built-in denoiser
//   says it is window-safe and how far its passes reach. Frames without a
//   window draw the same pixels.
// - 2026-12-04: Heal 3.1.2's line 3 fills a spot from several places
//   (Anthony approved re-baselining version 2): the six `*/uniforms`,
//   `*/helpers` and `*/meta` hashes. Version 2 photos draw with the installed
//   Heal release, whose line 3 declares the fill uniforms and samplers and
//   draws a spot's fill where it has one, on the photo that owns it. Existing
//   edits hold no fills and draw as before.
//
// From 2026-10-30 the assembled programs (the `*/shader/*` hashes) are frozen
// with every version's in program-reference.ts, which took them over while
// these still passed.

export const V2_REFERENCE: Readonly<Record<string, string>> = {
  "builtin/effects": "6039aff0794c47e3a45fcdee57dfcafe301ce1c9f06fd36d4f844422615789d5",
  "builtin/helpers": "1f71130cf415b3cd8d090e981e71498a816e880c9352fd9beb9d6bf6ef3b7e22",
  "builtin/meta": "35de001e1a6ccca3670e1a2e90c2c1d2687bf3aad0b496f32393c880e710949e",
  "builtin/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "builtin/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "builtin/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "builtin/uniforms": "5b3c5a6d8b9b91bf403a248ef2c52854a74e77a817e3768195210478e4a6b3c9",
  "layered/effects": "6039aff0794c47e3a45fcdee57dfcafe301ce1c9f06fd36d4f844422615789d5",
  "layered/helpers": "1f71130cf415b3cd8d090e981e71498a816e880c9352fd9beb9d6bf6ef3b7e22",
  "layered/meta": "0c9e86d4a4490c92d750b060d7eac7de49ecb9869002a4b6d848929a27297b85",
  "layered/noiseReduction": "edc5f7aed2ab8ac316e5f85c4ccb58782391e51aaf3444e00b2f6e3f4065b98e",
  "layered/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "layered/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "layered/uniforms": "deb0cd5732bd45488759cf913bb52156853bc251b8c01122442a8d2dc8ca1413",
  "legacyExtensions/effects": "c04e12b8aace174150d0d78fa27f7bab7d042777c191c05027c419b873de3753",
  "legacyExtensions/helpers": "d8c3d713ecf2d0e37c054e805617685fcf9a0fc658a6b28678dcf8ae366e59a9",
  "legacyExtensions/meta": "b0367808ad427a05563120d0a140286766ce88a5bbf1bfebaeab10c769bb3b11",
  "legacyExtensions/noiseReduction": "b76c78c9dc94342d729f85d9ce20fca92127d70b822a8ca5c1a7cedc4101a19c",
  "legacyExtensions/sceneLinear": "8dbffc7a5b765c59116c415438cbfb600a99d0d49255ed2d928af732383310b6",
  "legacyExtensions/srcUv": "5e65c39113bf763c3c3ad5eecc1cbe34b202d939b2876d2800c25d85c2750bf5",
  "legacyExtensions/uniforms": "9467968305567f4e1b5705d00b0b0d1436e826acd6d2ddb108166d7642ae90b8",
  "sceneLuma/effects": "d81c06c341905e950a23c9ec6f85be2e9c971a2795ff4ee36c898b73f5941778",
  "sceneLuma/helpers": "1f71130cf415b3cd8d090e981e71498a816e880c9352fd9beb9d6bf6ef3b7e22",
  "sceneLuma/meta": "a834f860d86cc8c6398c707b448912073d782cff998e4d808aecb33a8b6de535",
  "sceneLuma/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "sceneLuma/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sceneLuma/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sceneLuma/uniforms": "1a49f0dd038d42485fd1375ed0af58aef3e7a5a2d4ab5b01930b3ab6065cc9c2",
  "spaced/effects": "1fc9966285706d38b2b3d6dd03d49b51feb6cac495a670c3615351fb9cc303b1",
  "spaced/helpers": "1f71130cf415b3cd8d090e981e71498a816e880c9352fd9beb9d6bf6ef3b7e22",
  "spaced/meta": "8170815ab6eb16c15b0966d24f77b348723dd1c925f49a3c7212f34e0dd2b4cc",
  "spaced/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "spaced/sceneLinear": "60b28a243584743c6c534cbb4c8765070d878edae953c00987daf8e374ddc1b9",
  "spaced/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "spaced/uniforms": "2fcc0e5c7ef782afc75f3e6a72e14d47bc7c4ea1d6509ec00ae88691b5c31a65",
  "splits/effects": "106ae69f1069e29df31603655b8a3d4d9168497c1a4d2a1d34436840da532b6d",
  "splits/helpers": "1f71130cf415b3cd8d090e981e71498a816e880c9352fd9beb9d6bf6ef3b7e22",
  "splits/meta": "1331de0f1251443a57154e0838bc90c7874fa3770cc672df40035ece4a7f2ea0",
  "splits/noiseReduction": "c573c4a855bc09beff016c84ebd678b769d83d03c67370a39689633a0c409fe4",
  "splits/sceneLinear": "e02b86c1fb51df5e4d56072f1504eace86c434f3be6950bdb2a69fcdb807b4fe",
  "splits/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "splits/uniforms": "0cd93be14f373024f6c1e3049f75e40567c30e8a9ad8e7ad924b4aff68080ebc",
};
