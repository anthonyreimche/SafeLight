// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The View menu lists panels by their own titles. A panel whose title isn't its
// extension's name names that extension beside it and on hover, so someone
// looking for what they installed still finds it.

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { registerPanel, useRegistry } from "@/extensions/registry";
import { setExtensionName } from "@/extensions/param-registry";
import { closePalette, usePaletteStore } from "@/palette/palette-store";
import { ViewMenu } from "./ViewMenu";

const Body = () => null;

beforeEach(() => useRegistry.setState({ panels: {}, themes: {} }));

describe("View menu panels", () => {
  it("lists an extension's only panel by its own title, naming the extension in its tooltip", async () => {
    setExtensionName("gmic", "G'MIC");
    setExtensionName("glow", "Glow");
    registerPanel("gmic", { id: "gmic.vignette", title: "Vignette", component: Body });
    registerPanel("glow", { id: "glow.panel", title: "Glow", component: Body });
    render(<ViewMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: "View" }));
    const vignette = screen.getByRole("menuitemcheckbox", { name: "Vignette" });
    expect(vignette.getAttribute("title")).toBe("Vignette · from G'MIC");
    expect(screen.getByRole("menuitemcheckbox", { name: "Glow" }).hasAttribute("title")).toBe(false);
  });

  it("names the extension beside a panel titled otherwise, so several from one extension read as a set (#376)", async () => {
    setExtensionName("gmic", "G'MIC");
    setExtensionName("glow", "Glow");
    registerPanel("gmic", { id: "gmic.dream", title: "Dream Smoothing", component: Body });
    registerPanel("glow", { id: "glow.panel", title: "Glow", component: Body });
    render(<ViewMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: "View" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "Dream Smoothing" }).textContent).toContain("G'MIC");
    expect(screen.getByRole("menuitemcheckbox", { name: "Glow" }).textContent).toBe("Glow");
  });
});

describe("the command palette", () => {
  it("opens from the menu, which shows its shortcuts", async () => {
    render(<ViewMenu />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "View" }));
    expect(screen.getByRole("menuitem", { name: /^Command palette/ }).textContent).toContain("Ctrl+Shift+P");
    await user.click(screen.getByRole("menuitem", { name: /^Go to a folder or photo/ }));
    expect(usePaletteStore.getState().open).toBe("places");
    expect(screen.queryByRole("menu")).toBeNull();
    closePalette();
  });
});
