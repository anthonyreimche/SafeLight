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
//
// Edited again on 2026-12-18, the 18 v3 hashes only (#396 path components):
// Masking's line 3 declares uPathPts and the pathPoint helper, and
// compCoverage covers a type 6 component inside its closed outline, feathered
// across it (mask-path.webgl.test.ts). Existing edits hold no paths and draw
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
  "v3/builtin/builtin": "210b7832db7cf1a99c5186e51dbfaa90752dce8ac04e48b2f14f092e4e647821",
  "v3/builtin/custom": "b9bf6a190a0759a71845c0bd6444483888e1acb26833f25c0b93059c5bbafcc2",
  "v3/builtin/rec2020": "88c5535a1b10b8f1c0a6ebd76d4bf5c5fccaab44151011e0bf3c12363ad754dc",
  "v3/layered/builtin": "8b852db30a6a14b9ef126f1baf603a517cf506b86686dd0f0a2f2d1337a0e300",
  "v3/layered/custom": "562db0da28eb19365f71e4217e20ea1c2574c883a4c944fd0baff00f5da69e24",
  "v3/layered/rec2020": "c7f82ee8be9f2feca18d3d43173643f6dc91753b107c1bd53f95877acfa1adbd",
  "v3/legacyExtensions/builtin": "9c76335696e1dfa24975118a6d7aa694e8b96545c3a1fe182fe97a3fc5bb584f",
  "v3/legacyExtensions/custom": "c65f20fa4c72665304032c69f9c407e867b4e8619dd34c95ac7b33105c2cf4bc",
  "v3/legacyExtensions/rec2020": "79985e1061124a09910dd3196ba565231706febe5c5b11c01c1d7f8d42474f7d",
  "v3/sceneLuma/builtin": "71535e73dfed22c926dab3887a46e70ad531f6699af00c0aeb6c268398e02c35",
  "v3/sceneLuma/custom": "ada5b72787fc81e3d2f2bdc341d5a463804e4818e20928bc45eec88310e41f26",
  "v3/sceneLuma/rec2020": "f571d4b28bd5dc68424881ad46f957042de2dcfb10442854efb90d6d2ac3cdcf",
  "v3/spaced/builtin": "3d91f2854df3bfa2aae21dcd5bc71abfd5134215618a6c97df3e200c31d40411",
  "v3/spaced/custom": "6d95f0da4901fc7047bcbda8d103c68341a0c276a44a9d660f9748c9451df600",
  "v3/spaced/rec2020": "e0e952ee71ad83c164ec59c8c115f1d66707963028c29f8b8a577cc0c0ed8891",
  "v3/splits/builtin": "2fa01f9ef7912fe701e81c26b36d0bbe38058da0734bbb023b6f88faf4be05d5",
  "v3/splits/custom": "b38cc0f06bc171d36cb3bba939ad7fee45b428722811c19908a670b1d323eba3",
  "v3/splits/rec2020": "7569a371ee3b79c4c0107cd2e2e8b62d48b4a079dddff5f20e16106bea9bab69",
};
