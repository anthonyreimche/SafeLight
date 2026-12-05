// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The whole develop program of every process version, frozen: SHA-256 of
// canonicalGlsl (program-identity.fixtures.ts) for each fixture config and
// display transform, keyed `version/config/pipeline`. Taken on 2026-10-30,
// before any core tool's GLSL moved onto the stage path, from programs the
// version 1 test (b1f5ec5's literal shader) and the version 2 hashes
// (v2-reference.ts) both still passed; it replaces their whole-program checks,
// which compared top-level declarations in order. Version 3 had no text freeze
// before this.
//
// Edited on purpose on 2026-11-03: Anthony approved range fixes on version 2
// and later, version 1 frozen. Tone Curve lines 2 and 3 read the table at the
// clipped colour and add back what the clip took, which changed every v2 and
// v3 hash; the v1 hashes are untouched.
//
// Edited again on 2026-11-03, the same 36 hashes (Anthony approved fixing
// Tint on version 2 and later, version 1 frozen): applyWhiteBalance scales its
// gains so a grey keeps its luminance (`gain /= luma(gain);`), unity at the
// as-shot point. The v1 hashes are untouched.
//
// Edited again on 2026-11-03, the same 36 hashes (Anthony approved making
// Shadows ±100 a smooth continuation of ±50 on version 2 and later, version 1
// frozen): Basic's tone block runs the slider through its basicShadows
// helper, whose gain in stops grows in step with the slider and fades out
// below mid grey, under SL_PROCESS_VERSION >= 2. The v1 hashes are untouched.
//
// Edited again on 2026-11-03, the same 36 hashes (Anthony approved the mask
// Temp/Tint luminance fix and mask Shadows matching Basic's on version 2 and
// later, version 1 frozen): applyMaskLinear scales its Temp/Tint gains so a
// grey keeps its luminance, and its Shadows runs slShadows (local-tone.ts, the
// twin of basicShadows). The v1 hashes are untouched.
//
// Edited again on 2026-11-06, all 54 hashes, version 1 included (Anthony
// approved the fix for every version): main() also paints the outside colour
// where the point is outside the photo before the contributed geometry stages
// warp it (sensorUv), so a stage that zooms in, as a lens correction's auto
// crop does, no longer draws the photo into crop mode's margin. b1f5ec5's
// literal (v1-reference-shader.ts) carries the same edit.
//
// Edited again on 2026-11-11, the same 36 hashes (2026-11-11: detail gain
// block (Dynamic detail), approved by Anthony, version 1 frozen): versions 2
// and 3 declare uDetail where version 1 declares the unused uDevelopedSrc,
// with uDetailOn, uDetailRect and uDetailAmount, and scale `lin` by the gain
// after the core noise-reduction block while uDetailOn is set. The v1 hashes
// are untouched.
//
// Edited again on 2026-11-22, the same 36 hashes (Anthony approved keeping
// a RAW's camera exposure under display transforms that drop the baseline,
// version 1 frozen): main() and slLocalToneTap apply uBaselineGain outside
// the uApplyBaseCurve gate, and the renderer sends 1 for anything but a RAW.
// Under the built-in transform the pixels are unchanged; under one that sets
// skipBaseCurve a RAW now arrives at its camera match's exposure. The v1
// hashes are untouched.
//
// Edited again on 2026-11-24, the 18 v3 hashes only (2026-11-24: #287
// Masking line 3 reads extension component rasters, approved by Anthony):
// Masking's line 3 declares the uMaskRasters sampler, and compCoverage reads
// a type 5 component from its channel of it, nothing while no raster is
// held. Existing edits draw the same pixels. The v1 and v2 hashes are
// untouched.
//
// Edited again on 2026-12-02, the 36 v2 and v3 hashes (native window view,
// docs/superpowers/specs/2026-12-02-native-window-view-design.md, process
// version 2 and later, version 1 frozen): the source reads go through
// slSrc/slSrcLod, a split's srcUv through uPassRect, and a stage reads its
// result through the rect it covers. With uWinOn off and the rects at
// (0, 0, 1, 1) every frame draws as before (native-window.webgl.test.ts). The
// v1 hashes are untouched.
//
// Edited again on 2026-12-04, the 18 v3 hashes only (Heal 3.1.2's line 3 fills
// a spot from several places, approved by Anthony): Heal's line 3 declares
// uRetouchTint, uRetouchFill, uFillVersion and the uFillTex and uFillOwner
// samplers, draws each spot's fill where it has one, on the photo that owns
// it, and recolours a stroke as a whole. Existing edits hold no fills and draw
// as before. The v1 and v2 hashes are untouched.

