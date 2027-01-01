// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What extensions can add to the welcome screen: something behind the cards, and
// a button in its header. With neither, it is the same screen as without them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const recents = vi.hoisted(() => ({ list: [] as { id: string; name: string; path: string; handle: null; openedAt: number; cover: null }[] }));
vi.mock("@/project/recent", () => ({
  listRecentProjects: async () => recents.list,
  removeRecentProject: async () => {},
}));

import { registerSlot, unregisterExtension } from "@/extensions/registry";
import type { WelcomeStage } from "@/extensions/types";
import { useProjectStore } from "@/project/project-store";
import { useWelcomeStage } from "./stage-context";
import { resetSetupForTests, useSetupStore } from "./setup/setup-store";
import { WelcomeView } from "./WelcomeView";

const EXT = "acme.welcome";
const rome = { id: "/p/rome", name: "Rome", path: "/p/rome", handle: null, openedAt: 0, cover: null };
let stage: WelcomeStage | null;

function Snow() {
  stage = useWelcomeStage();
  return <p>snow</p>;
}
const addBackground = (component = Snow) => act(() => registerSlot(EXT, { id: `${EXT}.snow`, slot: "welcome-background", component }));
const addButton = () =>
  act(() => registerSlot(EXT, { id: `${EXT}.button`, slot: "welcome-toolbar", component: () => <button>Animation</button> }));
const openRecentBefore = useProjectStore.getState().openRecent;

beforeEach(() => {
  localStorage.clear();
  resetSetupForTests();
  recents.list = [rome];
  stage = null;
  useProjectStore.setState({ openRecent: vi.fn(async () => {}) });
});
afterEach(() => {
  act(() => unregisterExtension(EXT));
  cleanup();
  vi.unstubAllGlobals();
  useProjectStore.setState({ openRecent: openRecentBefore });
});

describe("with nothing in the welcome slots", () => {
  it("is the screen it always was, before and after an extension was there", async () => {
    const { container } = render(<WelcomeView />);
    await screen.findByText("Rome");
    const before = container.innerHTML;
    expect(before).not.toContain("data-welcome-card");
    expect(container.firstElementChild?.className).not.toContain("relative");
    addBackground();
    expect(container.innerHTML).not.toBe(before);
    act(() => unregisterExtension(EXT));
    expect(container.innerHTML).toBe(before);
  });
});

describe("welcome-background", () => {
  it("is drawn first, out of reach of the pointer and of screen readers, with the stage", async () => {
    const { container } = render(<WelcomeView />);
    await screen.findByText("Rome");
    addBackground();
    const layer = screen.getByText("snow").parentElement;
    expect(container.firstElementChild?.firstElementChild).toBe(layer);
    expect(layer?.getAttribute("aria-hidden")).toBe("true");
    expect(layer?.className).toContain("pointer-events-none");
    expect(stage).not.toBeNull();
  });

  it("puts the empty list's words on a plate, and only then", async () => {
    recents.list = [];
    render(<WelcomeView />);
    const words = await screen.findByText("No recent projects");
    expect(words.closest("[data-welcome-card]")).toBeNull();
    addBackground();
    const plate = screen.getByText("No recent projects").closest<HTMLElement>("[data-welcome-card]");
    expect(plate?.dataset.welcomeCard).toBe("");
    expect(plate?.className).toContain("bg-surface-0");
    expect(plate?.querySelector("button")?.textContent).toBe("Open a folder to get started");
  });

  it("lets the window buttons' patch be seen through while it is there", async () => {
    const setOverlay = vi.fn(async () => {});
    vi.stubGlobal("safelightNative", { titlebar: { setOverlay } });
    document.documentElement.style.setProperty("--color-surface-0", "#525252");
    document.documentElement.style.setProperty("--color-text-secondary", "#d0d0d0");
    render(<WelcomeView />);
    expect(setOverlay).toHaveBeenLastCalledWith("#525252", "#d0d0d0", 1);
    addBackground();
    expect(setOverlay).toHaveBeenLastCalledWith("#00525252", "#d0d0d0", 1);
    act(() => unregisterExtension(EXT));
    expect(setOverlay).toHaveBeenLastCalledWith("#525252", "#d0d0d0", 1);
    document.documentElement.removeAttribute("style");
  });

  it("leaves the cards working when it throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<WelcomeView />);
    await screen.findByText("Rome");
    addBackground(() => {
      throw new Error("boom");
    });
    fireEvent.click(screen.getByText("Rome"));
    expect(useProjectStore.getState().openRecent).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it("can take a drag that began on a card, and nothing else", async () => {
    render(<WelcomeView />);
    const name = await screen.findByText("Rome");
    addBackground();
    const stop = stage?.onPointer((e) => e.type === "move" && e.pressed && e.claim());
    fireEvent.pointerDown(name, { button: 0, clientX: 10, clientY: 60 });
    fireEvent.pointerMove(name, { clientX: 40, clientY: 90 });
    fireEvent.pointerUp(name, { button: 0, clientX: 40, clientY: 90 });
    fireEvent.click(name);
    expect(useProjectStore.getState().openRecent).not.toHaveBeenCalled();
    stop?.();
    fireEvent.pointerDown(name, { button: 0, clientX: 10, clientY: 60 });
    fireEvent.pointerUp(name, { button: 0, clientX: 10, clientY: 60 });
    fireEvent.click(name);
    expect(useProjectStore.getState().openRecent).toHaveBeenCalledOnce();
  });
});

describe("welcome-toolbar", () => {
  it("is in the header, before Report an issue", async () => {
    render(<WelcomeView />);
    addButton();
    const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names.indexOf("Animation")).toBe(names.indexOf("Report an issue") - 1);
  });
});

it("draws neither slot while the welcome setup covers the screen", async () => {
  render(<WelcomeView />);
  addBackground();
  addButton();
  act(() => useSetupStore.setState({ phase: "open" }));
  expect(screen.queryByText("snow")).toBeNull();
  expect(screen.queryByRole("button", { name: "Animation" })).toBeNull();
});
