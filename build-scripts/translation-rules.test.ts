// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// site/translation-rules.js is what src/i18n gives when it is bundled now, so the
// website and the translations workflow judge a file as the app does.

import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { TranslationRules } from "../src/i18n/translation-rules";
import "../src/i18n/translation-rules";
import { bundledRules, RULES } from "./translation-rules.mjs";

test("the bundled rules are the app's", async () => {
  const kept = readFileSync(RULES, "utf8").replace(/\r\n/g, "\n");
  expect(kept === (await bundledRules()), "Run npm run build:translation-rules.").toBe(true);
}, 30_000);

test("they know every area of texts", () => {
  const { SafelightTranslationRules } = globalThis as unknown as { SafelightTranslationRules: TranslationRules };
  const areas = readdirSync(new URL("../src/i18n/locales/", import.meta.url)).sort();
  expect([...SafelightTranslationRules.AREAS].sort()).toEqual(areas);
});
