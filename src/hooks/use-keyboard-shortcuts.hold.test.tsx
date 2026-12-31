// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension shortcut held down: a "hold" action runs its handler once for
// the press, whatever the key repeat sends, and onRelease when that key comes
// up. The release can't be lost, or the extension's state sticks (the
// original left showing): it comes on the window losing focus or being
// hidden, while the app's shortcuts stand down, and when the action is
// unregistered mid-hold.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useKeyboardShortcuts } from "./use-keyboard-shortcuts";
import { useUIStore } from "@/state/ui-store";
import {
  registerExtensionAction,
  resetShortcutHoldsForTests,
  setBinding,
  suspendShortcuts,
  unregisterExtensionAction,
  unregisterExtensionActions,
  useExtensionActions,
  useKeybindings,
} from "@/state/keybindings-store";
import { CALLBACK_FAILURE_LIMIT, forgetCallbackFailures } from "@/extensions/guard";

function Harness() {
  useKeyboardShortcuts();
  return null;
}

const ID = "acme.peek.show";
const handler = vi.fn();
const onRelease = vi.fn();

beforeEach(() => {
  localStorage.clear();
  useKeybindings.setState({ overrides: {} });
  useExtensionActions.setState({ actions: new Map() });
  resetShortcutHoldsForTests();
  handler.mockReset();
  onRelease.mockReset();
  useUIStore.setState({ activeModule: "develop" });
});

afterEach(() => {
  cleanup();
  unregisterExtensionActions("acme.peek");
  forgetCallbackFailures("acme.peek");
});

const send = (type: "keydown" | "keyup", init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent(type, { key: "\\", code: "Backslash", cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
};

const register = (kind?: "press" | "hold") =>
  registerExtensionAction("acme.peek", {
    id: ID,
    label: "Show original",
    defaultCombo: "\\",
    ...(kind ? { kind } : {}),
    handler,
    onRelease,
  });

describe("a hold shortcut", () => {
  beforeEach(() => {
    register("hold");
    render(<Harness />);
  });

  it("runs the handler once for the press and onRelease when the key comes up", () => {
    expect(send("keydown").defaultPrevented).toBe(true);
    expect(send("keydown", { repeat: true }).defaultPrevented).toBe(true);
    send("keydown", { repeat: true });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onRelease).not.toHaveBeenCalled();
    send("keyup");
    expect(onRelease).toHaveBeenCalledTimes(1);
    send("keyup");
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("releases on the key coming up after its modifier did", () => {
    setBinding(ID, "Shift+P");
    send("keydown", { key: "P", code: "KeyP", shiftKey: true });
    send("keyup", { key: "Shift", code: "ShiftLeft" });
    expect(onRelease).not.toHaveBeenCalled();
    send("keyup", { key: "p", code: "KeyP" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  // macOS sends no key-up for a key let go while Cmd is down, so Cmd coming
  // up is the last sign of it.
  it("releases a Cmd combo when Cmd comes up, where the key's own key-up never arrives", () => {
    setBinding(ID, "Ctrl+Alt+P");
    send("keydown", { key: "p", code: "KeyP", metaKey: true, altKey: true });
    send("keyup", { key: "Meta", code: "MetaLeft" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledTimes(1);
    send("keyup", { key: "p", code: "KeyP" });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("keeps a hold pressed without Cmd when Cmd comes up", () => {
    send("keydown");
    send("keyup", { key: "Meta", code: "MetaLeft" });
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("ignores another key coming up", () => {
    send("keydown");
    send("keyup", { key: "a", code: "KeyA" });
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("releases when the window loses focus, where the key-up never arrives", () => {
    send("keydown");
    window.dispatchEvent(new Event("blur"));
    expect(onRelease).toHaveBeenCalledTimes(1);
    send("keyup");
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("releases when the window is hidden", () => {
    send("keydown");
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    hidden.mockRestore();
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("still releases while the app's shortcuts stand down, as when a dialogue opens mid-hold", () => {
    send("keydown");
    const resume = suspendShortcuts();
    send("keyup");
    resume();
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("starts nothing on a repeat it never saw go down, as when the window gains focus mid-hold", () => {
    send("keydown", { repeat: true });
    send("keyup");
    expect(handler).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("releases when the extension unregisters the action mid-hold", () => {
    send("keydown");
    unregisterExtensionAction("acme.peek", ID);
    expect(onRelease).toHaveBeenCalledTimes(1);
    send("keyup");
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("releases when the app's shortcut handler goes away", () => {
    send("keydown");
    cleanup();
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("keeps a throwing onRelease off the page and switches it off after repeated throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    onRelease.mockImplementation(() => {
      throw new Error("broken release");
    });
    for (let i = 0; i <= CALLBACK_FAILURE_LIMIT; i++) {
      send("keydown");
      send("keyup");
    }
    expect(handler).toHaveBeenCalledTimes(CALLBACK_FAILURE_LIMIT + 1);
    expect(onRelease).toHaveBeenCalledTimes(CALLBACK_FAILURE_LIMIT);
  });
});

describe("a press shortcut with onRelease", () => {
  it("runs the handler on every repeat and onRelease once when the key comes up", () => {
    register();
    render(<Harness />);
    send("keydown");
    send("keydown", { repeat: true });
    send("keydown", { repeat: true });
    expect(handler).toHaveBeenCalledTimes(3);
    send("keyup");
    expect(onRelease).toHaveBeenCalledTimes(1);
  });
});

describe("a wheel shortcut", () => {
  it("is never run by a key", () => {
    registerExtensionAction("acme.peek", { id: ID, label: "Scrub", defaultCombo: "Wheel", kind: "wheel", handler, onRelease });
    setBinding(ID, "\\");
    render(<Harness />);
    expect(send("keydown").defaultPrevented).toBe(false);
    send("keyup");
    expect(handler).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
  });
});
