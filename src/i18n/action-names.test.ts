// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { KEY_ACTIONS } from "@/state/keybindings-store";
import { actionName } from "./action-names";
import { isCoreKey, tEnglish } from "./index";

describe("the names of Safelight's own actions", () => {
  it("are in the catalogue, in English as they are declared", () => {
    expect(KEY_ACTIONS.filter((a) => !isCoreKey(`action.${a.id}`)).map((a) => a.id)).toEqual([]);
    expect(KEY_ACTIONS.filter((a) => actionName(a, tEnglish) !== a.label).map((a) => a.id)).toEqual([]);
  });
});
