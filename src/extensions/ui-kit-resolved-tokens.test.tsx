// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A canvas can't read `var(--…)`, so api.ui hands extensions the tokens as the
// browser computes them, and a hook that re-renders once a theme or an
// accessibility preference has rewritten the root's variables. Real Chromium
// resolution (chained variables, relative colours, canvas acceptance) is in
// src/ui/resolve-css-vars.browser.test.ts.

import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { resolveTokens, tokens, uiKit, useResolvedTokens } from "./ui-kit";
import type { ResolvedTokens, UIKit } from "./api/components";
import { registerTheme, unregisterExtension } from "./registry";
import { DEFAULT_THEME, applyTheme, useThemeStore } from "./themes";

const OWNER = "test.resolved-tokens";
const root = document.documentElement;
const settle = () => act(async () => {
  await Promise.resolve();
});

afterEach(() => {
  unregisterExtension(OWNER);
  useThemeStore.setState({ activeId: DEFAULT_THEME });
  for (const name of ["--color-accent", "--color-label-red", "--sl-ui-scale"]) root.style.removeProperty(name);
});

describe("resolved tokens", () => {
  it("are on api.ui", () => {
    const kit: Pick<UIKit, "resolveTokens" | "useResolvedTokens"> = uiKit;
    expect(kit.resolveTokens).toBe(resolveTokens);
    expect(kit.useResolvedTokens).toBe(useResolvedTokens);
  });

  it("cover every token and the interface font", () => {
    const resolved: ResolvedTokens = resolveTokens();
    expect(Object.keys(resolved).sort()).toEqual([...Object.keys(tokens), "fontFamily"].sort());
    for (const value of Object.values(resolved)) expect(typeof value).toBe("string");
  });

  it("give a colour as the browser computes it, not as a var()", () => {
    root.style.setProperty("--color-accent", "#123456");
    expect(resolveTokens().accent).toBe("rgb(18, 52, 86)");
  });

  it("read the variables in force on the element they're given", () => {
    root.style.setProperty("--color-accent", "#123456");
    const panel = document.createElement("div");
    panel.style.setProperty("--color-accent", "#ff0000");
    document.body.appendChild(panel);
    expect(resolveTokens(panel).accent).toBe("rgb(255, 0, 0)");
    panel.remove();
  });

  it("leave nothing behind in the document", () => {
    const before = document.body.childElementCount;
    resolveTokens();
    expect(document.body.childElementCount).toBe(before);
  });
});

describe("useResolvedTokens", () => {
  function Accent({ onRender }: { onRender?: (t: ResolvedTokens) => void }) {
    const t = useResolvedTokens();
    onRender?.(t);
    return <span data-testid="accent">{t.accent}</span>;
  }

  it("re-renders once a theme has written its variables", async () => {
    registerTheme(OWNER, { id: "test.dusk", name: "Dusk", vars: { "--color-accent": "#102030" } });
    render(<Accent />);
    act(() => applyTheme("test.dusk"));
    await settle();
    expect(screen.getByTestId("accent").textContent).toBe("rgb(16, 32, 48)");
  });

  it("re-renders when a root variable changes without a theme change", async () => {
    render(<Accent />);
    root.style.setProperty("--color-accent", "#ff0000");
    await settle();
    expect(screen.getByTestId("accent").textContent).toBe("rgb(255, 0, 0)");
  });

  it("keeps the same object while nothing it resolves changes", async () => {
    const seen: ResolvedTokens[] = [];
    render(<Accent onRender={(t) => seen.push(t)} />);
    const renders = seen.length;
    root.style.setProperty("--sl-ui-scale", "1.25");
    root.classList.add("sl-test-unrelated");
    await settle();
    root.classList.remove("sl-test-unrelated");
    expect(seen.length).toBe(renders);
    expect(new Set(seen).size).toBe(1);
  });

  it("shares one value between components", async () => {
    const seen: ResolvedTokens[] = [];
    render(
      <>
        <Accent onRender={(t) => seen.push(t)} />
        <Accent onRender={(t) => seen.push(t)} />
      </>,
    );
    root.style.setProperty("--color-accent", "#00ff00");
    await settle();
    const last = seen.slice(-2);
    expect(last[0]).toBe(last[1]);
    expect(last[0].accent).toBe("rgb(0, 255, 0)");
  });
});
