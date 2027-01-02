// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The store's filter column and the row of what is chosen: a box adds to the
// choice, a name shows it alone, and Home is only marked while nothing is
// chosen or searched for.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChosenFilters } from "./ChosenFilters";
import { StoreFilterColumn } from "./StoreFilterColumn";
import { FALLBACK_VOCABULARY } from "./store-categories";
import { NO_FILTERS, type OptionCounts } from "./store-filters";
import { useExtStoreUI } from "./store-ui";

const counts: OptionCounts = {
  show: (show) => ({ all: 180, installed: 33, available: 147, updates: 2 })[show],
  category: (slug) => (slug === "preset" ? 0 : 24),
  group: () => 6,
  type: () => 63,
  withoutAi: 171,
};
const KIT = { id: "film", name: "Film looks", description: "", default: false, icon: "film", extensions: [] } as never;

const mount = (over: Partial<Parameters<typeof StoreFilterColumn>[0]> = {}) =>
  render(
    <StoreFilterColumn
      listing
      counts={counts}
      kits={[KIT]}
      updates={2}
      showOther={false}
      devPage={false}
      expanded={false}
      {...over}
    />,
  );

const state = () => useExtStoreUI.getState();
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });

beforeEach(() => {
  state().goHome();
  useExtStoreUI.setState({
    vocabulary: {
      ...FALLBACK_VOCABULARY,
      groups: [
        { slug: "noise", label: "Grain and noise", category: "detail" },
        { slug: "lens", label: "Lens and sensor faults", category: "detail" },
      ],
    },
  });
});

describe("StoreFilterColumn", () => {
  it("marks Home while nothing is chosen or searched for, and no option of Show", async () => {
    const user = userEvent.setup();
    mount();
    const home = screen.getByRole("button", { name: "Home" });
    expect(home.getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole<HTMLInputElement>("radio").some((r) => r.checked)).toBe(false);
    await user.click(screen.getByRole("radio", { name: "Not installed" }));
    expect(home.getAttribute("aria-current")).toBeNull();
    expect(state()).toMatchObject({ home: false, filters: { ...NO_FILTERS, show: "available" } });
    await user.click(home);
    expect(state()).toMatchObject({ home: true, filters: NO_FILTERS });
  });

  it("adds with the box, and shows alone with the name", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(box("Tone"));
    await user.click(box("Detail and repair"));
    expect(state().filters.categories).toEqual(["tone", "detail"]);
    await user.click(screen.getByRole("button", { name: "Looks" }));
    expect(state().filters.categories).toEqual(["look"]);
  });

  it("opens a chosen category's groups under it, and shows when only some are chosen", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.queryByRole("checkbox", { name: "Grain and noise" })).toBeNull();
    await user.click(box("Detail and repair"));
    await user.click(box("Grain and noise"));
    expect(state().filters).toMatchObject({ categories: [], groups: ["noise"] });
    expect(box("Detail and repair").indeterminate).toBe(true);
    await user.click(screen.getByRole("button", { name: "Lens and sensor faults" }));
    expect(state().filters.groups).toEqual(["lens"]);
  });

  it("narrows by kind and by extensions without AI, beside the categories", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(box("Tone"));
    await user.click(box("Panel"));
    await user.click(box("Without AI"));
    expect(state().filters).toMatchObject({ categories: ["tone"], types: ["panel"], withoutAi: true });
  });

  it("opens a starter kit in place of the list", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("radio", { name: "Film looks" }));
    expect(state().kit).toBe("film");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Film looks" }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "All" }).checked).toBe(false);
  });

  it("counts waiting updates, and lists Other and Dev only when there are any", () => {
    const { rerender } = mount();
    within(screen.getByRole("radio", { name: "Updates" }).closest("label")!).getByText("2");
    expect(screen.queryByRole("checkbox", { name: "Other" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dev" })).toBeNull();
    rerender(
      <StoreFilterColumn listing counts={counts} kits={[]} updates={0} showOther devPage expanded={false} />,
    );
    box("Other");
    screen.getByRole("button", { name: "Dev" });
    expect(screen.queryByText("Starter kits")).toBeNull();
  });
});

describe("ChosenFilters", () => {
  const row = (count: number | null = 7) =>
    render(<ChosenFilters count={count} sort="popular" sorts={[{ value: "popular", label: "Popular" }]} onSort={vi.fn()} />);

  it("says how many there are, and takes off one choice at a time", async () => {
    const user = userEvent.setup();
    state().setFilters({ ...NO_FILTERS, show: "available", groups: ["noise"], author: "ann" });
    row();
    expect(screen.getByRole("heading").textContent).toBe("7 extensions");
    await user.click(screen.getByRole("button", { name: "Remove Not installed" }));
    expect(state().filters).toEqual({ ...NO_FILTERS, groups: ["noise"], author: "ann" });
    await user.click(screen.getByRole("button", { name: "Remove By ann" }));
    expect(state().filters).toEqual({ ...NO_FILTERS, groups: ["noise"] });
  });

  it("offers to clear several at once, and not one", async () => {
    const user = userEvent.setup();
    state().setFilters({ ...NO_FILTERS, categories: ["tone"] });
    const { unmount } = row();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    unmount();
    state().setFilters({ ...NO_FILTERS, categories: ["tone"], types: ["panel"] });
    row();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(state()).toMatchObject({ home: false, filters: NO_FILTERS });
  });
});
