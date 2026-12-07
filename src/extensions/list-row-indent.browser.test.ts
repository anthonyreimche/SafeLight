// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A nested ListRow, drawn with the app's real stylesheet: one level in, its
// label starts where its parent's label does, whatever leading swatch or icon
// the parent has, as every row's leading sits in one shared slot.

import "@/index.css";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement as h, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { List, ListRow } from "./ui-kit";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  host.style.width = "260px";
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  host.remove();
});

const box = (size: number, testId?: string) =>
  h("span", { "data-testid": testId, style: { display: "block", width: size, height: size, flexShrink: 0 } });

/** Where a row's label text starts, in px from the list's left edge. */
function labelStart(name: string): number {
  const label = [...host.querySelectorAll("span")].find((s) => s.textContent === name && s.children.length === 0);
  if (!label) throw new Error(`no label ${name}`);
  return label.getBoundingClientRect().left - host.getBoundingClientRect().left;
}

function draw(leading: ReactNode, childLeading?: ReactNode): void {
  flushSync(() =>
    root.render(
      h(List, null, h(ListRow, { label: "Parent", leading }), h(ListRow, { label: "Child", indent: 1, leading: childLeading })),
    ),
  );
}

describe("a nested ListRow", () => {
  for (const [name, size] of [
    ["a colour dot", 8],
    ["a 12 px icon", 12],
  ] as const) {
    it(`starts its label under its parent's label, the parent leading with ${name}`, () => {
      draw(box(size));
      expect(labelStart("Child")).toBe(labelStart("Parent"));
    });

    it(`puts its own leading's slot under its parent's label, the parent leading with ${name}`, () => {
      draw(box(size), box(8, "child-dot"));
      const slot = host.querySelector('[data-testid="child-dot"]')?.parentElement;
      if (!slot) throw new Error("no leading");
      expect(slot.getBoundingClientRect().left - host.getBoundingClientRect().left).toBe(labelStart("Parent"));
    });
  }

  it("lines up labels of rows whose leading icons differ in size", () => {
    flushSync(() =>
      root.render(h(List, null, h(ListRow, { label: "Dot", leading: box(8) }), h(ListRow, { label: "Icon", leading: box(12) }))),
    );
    expect(labelStart("Dot")).toBe(labelStart("Icon"));
  });
});
