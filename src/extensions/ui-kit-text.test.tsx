// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Small type for extensions. Larger text and Lowercase headings reach core's
// text through the text-[9px]/[10px]/[11px] and .uppercase rules in index.css;
// ui.Text renders those classes, and the size and heading tokens carry the same
// values for extensions that style their own markup.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Text, tokens, uiKit } from "./ui-kit";
import type { TextProps, TextSize, TextTone, UITokens } from "./api/components";

const css = readFileSync(path.resolve(__dirname, "../index.css"), "utf-8");

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} block`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

function classesOf(props: Omit<TextProps, "children">): string[] {
  const { container } = render(<Text {...props}>Ready</Text>);
  return [...(container.firstElementChild as HTMLElement).classList];
}

describe("ui.Text", () => {
  it("is in the kit", () => {
    expect(uiKit.Text).toBe(Text);
  });

  it("defaults to core's 11px primary text", () => {
    const { container } = render(<Text>Ready</Text>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.tagName).toBe("SPAN");
    expect(el.textContent).toBe("Ready");
    expect([...el.classList]).toEqual(expect.arrayContaining(["text-[11px]", "text-text-primary"]));
  });

  it.each<[TextSize, string]>([
    ["2xs", "text-[9px]"],
    ["xs", "text-[10px]"],
    ["sm", "text-[11px]"],
  ])("size %s uses the %s class Larger text grows", (size, cls) => {
    const classes = classesOf({ size });
    expect(classes).toContain(cls);
    expect(classes.filter((c) => /^text-\[\d+px\]$/.test(c))).toEqual([cls]);
  });

  it.each<[TextTone, string]>([
    ["primary", "text-text-primary"],
    ["secondary", "text-text-secondary"],
    ["muted", "text-text-muted"],
    ["danger", "text-danger"],
    ["warning", "text-warning"],
    ["success", "text-label-green"],
  ])("tone %s takes its colour from the theme (%s)", (tone, cls) => {
    expect(classesOf({ tone })).toContain(cls);
  });

  it("mono uses the code font, as TextArea's mono does", () => {
    expect(classesOf({ mono: true })).toContain("font-code");
    expect(classesOf({})).not.toContain("font-code");
  });

  it("truncate keeps one line with an ellipsis and can shrink in a row", () => {
    expect(classesOf({ truncate: true })).toEqual(expect.arrayContaining(["block", "min-w-0", "truncate"]));
    expect(classesOf({})).not.toContain("truncate");
  });

  it("selectable turns selection back on inside an unselectable container", () => {
    expect(classesOf({ selectable: true })).toContain("select-text");
    expect(classesOf({})).not.toContain("select-text");
  });

  it("passes role and title through", () => {
    render(
      <Text role="alert" title="The folder is read-only">
        Can't save
      </Text>,
    );
    expect(screen.getByRole("alert").getAttribute("title")).toBe("The folder is read-only");
  });

  it("adds no role or title without them", () => {
    const { container } = render(<Text>Ready</Text>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.hasAttribute("title")).toBe(false);
  });
});

describe("text tokens", () => {
  it("name the size and heading variables", () => {
    const expected: Pick<UITokens, "text2xs" | "textXs" | "textSm" | "headingCase" | "headingTracking"> = {
      text2xs: "var(--sl-text-2xs)",
      textXs: "var(--sl-text-xs)",
      textSm: "var(--sl-text-sm)",
      headingCase: "var(--sl-heading-case)",
      headingTracking: "var(--sl-heading-tracking)",
    };
    expect(tokens).toMatchObject(expected);
  });

  it("default to core's sizes and its uppercase, widely tracked headings", () => {
    const root = block(":root");
    expect(root).toMatch(/--sl-text-2xs:\s*9px;/);
    expect(root).toMatch(/--sl-text-xs:\s*10px;/);
    expect(root).toMatch(/--sl-text-sm:\s*11px;/);
    expect(root).toMatch(/--sl-heading-case:\s*uppercase;/);
    expect(root).toMatch(/--sl-heading-tracking:\s*0\.1em;/);
  });

  it("grow and drop the capitals and tracking under Larger text", () => {
    const larger = block("html.sl-larger-text");
    expect(larger).toMatch(/--sl-text-2xs:\s*11px;/);
    expect(larger).toMatch(/--sl-text-xs:\s*12px;/);
    expect(larger).toMatch(/--sl-text-sm:\s*13px;/);
    expect(larger).toMatch(/--sl-heading-case:\s*none;/);
    expect(larger).toMatch(/--sl-heading-tracking:\s*normal;/);
  });

  it("turn headings to Title Case under Lowercase headings, winning over Larger text", () => {
    expect(block("html.sl-title-headings")).toMatch(/--sl-heading-case:\s*capitalize;/);
    expect(css.indexOf("html.sl-title-headings {")).toBeGreaterThan(css.indexOf("html.sl-larger-text {"));
  });

  it("feed core's own Larger text rules, so the two can't drift apart", () => {
    expect(block("html.sl-larger-text .text-\\[9px\\]")).toMatch(/font-size:\s*var\(--sl-text-2xs\) !important;/);
    expect(block("html.sl-larger-text .text-\\[10px\\]")).toMatch(/font-size:\s*var\(--sl-text-xs\) !important;/);
    expect(block("html.sl-larger-text .text-\\[11px\\]")).toMatch(/font-size:\s*var\(--sl-text-sm\) !important;/);
  });

  it("leave Tailwind's own --text-* sizes alone", () => {
    expect(css).not.toMatch(/(^|[\s;{])--text-(2xs|xs|sm):/);
  });
});
