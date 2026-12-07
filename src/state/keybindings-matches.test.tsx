// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// matchesAction (api.keybindings.matches): whether an event an extension heard
// on its own listener is an action's live shortcut, read the way core's own
// dispatcher reads keys. In the dom project because it looks at the target.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  matchesAction,
  registerExtensionAction,
  resetShortcutHoldsForTests,
  setBinding,
  suspendShortcuts,
  useExtensionActions,
  useKeybindings,
} from "./keybindings-store";

const ID = "acme.peek.show";

beforeEach(() => {
  localStorage.clear();
  useKeybindings.setState({ overrides: {} });
  useExtensionActions.setState({ actions: new Map() });
  resetShortcutHoldsForTests();
  registerExtensionAction("acme.peek", { id: ID, label: "Show original", defaultCombo: "\\", kind: "hold", handler: () => {} });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const down = (init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { bubbles: true, ...init });
  Object.defineProperty(e, "target", { value: target });
  return e;
};

const field = (): HTMLInputElement => document.body.appendChild(document.createElement("input"));

describe("matchesAction", () => {
  it("matches an extension action's default keys, and its rebind instead once rebound", () => {
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), ID)).toBe(true);
    setBinding(ID, "Shift+B");
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), ID)).toBe(false);
    expect(matchesAction(down({ key: "B", code: "KeyB", shiftKey: true }), ID)).toBe(true);
  });

  it("matches the key coming up as well as going down", () => {
    expect(matchesAction(new KeyboardEvent("keyup", { key: "\\", code: "Backslash" }), ID)).toBe(true);
  });

  it("never matches an unbound action or an unknown id", () => {
    setBinding(ID, "");
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), ID)).toBe(false);
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), "acme.nothing")).toBe(false);
  });

  it("matches a built-in action, its second combo too while it isn't rebound", () => {
    expect(matchesAction(down({ key: "z", code: "KeyZ", ctrlKey: true }), "develop.undo")).toBe(true);
    expect(matchesAction(down({ key: "y", code: "KeyY", ctrlKey: true }), "develop.redo")).toBe(true);
    setBinding("develop.redo", "Ctrl+Alt+Y");
    expect(matchesAction(down({ key: "y", code: "KeyY", ctrlKey: true }), "develop.redo")).toBe(false);
  });

  it("finds the key by its position on a layout that types something else there", () => {
    setBinding(ID, "1");
    expect(matchesAction(down({ key: "&", code: "Digit1" }), ID)).toBe(true);
  });

  it("takes a symbol typed with Windows AltGr as that symbol", () => {
    vi.stubGlobal("safelightNative", { platform: "win32" });
    setBinding(ID, "[");
    const altGr = down({ key: "[", code: "Digit8", ctrlKey: true, altKey: true, modifierAltGraph: true });
    expect(matchesAction(altGr, ID)).toBe(true);
  });

  it("leaves a key that types into a text field to the field, but not a Ctrl combo", () => {
    const input = field();
    expect(matchesAction(down({ key: "\\", code: "Backslash" }, input), ID)).toBe(false);
    setBinding(ID, "Ctrl+Alt+K");
    expect(matchesAction(down({ key: "k", code: "KeyK", ctrlKey: true, altKey: true }, input), ID)).toBe(true);
  });

  it("leaves a key the focused element owns through data-own-keys to it", () => {
    const row = document.body.appendChild(document.createElement("button"));
    row.dataset.ownKeys = "F2 \\";
    expect(matchesAction(down({ key: "\\", code: "Backslash" }, row), ID)).toBe(false);
    row.dataset.ownKeys = "F2";
    expect(matchesAction(down({ key: "\\", code: "Backslash" }, row), ID)).toBe(true);
  });

  it("leaves a key a focused control's role moves with to it, unless the control hands its keys to the app", () => {
    setBinding(ID, "End");
    const slider = document.body.appendChild(document.createElement("div"));
    slider.setAttribute("role", "slider");
    expect(matchesAction(down({ key: "End", code: "End" }, slider), ID)).toBe(false);
    expect(matchesAction(down({ key: "End", code: "End" }), ID)).toBe(true);
    const cell = document.body.appendChild(document.createElement("div"));
    cell.setAttribute("role", "option");
    cell.dataset.appKeys = "";
    expect(matchesAction(down({ key: "End", code: "End" }, cell), ID)).toBe(true);
  });

  it("matches undo on a dropdown or canvas that keeps only its bare keys", () => {
    const trigger = document.body.appendChild(document.createElement("button"));
    trigger.dataset.keyboardCapture = "";
    expect(matchesAction(down({ key: "z", code: "KeyZ", ctrlKey: true }, trigger), "develop.undo")).toBe(true);
    expect(matchesAction(down({ key: "\\", code: "Backslash" }, trigger), ID)).toBe(false);
  });

  it("leaves Tab to move focus from a control the keyboard focused, not one a click focused", () => {
    setBinding(ID, "Tab");
    const button = document.body.appendChild(document.createElement("button"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
    button.focus();
    expect(matchesAction(down({ key: "Tab", code: "Tab" }, button), ID)).toBe(false);
    button.blur();
    button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    button.focus();
    expect(matchesAction(down({ key: "Tab", code: "Tab" }, button), ID)).toBe(true);
    expect(matchesAction(down({ key: "Tab", code: "Tab" }), ID)).toBe(true);
  });

  it("is false while the app's shortcuts stand down, as while a shortcut is recorded", () => {
    const release = suspendShortcuts();
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), ID)).toBe(false);
    release();
    expect(matchesAction(down({ key: "\\", code: "Backslash" }), ID)).toBe(true);
  });

  it("is false inside an extension's open native dialogue", () => {
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.setAttribute("open", "");
    const button = dialog.appendChild(document.createElement("button"));
    expect(matchesAction(down({ key: "\\", code: "Backslash" }, button), ID)).toBe(false);
  });

  it("matches a roll of the wheel to a wheel action", () => {
    registerExtensionAction("acme.scrub", { id: "acme.scrub.wheel", label: "Scrub", defaultCombo: "Alt+Wheel", kind: "wheel", handler: () => {} });
    expect(matchesAction(new WheelEvent("wheel", { deltaY: -100, altKey: true }), "acme.scrub.wheel")).toBe(true);
    expect(matchesAction(new WheelEvent("wheel", { deltaY: -100 }), "acme.scrub.wheel")).toBe(false);
    expect(matchesAction(new WheelEvent("wheel", { deltaY: -100 }), "viewport.wheelZoom")).toBe(true);
    expect(matchesAction(new WheelEvent("wheel", { deltaY: -100 }), ID)).toBe(false);
  });
});
