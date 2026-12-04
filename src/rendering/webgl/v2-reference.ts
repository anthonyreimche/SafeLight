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
//
// From 2026-10-30 the assembled programs (the `*/shader/*` hashes) are frozen
// with every version's in program-reference.ts, which took them over while
// these still passed.

export const V2_REFERENCE: Readonly<Record<string, string>> = {
  "builtin/effects": "6039aff0794c47e3a45fcdee57dfcafe301ce1c9f06fd36d4f844422615789d5",
  "builtin/helpers": "2e27100338cb1f9b68e8c5636ceaefd0e330815afae309cf94195ce31d679bbc",
  "builtin/meta": "f246e91373c8f935fba4e636c9ba7063bcf1f3e199e834b48b7d4fd9f6004b0e",
  "builtin/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "builtin/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "builtin/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "builtin/uniforms": "462cb7bf1f394962dc9605f9e7c8994c377a8a67efbc92826269083cd00b98d8",
  "layered/effects": "6039aff0794c47e3a45fcdee57dfcafe301ce1c9f06fd36d4f844422615789d5",
  "layered/helpers": "2e27100338cb1f9b68e8c5636ceaefd0e330815afae309cf94195ce31d679bbc",
  "layered/meta": "af968289e5b51b8882c67be62e38877e751f256481a05903928a3993dbf5e008",
  "layered/noiseReduction": "edc5f7aed2ab8ac316e5f85c4ccb58782391e51aaf3444e00b2f6e3f4065b98e",
  "layered/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "layered/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "layered/uniforms": "c3f45fcf0673460def00e9f0e4638452cb34722104a7f87c69757bb73e7844c2",
  "legacyExtensions/effects": "c04e12b8aace174150d0d78fa27f7bab7d042777c191c05027c419b873de3753",
  "legacyExtensions/helpers": "82a99b2459f981b24b53eb03e0c04b96a425ccdf6fa483ff8bdefc394b899904",
  "legacyExtensions/meta": "bc4b827ebf7bc20f7469c7b08099ae4bc9b814a684f05933c56104644a5c60fb",
  "legacyExtensions/noiseReduction": "b76c78c9dc94342d729f85d9ce20fca92127d70b822a8ca5c1a7cedc4101a19c",
  "legacyExtensions/sceneLinear": "8dbffc7a5b765c59116c415438cbfb600a99d0d49255ed2d928af732383310b6",
  "legacyExtensions/srcUv": "5e65c39113bf763c3c3ad5eecc1cbe34b202d939b2876d2800c25d85c2750bf5",
  "legacyExtensions/uniforms": "b865e86a362f048d28431ff2b3db0e4566f00bb7bb5ca3bc1639df933f0e11a6",
  "sceneLuma/effects": "d81c06c341905e950a23c9ec6f85be2e9c971a2795ff4ee36c898b73f5941778",
  "sceneLuma/helpers": "2e27100338cb1f9b68e8c5636ceaefd0e330815afae309cf94195ce31d679bbc",
  "sceneLuma/meta": "dc0044109f819a031d57c3c37862374ec629150885f088ca0d958dd1c1652704",
  "sceneLuma/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "sceneLuma/sceneLinear": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sceneLuma/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sceneLuma/uniforms": "0d41ab8ebd9b0b81ae87432a914a5eefc3f243e1bf2b685ce6ee7777eaa32ba4",
  "spaced/effects": "1fc9966285706d38b2b3d6dd03d49b51feb6cac495a670c3615351fb9cc303b1",
  "spaced/helpers": "2e27100338cb1f9b68e8c5636ceaefd0e330815afae309cf94195ce31d679bbc",
  "spaced/meta": "bdf3da9e03ce01cbc29843115af3a33a9f4e283ae0abb556bec8af350ef90ff9",
  "spaced/noiseReduction": "2230ff0c626f3a5a1f76069b2280647574ee0e5302c720208f5604bfb1692032",
  "spaced/sceneLinear": "60b28a243584743c6c534cbb4c8765070d878edae953c00987daf8e374ddc1b9",
  "spaced/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "spaced/uniforms": "a1a7221fbf1efeaf93b2d75f303176be55debc49682eb8886bef4ce93f811651",
  "splits/effects": "106ae69f1069e29df31603655b8a3d4d9168497c1a4d2a1d34436840da532b6d",
  "splits/helpers": "2e27100338cb1f9b68e8c5636ceaefd0e330815afae309cf94195ce31d679bbc",
  "splits/meta": "cddfcad4e580ebd1f88b462878d25754177d5f86d1c3ac1ac968a0f043a79bbb",
  "splits/noiseReduction": "c573c4a855bc09beff016c84ebd678b769d83d03c67370a39689633a0c409fe4",
  "splits/sceneLinear": "e02b86c1fb51df5e4d56072f1504eace86c434f3be6950bdb2a69fcdb807b4fe",
  "splits/srcUv": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "splits/uniforms": "cd2eb57fcffd16b75f9f0e9678456ce1caf36b7095c87b2fcfebc32ebdee2dfc",
};
