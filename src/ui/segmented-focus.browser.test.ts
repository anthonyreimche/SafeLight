// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A segmented control clips to its rounded corners, so a focus ring around one
// of its options is cut off on every side (#425). Its ring is drawn inside the
// option, in the option's text colour, which shows on the picked fill too.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import appCss from "../index.css?raw";

let style: HTMLStyleElement;
let host: HTMLDivElement;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = `:root { --color-text-primary: rgb(240, 240, 240); }${appCss.replace(/^@import[^;]*;$/gm, "")}`;
  document.head.appendChild(style);
  host = document.createElement("div");
  host.innerHTML = `<div class="sl-segmented"><button style="color: rgb(10, 20, 30)">Fit</button></div>`;
  document.body.appendChild(host);
});

afterEach(() => {
  style.remove();
  host.remove();
  document.documentElement.classList.remove("sl-focus-ring");
});

function focusedOption(): CSSStyleDeclaration {
  const option = host.querySelector("button")!;
  option.focus({ focusVisible: true } as FocusOptions);
  return getComputedStyle(option);
}

describe("a segmented control's focus ring", () => {
  it.each([
    ["by default", false],
    ["with the strong focus indicator", true],
  ])("is drawn whole inside the option %s", (_, strong) => {
    document.documentElement.classList.toggle("sl-focus-ring", strong);
    const s = focusedOption();
    expect(s.outlineStyle).toBe("solid");
    expect(s.outlineColor).toBe("rgb(10, 20, 30)");
    expect(parseFloat(s.outlineOffset)).toBeLessThanOrEqual(-parseFloat(s.outlineWidth));
  });
});
