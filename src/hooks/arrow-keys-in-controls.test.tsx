// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Every kit control and core control that takes the keyboard, focused, with
// the arrow keys: one whose pattern moves with them (a radio group, a list's
// rows, a tab strip, a dropdown) handles them and the photo stays put; one
// whose pattern has no arrows (a button, a switch, a checkbox) leaves them to
// the app, so the arrows still step the photo after a click on it. Both the
// Develop handler and a docked culling surface's handler are checked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState, type ReactElement } from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import { photo } from "@/catalog/stored-edit.fixtures";
import type { CatalogPhoto } from "@/catalog/types";
import {
  Button,
  Checkbox,
  ColourSwatches,
  List,
  ListGroup,
  ListRow,
  SegmentedControl,
  Select,
  Toggle,
  ToolbarButton,
} from "@/extensions/ui-kit";
import { Tabs } from "@/ui/components/Tabs";
import { CanvasSurroundSwatches } from "@/ui/components/CanvasSurroundSwatches";
import { OptionRow } from "@/ui/preferences/fields";
import { ZoomControls } from "@/ui/ZoomControls";
import { useCullingShortcuts } from "@/modules/library/use-culling-shortcuts";
import { NO_FILTER } from "@/modules/library/visible-photos";
import { useCatalogStore } from "@/state/catalog-store";
import { textIn } from "@/i18n/i18n.test-support";
import { CANVAS_SURROUND_SHADES, DEFAULT_SETTINGS, formatZoom, updateSettings, useSettings } from "@/state/settings-store";
import { useUIStore } from "@/state/ui-store";
import { useKeyboardShortcuts } from "./use-keyboard-shortcuts";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const INITIAL_CATALOG = useCatalogStore.getState();
const INITIAL_UI = useUIStore.getState();
const INITIAL_SETTINGS = useSettings.getState();

function Harness() {
  useKeyboardShortcuts();
  return null;
}

const active = (): string | null => useCatalogStore.getState().activePhotoId;

