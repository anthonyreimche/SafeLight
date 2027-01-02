// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Bundles src/i18n/translation-rules.ts as site/translation-rules.js, one plain
// script that the Translate page loads and the translations workflow imports. It is
// kept in the repository because the website has no build step.
//
//   npm run build:translation-rules

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const ENTRY = fileURLToPath(new URL("../src/i18n/translation-rules.ts", import.meta.url));
export const RULES = fileURLToPath(new URL("../site/translation-rules.js", import.meta.url));

/** The bundle, as RULES should hold it. */
export async function bundledRules() {
  const notice = readFileSync(ENTRY, "utf8").replace(/\r\n/g, "\n").split("\n\n", 1)[0];
  const [{ output }] = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    build: {
      write: false,
      minify: false,
      target: "es2022",
      lib: { entry: ENTRY, formats: ["iife"], name: "unused", fileName: "translation-rules" },
    },
  });
  return `${notice}\n\n// Written by build-scripts/translation-rules.mjs from src/i18n. Don't edit it by hand.\n${output[0].code.replace(/\r\n/g, "\n")}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(RULES, await bundledRules());
