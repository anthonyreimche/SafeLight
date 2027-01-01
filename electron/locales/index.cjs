// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The main process's words in each language Safelight comes with. Named one by one,
// as `slu` bundles them. A translation sent in writes this file with a line for its
// language (build-scripts/translation-request.mjs).

module.exports = {
  en: require("./en.json"),
  fr: require("./fr.json"),
  de: require("./de.json"),
  "zh-Hans": require("./zh-Hans.json"),
  "zh-Hant": require("./zh-Hant.json"),
};
