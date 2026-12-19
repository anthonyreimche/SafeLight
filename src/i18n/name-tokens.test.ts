// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extensions' token palettes show core's group names and labels in the app's
// language, and every token core adds gets a translation.

import { describe, expect, it } from "vitest";
import { NAME_TOKENS } from "@/catalog/naming";
import { CATALOGUES } from "./catalogue";
import { translateWith } from "./lookup";
import { NAME_TOKEN_GROUP_KEYS, NAME_TOKEN_LABEL_KEYS, nameTokensIn } from "./name-tokens";

describe("name tokens", () => {
  it("has a key for every group and token, whose English is the one core uses", () => {
    for (const g of NAME_TOKENS) {
      expect(CATALOGUES.en[NAME_TOKEN_GROUP_KEYS[g.group]], g.group).toBe(g.group);
      for (const token of g.tokens) expect(CATALOGUES.en[NAME_TOKEN_LABEL_KEYS[token.insert]], token.insert).toBe(token.label);
    }
  });

  it("come translated, keeping what each token inserts and its sample", () => {
    const french = nameTokensIn((key, values) => translateWith(CATALOGUES, ["fr", "en"], key, values));
    expect(french.map((g) => g.group)).toEqual(["Nom", "Date de prise de vue", "Appareil et EXIF"]);
    const original = french[0].tokens[0];
    expect(original).toEqual({ insert: "{name}", label: "Nom d'origine", sample: "IMG_1234" });
  });
});
