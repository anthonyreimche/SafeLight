import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useUserLayouts } from "@/extensions/dock";
import { updateSettings } from "@/state/settings-store";
import type { ExtensionManifest, LockedExtension } from "@/extensions/types";
import { WorkspaceLockEditor } from "./WorkspaceLockEditor";

vi.mock("@/extensions/trust", async (orig) => ({
  ...(await orig<typeof import("@/extensions/trust")>()),
  useTrust: <T,>(select: (s: { list: unknown }) => T) => select({ list: {} }),
  bannedReasonIn: (_list: unknown, repo: string | null) => (repo === "evil/banned" ? "malware" : null),
}));

const ID = "user.cull";
const SHA = "e".repeat(64);
const entry = (name: string, version: string, over: Partial<LockedExtension> = {}): LockedExtension => ({
  version,
  repo: "acme/x",
  sha256: SHA,
  from: "release",
  name,
  kind: "pixels",
  ...over,
});

function seed(lock: unknown) {
  useUserLayouts.setState({ layouts: { [ID]: { id: ID, name: "Cull", modules: {}, lock } as never } });
}

beforeEach(() => {
  localStorage.clear();
  updateSettings({ workspaceLockScope: "pixels" });
  const installed: Partial<ExtensionManifest>[] = [
    { id: "acme.film", version: "2.0.0" },
    { id: "acme.grain", version: "0.9.2" },
    { id: "acme.panel", version: "3.0.0" },
  ];
  window.safelightNative = { plugins: { list: async () => installed } } as unknown as typeof window.safelightNative;
});

afterEach(() => {
  delete (window as { safelightNative?: unknown }).safelightNative;
  useUserLayouts.setState({ layouts: {} });
});

describe("WorkspaceLockEditor", () => {
  it("shows only the mode while Off, and switches it", async () => {
    seed(undefined);
    render(<WorkspaceLockEditor layoutId={ID} />);
    expect(screen.getByRole("button", { name: "Off" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("list")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Record" }));
    expect(useUserLayouts.getState().layouts[ID].lock?.mode).toBe("record");
    expect(screen.getByText("None recorded.").getAttribute("title")).toMatch(/update this workspace/);
  });

  it("explains each recorded version as it stands here", async () => {
    seed({
      mode: "lock",
      extensions: {
        "acme.film": entry("Film Look", "1.4.0"),
        "acme.grain": entry("Grain", "0.9.2"),
        "acme.new": entry("New Thing", "1.0.0"),
        "acme.panel": entry("Panel", "2.0.0", { kind: "interface" }),
        "acme.future": entry("Future", "5.0.0", { minAppVersion: "9.0.0" }),
        "acme.dev": entry("Dev Tool", "0.1.0", { from: "dev", repo: null, sha256: null }),
        "acme.banned": entry("Banned", "1.0.0", { repo: "evil/banned" }),
      },
    });
    render(<WorkspaceLockEditor layoutId={ID} />);
    await act(async () => {});
    const row = (name: string) => screen.getByText(name).closest("[role=listitem]")!;
    expect(row("Film Look").textContent).toContain("you have 2.0.0");
    expect(row("Film Look").getAttribute("title")).toBe("Opening this workspace uses 1.4.0 in place of 2.0.0 while it is open");
    expect(row("Grain").textContent).toContain("installed");
    expect(row("New Thing").textContent).toContain("not installed");
    expect(row("Panel").textContent).toContain("not kept");
    expect(row("Future").getAttribute("title")).toBe("Needs Safelight 9.0.0 or newer.");
    expect(row("Future").textContent).toContain("needs Safelight 9.0.0");
    expect(row("Banned").textContent).toContain("blocked");
    expect(row("Banned").getAttribute("title")).toBe("Blocked by Safelight: malware.");
    expect(row("Dev Tool").textContent).toContain("can't be used");
    expect(screen.getByRole("button", { name: "Lock" }).getAttribute("title")).toMatch(/Edits made meanwhile/);
  });
});
