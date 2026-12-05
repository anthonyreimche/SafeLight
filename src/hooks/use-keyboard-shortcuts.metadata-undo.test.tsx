// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Ctrl+Z and Ctrl+Y outside Develop take back and redo the catalogue's metadata
// steps (state/metadata-undo.ts). In Develop the develop history keeps priority,
// and the rule metadata-undo gives says when a metadata step goes first; here it
// is a stand-in, so only the routing is pinned.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

const rule = vi.hoisted(() => ({
  undoTakesMetadata: vi.fn((_developCanUndo: boolean) => false),
  redoTakesMetadata: vi.fn((_developCanRedo: boolean) => false),
}));
vi.mock("@/state/metadata-undo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/state/metadata-undo")>()),
  undoTakesMetadata: rule.undoTakesMetadata,
  redoTakesMetadata: rule.redoTakesMetadata,
}));

import { useKeyboardShortcuts } from "./use-keyboard-shortcuts";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { useUIStore } from "@/state/ui-store";
import { KEY_ACTIONS, getBinding } from "@/state/keybindings-store";

function Harness() {
  useKeyboardShortcuts();
  return null;
}

function fire(target: EventTarget, init: KeyboardEventInit): boolean {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

const ctrlZ = { key: "z", code: "KeyZ", ctrlKey: true };
const ctrlY = { key: "y", code: "KeyY", ctrlKey: true };
const ctrlShiftZ = { key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true };

const INITIAL_CATALOG = useCatalogStore.getState();
const INITIAL_DEVELOP = useDevelopStore.getState();
const INITIAL_UI = useUIStore.getState();

const undoMetadata = vi.fn(async () => true);
const redoMetadata = vi.fn(async () => true);
const undo = vi.fn();
const redo = vi.fn();
const canUndo = vi.fn(() => true);
const canRedo = vi.fn(() => true);

beforeEach(() => {
  for (const fn of [undoMetadata, redoMetadata, undo, redo, canUndo, canRedo, rule.undoTakesMetadata, rule.redoTakesMetadata])
    fn.mockClear();
  useCatalogStore.setState({ undoMetadata, redoMetadata });
  useDevelopStore.setState({ undo, redo, canUndo, canRedo });
  render(<Harness />);
});

afterEach(() => {
  useCatalogStore.setState(INITIAL_CATALOG, true);
  useDevelopStore.setState(INITIAL_DEVELOP, true);
  useUIStore.setState(INITIAL_UI, true);
});

describe("the Library's undo shortcuts", () => {
  it("are rebindable Library actions on the same keys as Develop's", () => {
    const actions = KEY_ACTIONS.filter((a) => a.id === "library.undo" || a.id === "library.redo");
    expect(actions.map((a) => [a.id, a.category, a.def, a.altDef])).toEqual([
      ["library.undo", "Library", "Ctrl+Z", undefined],
      ["library.redo", "Library", "Ctrl+Shift+Z", "Ctrl+Y"],
    ]);
    expect(getBinding("library.undo")).toBe(getBinding("develop.undo"));
  });
});

describe("Ctrl+Z and Ctrl+Y in the Library", () => {
  beforeEach(() => useUIStore.setState({ activeModule: "library" }));

  it("undo the last metadata step and leave the develop history alone", () => {
    expect(fire(window, ctrlZ)).toBe(true);
    expect(undoMetadata).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
  });

  it("redo it with Ctrl+Shift+Z or Ctrl+Y", () => {
    expect(fire(window, ctrlShiftZ)).toBe(true);
    expect(fire(window, ctrlY)).toBe(true);
    expect(redoMetadata).toHaveBeenCalledTimes(2);
    expect(redo).not.toHaveBeenCalled();
  });

  it("leave Ctrl+Z to a text field's own undo, such as the keyword field", () => {
    render(<input aria-label="Keywords" />);
    expect(fire(screen.getByLabelText("Keywords"), ctrlZ)).toBe(false);
    expect(undoMetadata).not.toHaveBeenCalled();
  });
});

describe("Ctrl+Z and Ctrl+Y in Develop", () => {
  beforeEach(() => useUIStore.setState({ activeModule: "develop" }));

  it("undo the develop history unless the rule gives the step to the catalogue", () => {
    expect(fire(window, ctrlZ)).toBe(true);
    expect(rule.undoTakesMetadata).toHaveBeenCalledWith(true);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(undoMetadata).not.toHaveBeenCalled();
  });

  it("undo a metadata step from the metadata bar when the rule gives it to the catalogue", () => {
    rule.undoTakesMetadata.mockReturnValueOnce(true);
    canUndo.mockReturnValueOnce(false);
    expect(fire(window, ctrlZ)).toBe(true);
    expect(rule.undoTakesMetadata).toHaveBeenCalledWith(false);
    expect(undoMetadata).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
  });

  it("redo by the same rule", () => {
    expect(fire(window, ctrlY)).toBe(true);
    expect(redo).toHaveBeenCalledTimes(1);
    rule.redoTakesMetadata.mockReturnValueOnce(true);
    expect(fire(window, ctrlShiftZ)).toBe(true);
    expect(redoMetadata).toHaveBeenCalledTimes(1);
    expect(redo).toHaveBeenCalledTimes(1);
  });
});
