// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The store's home page: the first large tile plays its clip and can be paused,
// the others play under the pointer, a picture that won't load gives way to the
// next, and what is pressed stays where it was.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { updateSettings } from "@/state/settings-store";
import { FALLBACK_VOCABULARY } from "./store-categories";
import { NO_FILTERS } from "./store-filters";
import { StoreHome } from "./StoreHome";
import { useExtStoreUI } from "./store-ui";
import type { ExtensionSearchResult } from "./types";

const at = (file: string) => `https://e.com/${file}`;
const ext = (name: string, downloads: number, more: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
  fullName: `ann/${name}`,
  name,
  description: `What ${name} does`,
  stars: 0,
  updatedAt: "",
  createdAt: "2026-01-01T00:00:00Z",
  downloads,
  categories: ["look"],
  avatarUrl: at("ann.png"),
  ...more,
});
const glow = ext("glow", 90, { clip: at("glow.webp"), shot: at("glow.png") });
const film = ext("film", 80, { clip: at("film.webp"), shot: at("film.png") });
const composite = ext("composite", 70, { shot: at("composite.png"), thumbnail: { url: at("icon.webp"), custom: true } });
const plain = ext("plain", 60);

const mount = (over: Partial<Parameters<typeof StoreHome>[0]> = {}) => {
  const props = {
    results: [glow, film, composite, plain],
    isFeaturable: () => true,
    isInstalled: () => false,
    manageFor: () => undefined,
    thumbs: {},
    busy: null,
    pending: new Set<string>(),
    expanded: false,
    onOpen: vi.fn(),
    onInstall: vi.fn(),
    ...over,
  };
  return { ...render(<StoreHome {...props} />), props };
};
const featured = () => screen.getByRole("heading", { name: "Featured" }).closest("section")!;
const tile = (name: string) =>
  within(featured()).getByRole("button", { name }).closest<HTMLElement>("div.relative.overflow-hidden")!;
const pictures = (name: string) => [...tile(name).querySelectorAll("img")].map((i) => i.getAttribute("src"));

beforeEach(() => {
  updateSettings({ reduceMotion: false });
  useExtStoreUI.setState({ vocabulary: FALLBACK_VOCABULARY });
  useExtStoreUI.getState().goHome();
});

describe("StoreHome", () => {
  it("plays the first tile's clip over its still, and stops it on request", async () => {
    const user = userEvent.setup();
    mount();
    expect(pictures("glow")).toEqual([at("glow.png"), at("glow.webp")]);
    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(pictures("glow")).toEqual([at("glow.png")]);
    await user.click(screen.getByRole("button", { name: "Play" }));
    expect(pictures("glow")).toContain(at("glow.webp"));
  });

  it("plays another tile's clip only while the pointer is on it", async () => {
    const user = userEvent.setup();
    mount();
    expect(pictures("film")).toEqual([at("film.png")]);
    await user.hover(tile("film"));
    expect(pictures("film")).toContain(at("film.webp"));
    await user.unhover(tile("film"));
    expect(pictures("film")).toEqual([at("film.png")]);
  });

  it("holds a clip on its own first frame when it has no still", () => {
    mount({ results: [glow, { ...film, shot: undefined }] });
    expect(tile("film").querySelector("canvas")?.dataset.clip).toBe(at("film.webp"));
    expect(tile("glow").querySelector("canvas")).toBeNull();
  });

  it("plays nothing with reduced motion, and has nothing to pause", () => {
    updateSettings({ reduceMotion: true });
    mount();
    expect(pictures("glow")).toEqual([at("glow.png")]);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("shows the next picture when one won't load, the developer's last", () => {
    mount();
    const fail = () => fireEvent.error(tile("composite").querySelector("img")!);
    expect(pictures("composite")).toEqual([at("composite.png")]);
    fail();
    expect(pictures("composite")).toEqual([at("icon.webp")]);
    fail();
    expect(pictures("composite")).toEqual([at("ann.png")]);
  });

  it("turns to the next three, and round again", async () => {
    const user = userEvent.setup();
    mount();
    expect(within(featured()).queryByRole("button", { name: "plain" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Next" }));
    within(featured()).getByRole("button", { name: "plain" });
    await user.click(screen.getByRole("button", { name: "Next" }));
    within(featured()).getByRole("button", { name: "glow" });
  });

  it("offers what isn't installed, and keeps a tile in place once it is", () => {
    const { rerender, props } = mount({ isInstalled: (r) => r === composite });
    expect(screen.queryByText("composite")).toBeNull();
    rerender(<StoreHome {...props} isInstalled={(r) => r === composite || r === glow} />);
    within(tile("glow")).getByText("Installed");
  });

  it("opens an extension with the list it was picked from", async () => {
    const user = userEvent.setup();
    const { props } = mount();
    await user.click(tile("film").querySelector("button")!);
    expect(props.onOpen).toHaveBeenCalledWith("ann/film", ["ann/glow", "ann/film", "ann/composite"]);
    await user.click(within(screen.getByRole("list")).getByRole("button", { name: /plain/ }));
    expect(props.onOpen).toHaveBeenLastCalledWith("ann/plain", ["ann/glow", "ann/film", "ann/composite", "ann/plain"]);
  });

  it("holds a category's pictures to their box, so a tall one can't stretch the row", () => {
    mount();
    const box = screen.getByRole("button", { name: "Looks" }).querySelector("img")!.parentElement!;
    expect(box.className.split(" ")).toEqual(expect.arrayContaining(["aspect-[2/1]", "min-h-0"]));
  });

  it("opens a category from its pictures, and everything new from See all", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Looks" }));
    expect(useExtStoreUI.getState()).toMatchObject({ home: false, filters: { ...NO_FILTERS, categories: ["look"] } });
    await user.click(screen.getByRole("button", { name: "See all 4" }));
    expect(useExtStoreUI.getState().filters).toEqual({ ...NO_FILTERS, show: "available" });
  });
});