export const PROGRAM_REFERENCE: Readonly<Record<string, string>> = {
  "v1/builtin/builtin": "3f1f81f7c98881be54232b4523a8a60ee1d247e99c6b87a8045284d6bcc590d3",
  "v1/builtin/custom": "d10bcd5f9c0e8f266ce08c45a2d5eb64f5051a9b3cd4970fed768bdfdb12cf91",
  "v1/builtin/rec2020": "a91c4d4b0f19e4b3cfed57662911f1ba67cd86ce883263bd9e9b557cff757b8c",
  "v1/layered/builtin": "e97ea33f0ebc77a3e338993e0fdbbc3bb082371b9599a1047242f453a40e85e1",
  "v1/layered/custom": "f343b1e92129732f2927fc35293a28b30cc559b599feb494c26323f71fb2b546",
  "v1/layered/rec2020": "a6930dc2c6cb3db696682c1a91ead78d0c3e0964d5ec70da18a3cace582f9e88",
  "v1/legacyExtensions/builtin": "82d2b095681889c826b7c33e85743401ed9da7ab96c765a990b9af7594eac3b3",
  "v1/legacyExtensions/custom": "a292b77a651928e329054ffcc992efb2c6a6c189fe71e8cd800673b064ae64ff",
  "v1/legacyExtensions/rec2020": "e21f068b30e9ec06bb0ca8eeeafa15c06c37fae59f202e875bc3184a8b4d9950",
  "v1/sceneLuma/builtin": "074c114a40c3992b1b868df7a19375f24c2d92d9f1631bc1f992c86db35bcbfc",
  "v1/sceneLuma/custom": "8a3b3d75f97e1af735b7a24a27de1d19234d15ed1860b9c27228cc5d74b3c15a",
  "v1/sceneLuma/rec2020": "f1a22bccd6e91daf1a73304d3683c24d4dddae38d89f9598dd6282a9148e01f6",
  "v1/spaced/builtin": "8df29ebf738528d92a6322be772ecf6c329f712adc914294ee1da5831378ee5a",
  "v1/spaced/custom": "5ba7488df016e8a7fd6869f613662bfedb8ed1f9ff7ce69c3b7ac623e9176559",
  "v1/spaced/rec2020": "b4e2328ccd92fcbf9867937d4f37360f199b8f7a0cc629c58b136e8c10a8ce27",
  "v1/splits/builtin": "d9f869312a1c66e307803fe06744306daaa21da47cc68940229492062383e852",
  "v1/splits/custom": "61c414aed48a7b6c71d0a0382b205c151cacc73cd3b8ca14716dacfcecda68c6",
  "v1/splits/rec2020": "6153c3ae0ee6aa3ec9b116afc684ae2735da3aef23c7916a4fdbdfffaf8318c3",
  "v2/builtin/builtin": "d09813b542fdaabab5b085b1a711e37104dfc5a253d89008f92cacaf88ee3012",
  "v2/builtin/custom": "75f22ff80c2ff8b6ba289da6146b094b9c30b535d67ff6a99715e03a3c24140c",
  "v2/builtin/rec2020": "47999de686c9fbbb6c274399e2ef87a61a06c11364dfd65664814562fe5bc9af",
  "v2/layered/builtin": "ec41c242b7a8b8f9cd1d93328854b45affa98c55c69b22e670117c6bbcee045e",
  "v2/layered/custom": "d105cf348adb190595998dcb92884a32fdd1bb64b8384da5b7b0270eb6465df7",
  "v2/layered/rec2020": "1fa3d73ff0447171aaf666eb32a299880668c28052e25c28c64e3c4bfc771d0c",
  "v2/legacyExtensions/builtin": "83b58763cef6f57f4c6c76a35ad482f678b498bca96f7e4a78dfe5f6d708f532",
  "v2/legacyExtensions/custom": "a64a0f507f5054db6e9b5d0ffc5542606cae6c88a8573140feba50ee7fa63765",
  "v2/legacyExtensions/rec2020": "3d08a978d5c2fbde1527494c1258d94ef40183c97583044a33de8627c9c50c41",
  "v2/sceneLuma/builtin": "623951dc66ef06fe6dcb818c668eefe7bf153f42487ee3ed66900fd7a38f6c90",
  "v2/sceneLuma/custom": "193c710201471e0a861b131ed45992cf0860c598c59735b10bab9c139de21f5b",
  "v2/sceneLuma/rec2020": "df68ec1cdb1ea1a341426e8832d3ca1de87f355f4c85885e0c111b7fc32ef28a",
  "v2/spaced/builtin": "4793681312b7953835b09aa76b463d670fdeab8ff66c3a69319a7d1873bd430d",
  "v2/spaced/custom": "fc6e0c7febc15ce5c6f0ece3f3809bbe2bdadc425ca914ffce8d4f06fc7e4dbd",
  "v2/spaced/rec2020": "3e08a5477078b9cee5359d4f6fa0f1b47368d511ac1c404f670687d2c9068b51",
  "v2/splits/builtin": "054fc1aca100d806afbc2983723fe64daff9f7c8778fb7ced4ceaba7c524161d",
  "v2/splits/custom": "a2d468240523a0b0dd5428246ff8e39fc45fcd0cc990f6a89611b52cf10da12b",
  "v2/splits/rec2020": "e0e2723b941262d75d62a9347c8914765f5cafa98653be128a80280492ee2f0e",
  "v3/builtin/builtin": "a6455cd9e9ce112e0709d0288ce5147378db9b864686ba8c8a9f47b8374a6d20",
  "v3/builtin/custom": "9b05379313638da04a721b534d103d0d0b0394c0b68bdd2e51e2ba705e7c3172",
  "v3/builtin/rec2020": "4560639ca9e67a02c2d5bb7d815c24923a05e30fe96230e32864464ff540adf9",
  "v3/layered/builtin": "a262cac6b76982d3ab6e0b476aa155525a390b351c6ebf6cc3cd6632534353c6",
  "v3/layered/custom": "86fe80079f6c9f1df9b31015cbafff18faa45f624de12279fc74c89c6a655900",
  "v3/layered/rec2020": "5b26e00bf04f5e912c3b994ce2e2c67b1391215c025e32aa5b54c5fb11ad094d",
  "v3/legacyExtensions/builtin": "80e1d922f70da5c9bfb433eb98e93c8a66794b1ccda043ecd9c458931305c9b6",
  "v3/legacyExtensions/custom": "941b93ecc8eea9ee85de1f4b256dd589824c2e11c15eef3e9587cbaf1bfcb728",
  "v3/legacyExtensions/rec2020": "59f0393376837f2a5534aee6d36e65dd96566004d3430bc56799497d010c0dbb",
  "v3/sceneLuma/builtin": "f91e2e3c83bc2280c1f2605a40b90b777bccab2b8a9d960a13f1b3dac4929822",
  "v3/sceneLuma/custom": "b06544f14652a2966f4e900b835296944ab6a1e1da59c0e4efcc09d0fe397025",
  "v3/sceneLuma/rec2020": "95cbbee9e9ac198f8b318da3ad49307fed145b0acf87763d6194d04218e0374b",
  "v3/spaced/builtin": "3ad62ce36137c5661ef97057b83e711c7c9726882ecbd7efe364725218271be2",
  "v3/spaced/custom": "82fc9ba3676f2b7917fd9c6ad32325adc139e167208b762c9750e350f5d05ca0",
  "v3/spaced/rec2020": "16ea40693db6f36cfbf0f56f9629a2ea14c83ccff8ca091bb7bbf642c6fdf3d3",
  "v3/splits/builtin": "dc3e564f67905dd78548b36fc7bc9b90db6d79cd886a24db357dbeeb4743976e",
  "v3/splits/custom": "c76441d0024e8282e0e0923e45e0a9b29d51801b168ff87745cf044afeb5384c",
  "v3/splits/rec2020": "276ff2ffd778f2156290c6fc09c042590d1cfcc1edde298a3ee63d23e4f78f56",
};