function press(target: Element, key: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

const focused = (): Element | null => document.activeElement;
const radio = (name: string) => screen.getByRole("radio", { name });
const checkedRadios = () => screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true");

function Segmented() {
  const [value, setValue] = useState("a");
  return (
    <SegmentedControl
      ariaLabel="Mode"
      value={value}
      onChange={setValue}
      options={[
        { value: "a", label: "Alpha" },
        { value: "b", label: "Beta" },
        { value: "c", label: "Gamma" },
      ]}
    />
  );
}

function Swatches() {
  const [value, setValue] = useState("red");
  return (
    <ColourSwatches
      ariaLabel="Colour"
      value={value}
      onChange={setValue}
      items={[
        { id: "red", label: "Red", colour: "#f00" },
        { id: "green", label: "Green", colour: "#0f0" },
        { id: "blue", label: "Blue", colour: "#00f" },
      ]}
    />
  );
}

function Surround() {
  const [value, setValue] = useState(CANVAS_SURROUND_SHADES[0].value);
  return <CanvasSurroundSwatches value={value} enabled onChange={setValue} />;
}

function Options() {
  const [value, setValue] = useState("s");
  return (
    <OptionRow
      value={value}
      onChange={setValue}
      options={[
        { value: "s", label: "Small" },
        { value: "m", label: "Medium" },
        { value: "l", label: "Large" },
      ]}
    />
  );
}

function Zoom() {
  const [zoom, setZoom] = useState<number | null>(null);
  return <ZoomControls zoom={zoom} onChange={setZoom} />;
}

const radioGroups: [string, () => ReactElement, string[]][] = [
  ["the kit's SegmentedControl", () => <Segmented />, ["Alpha", "Beta", "Gamma"]],
  ["the kit's ColourSwatches", () => <Swatches />, ["Red", "Green", "Blue"]],
  ["the canvas surround swatches", () => <Surround />, CANVAS_SURROUND_SHADES.map((s) => textIn("en", s.labelKey))],
  ["a Preferences option row", () => <Options />, ["Small", "Medium", "Large"]],
  ["the zoom stops", () => <Zoom />, ["Fit", formatZoom(1), formatZoom(2), formatZoom(4)]],
];

function Rows() {
  return (
    <List ariaLabel="Layers">
      <ListRow label="One" selected onRemove={() => {}} actions={[{ label: "Lock", onClick: () => {} }]} />
      <ListRow label="Two" />
      <ListGroup title="More">
        <ListRow label="Three" />
      </ListGroup>
    </List>
  );
}

function Strip() {
  const [value, setValue] = useState("a");
  return (
    <Tabs
      ariaLabel="View"
      value={value}
      onChange={setValue}
      tabs={[
        { value: "a", label: "First" },
        { value: "b", label: "Second" },
      ]}
    />
  );
}

function Dropdown() {
  const [value, setValue] = useState("a");
  return (
    <Select
      ariaLabel="Blend"
      value={value}
      onChange={setValue}
      options={[
        { value: "a", label: "Normal" },
        { value: "b", label: "Multiply" },
      ]}
    />
  );
}

describe.each([
  ["Develop", false],
  ["Develop beside a culling surface", true],
])("arrow keys on a focused control in %s", (_where, culling) => {
  beforeEach(() => {
    vi.stubGlobal("BroadcastChannel", SilentChannel);
    const photos: CatalogPhoto[] = ["a", "b", "c", "d", "e", "f"].map((id) => photo(id));
    useUIStore.setState({ activeModule: "develop", sortField: "filename", sortDirection: "asc", activeFolder: null, filter: NO_FILTER });
    useCatalogStore.setState({ photos, selectedIds: new Set(["c"]), activePhotoId: "c" });
    updateSettings({ developZoomStops: [1, 2, 4], developMaxZoom: 8 });
    render(<Harness />);
    if (culling) renderHook(() => useCullingShortcuts());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useCatalogStore.setState(INITIAL_CATALOG, true);
    useUIStore.setState(INITIAL_UI, true);
    useSettings.setState(INITIAL_SETTINGS, true);
    updateSettings({ developZoomStops: DEFAULT_SETTINGS.developZoomStops, developMaxZoom: DEFAULT_SETTINGS.developMaxZoom });
  });

  it.each(radioGroups)("%s is a radio group the arrows move through, choosing", (_name, mount, labels) => {
    render(mount());
    const [first, second] = labels;
    const last = labels[labels.length - 1];
    expect(screen.getByRole("radiogroup")).toBeTruthy();
    expect(checkedRadios()).toEqual([radio(first)]);
    expect(screen.getAllByRole("radio").filter((r) => r.tabIndex === 0)).toEqual([radio(first)]);

    act(() => radio(first).focus());
    press(radio(first), "ArrowRight");
    expect(focused()).toBe(radio(second));
    expect(radio(second).getAttribute("aria-checked")).toBe("true");
    press(radio(second), "ArrowLeft");
    expect(focused()).toBe(radio(first));
    press(radio(first), "ArrowUp");
    expect(focused()).toBe(radio(last));
    press(radio(last), "ArrowDown");
    expect(focused()).toBe(radio(first));
    press(radio(first), "End");
    expect(focused()).toBe(radio(last));
    expect(radio(last).getAttribute("aria-checked")).toBe("true");
    press(radio(last), "Home");
    expect(focused()).toBe(radio(first));
    expect(checkedRadios()).toEqual([radio(first)]);
    expect(screen.getAllByRole("radio").filter((r) => r.tabIndex === 0)).toEqual([radio(first)]);
    expect(active()).toBe("c");
  });

  it("walks a List's rows with ↑/↓, Home and End, and a row's controls with ←/→", () => {
    render(<Rows />);
    const grid = screen.getByRole("grid", { name: "Layers" });
    const one = screen.getByRole("button", { name: "One" });
    const lock = screen.getByRole("button", { name: "Lock" });
    const remove = screen.getByRole("button", { name: "Remove One" });
    const two = screen.getByRole("button", { name: "Two" });
    const header = screen.getByRole("button", { name: "More" });
    const three = screen.getByRole("button", { name: "Three" });
    const stops = () => [...grid.querySelectorAll("button")].filter((b) => b.tabIndex === 0);
    expect(stops()).toEqual([one]);

    act(() => one.focus());
    press(one, "ArrowDown");
    expect(focused()).toBe(two);
    expect(stops()).toEqual([two]);
    press(two, "ArrowDown");
    expect(focused()).toBe(header);
    press(header, "ArrowDown");
    expect(focused()).toBe(three);
    press(three, "ArrowDown");
    expect(focused()).toBe(three);
    press(three, "Home");
    expect(focused()).toBe(one);
    press(one, "ArrowUp");
    expect(focused()).toBe(one);
    press(one, "End");
    expect(focused()).toBe(three);
    press(three, "ArrowUp");
    expect(focused()).toBe(header);
    press(header, "ArrowUp");
    press(two, "ArrowUp");
    expect(focused()).toBe(one);

    press(one, "ArrowRight");
    expect(focused()).toBe(lock);
    press(lock, "ArrowRight");
    expect(focused()).toBe(remove);
    press(remove, "ArrowRight");
    expect(focused()).toBe(remove);
    press(remove, "ArrowDown");
    expect(focused()).toBe(two);
    press(two, "ArrowRight");
    expect(focused()).toBe(two);
    press(two, "ArrowUp");
    press(one, "ArrowLeft");
    expect(focused()).toBe(one);
    expect(active()).toBe("c");
  });

  it("leaves the arrows to a tab strip", () => {
    render(<Strip />);
    const first = screen.getByRole("tab", { name: "First" });
    act(() => first.focus());
    press(first, "ArrowRight");
    expect(focused()).toBe(screen.getByRole("tab", { name: "Second" }));
    press(screen.getByRole("tab", { name: "Second" }), "ArrowLeft");
    expect(active()).toBe("c");
  });

  it("leaves the arrows to a dropdown", () => {
    render(<Dropdown />);
    const box = screen.getByRole("combobox", { name: "Blend" });
    act(() => box.focus());
    press(box, "ArrowRight");
    press(box, "ArrowLeft");
    expect(active()).toBe("c");
    press(box, "ArrowDown");
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(active()).toBe("c");
  });

  it.each<[string, () => ReactElement, () => HTMLElement]>([
    ["a kit Button", () => <Button>Auto</Button>, () => screen.getByRole("button", { name: "Auto" })],
    ["a ToolbarButton", () => <ToolbarButton>Brush</ToolbarButton>, () => screen.getByRole("button", { name: "Brush" })],
    ["a Toggle", () => <Toggle checked={false} onChange={() => {}} label="Overlay" />, () => screen.getByRole("switch")],
    ["a Checkbox", () => <Checkbox checked={false} onChange={() => {}} label="Keep" />, () => screen.getByRole("checkbox")],
  ])("still steps the photo with → and ← from %s, whose pattern has no arrows", (_name, mount, target) => {
    render(mount());
    const el = target();
    act(() => el.focus());
    press(el, "ArrowRight");
    expect(active()).toBe("d");
    press(el, "ArrowLeft");
    expect(active()).toBe("c");
  });
});
