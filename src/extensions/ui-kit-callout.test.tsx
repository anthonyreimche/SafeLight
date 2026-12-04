// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ui.Callout: a short note inside a panel, set off by a bar in its tone's
// colour. The text is core's 11px secondary text, which Larger text grows
// through index.css's text-[11px] rule, and stays selectable so an error can
// be copied.

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Callout, uiKit } from "./ui-kit";
import type { CalloutProps } from "./api/components";
import type { NoticeTone } from "@/state/notification-store";

function calloutOf(props: Omit<CalloutProps, "children">): HTMLElement {
  const { container } = render(<Callout {...props}>Names overlap</Callout>);
  return container.firstElementChild as HTMLElement;
}

function borderColours(el: HTMLElement): string[] {
  return [...el.classList].filter((c) => /^border-(?!l-)/.test(c));
}

describe("ui.Callout", () => {
  it("is in the kit", () => {
    expect(uiKit.Callout).toBe(Callout);
  });

  it("is a block with a 2px left bar and core's 11px secondary text", () => {
    const el = calloutOf({ tone: "info" });
    expect(el.tagName).toBe("DIV");
    expect(el.textContent).toBe("Names overlap");
    expect([...el.classList]).toEqual(
      expect.arrayContaining(["sl-callout", "border-l-2", "pl-2", "text-[11px]", "leading-normal", "text-text-secondary"]),
    );
    expect([...el.classList].filter((c) => /^text-\[\d+px\]$/.test(c))).toEqual(["text-[11px]"]);
  });

  it.each<[NoticeTone, string]>([
    ["info", "border-slider-fill"],
    ["success", "border-label-green"],
    ["warning", "border-warning"],
    ["error", "border-danger"],
  ])("tone %s draws its bar from the theme (%s)", (tone, cls) => {
    const el = calloutOf({ tone });
    expect(borderColours(el)).toEqual([cls]);
    expect(el.getAttribute("data-tone")).toBe(tone);
  });

  it("defaults to the info tone", () => {
    const el = calloutOf({});
    expect(borderColours(el)).toEqual(["border-slider-fill"]);
    expect(el.getAttribute("data-tone")).toBe("info");
  });

  it("keeps its text selectable inside an unselectable panel", () => {
    expect([...calloutOf({ tone: "error" }).classList]).toContain("select-text");
  });

  it("passes role through", () => {
    render(
      <Callout tone="error" role="alert">
        Template produces duplicate names
      </Callout>,
    );
    expect(screen.getByRole("alert").textContent).toBe("Template produces duplicate names");
  });

  it("adds no role without one", () => {
    expect(calloutOf({ tone: "warning" }).hasAttribute("role")).toBe(false);
  });
});
