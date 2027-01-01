// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { expect, it } from "vitest";
import { narrowCodes } from "./frame-codes";

it("narrows every 16-bit code to the nearest 8-bit one", () => {
  const codes = Uint16Array.from({ length: 65536 }, (_, code) => code);
  const wrong = [...narrowCodes(codes)].filter((byte, code) => byte !== Math.round(code / 257));
  expect(wrong).toEqual([]);
});
