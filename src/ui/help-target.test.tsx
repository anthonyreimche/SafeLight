import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionManifest } from "@/extensions/types";
import type { RegisteredPanel } from "@/extensions/registry";
import { rememberSource, forgetSource } from "@/extensions/sources";
import { OFFICIAL_EXTENSIONS } from "@/extensions/official-extensions";
import { USER_GUIDE_URL, helpUrlFor, openHelp, trackPointer } from "./help-target";

const panel = (extensionId: string, help?: string): RegisteredPanel => ({
  id: "p",
  title: "P",
  component: () => null,
  extensionId,
  help,
});

function dockPanel(id: string): HTMLElement {
  const outer = document.createElement("div");
  outer.dataset.dockPanel = id;
  const inner = document.createElement("button");
  outer.append(inner);
  document.body.append(outer);
  return inner;
}

afterEach(() => {
  document.body.innerHTML = "";
  forgetSource("acme.tool");
  vi.restoreAllMocks();
});

describe("helpUrlFor", () => {
  it("opens the user guide when the pointer is over no panel", () => {
    expect(helpUrlFor(document.body, {})).toBe(USER_GUIDE_URL);
    expect(helpUrlFor(null, {})).toBe(USER_GUIDE_URL);
  });

  it("uses the help page a panel declares", () => {
    const inner = dockPanel("acme.panel");
    const url = "https://acme.example/help/panel";
    expect(helpUrlFor(inner, { "acme.panel": panel("acme.tool", url) })).toBe(url);
  });

  it("ignores a declared page that is not an http(s) link", () => {
    const inner = dockPanel("acme.panel");
    expect(helpUrlFor(inner, { "acme.panel": panel("acme.tool", "javascript:alert(1)") })).toBe(USER_GUIDE_URL);
  });

  it("falls back to the README of the repository the extension came from", () => {
    rememberSource("acme.tool", "Acme/Tool");
    const inner = dockPanel("acme.panel");
    const manifest = { id: "acme.tool" } as ExtensionManifest;
    expect(helpUrlFor(inner, { "acme.panel": panel("acme.tool") }, [manifest])).toBe("https://github.com/acme/tool#readme");
  });

  it("reads the repository a dev-folder or imported extension declares", () => {
    const inner = dockPanel("acme.panel");
    const manifest = { id: "acme.tool", repository: "Acme/Dev-Tool" } as ExtensionManifest;
    expect(helpUrlFor(inner, { "acme.panel": panel("acme.tool") }, [manifest])).toBe(
      "https://github.com/acme/dev-tool#readme",
    );
  });

  it("opens an official extension's own repository, not an older name its manifest still gives", () => {
    const row = OFFICIAL_EXTENSIONS.find((e) => e.aliases?.length);
    if (!row?.aliases) throw new Error("the official list has no extension with an alias");
    const inner = dockPanel("official.panel");
    const manifest = { id: row.id, repository: row.aliases[0] } as ExtensionManifest;
    expect(helpUrlFor(inner, { "official.panel": panel(row.id) }, [manifest])).toBe(
      `https://github.com/${row.repo.toLowerCase()}#readme`,
    );
  });

  it("falls back to the user guide for a panel with no declared help and no known repository", () => {
    const inner = dockPanel("acme.panel");
    expect(helpUrlFor(inner, { "acme.panel": panel("acme.tool") })).toBe(USER_GUIDE_URL);
  });
});

describe("openHelp", () => {
  it("opens the help for the element last under the pointer", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const stop = trackPointer();
    const inner = dockPanel("acme.panel");
    inner.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    await openHelp({ "acme.panel": panel("acme.tool", "https://acme.example/h") });
    expect(open).toHaveBeenCalledWith("https://acme.example/h", "_blank", "noopener,noreferrer");
    stop();
  });
});
