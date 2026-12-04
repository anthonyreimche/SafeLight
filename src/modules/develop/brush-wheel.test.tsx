// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shift+wheel over the photo resizes the held tool's brush while painting
// (#345: no way to change the brush size mid-stroke with the mouse).

import { afterEach, describe, expect, it } from "vitest";
import { useKeybindings } from "@/state/keybindings-store";
import { BRUSH_WHEEL_ACTION, brushWheel } from "./brush-wheel";
import { setCanvasTool, useCanvasToolStore, type CanvasTool } from "./canvas-tool";

interface FakeWheel {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: null;
  prevented: boolean;
  stopped: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

function wheel(over: Partial<FakeWheel> = {}): FakeWheel {
  return {
    deltaX: 0,
    deltaY: 100,
    deltaMode: 0,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: null,
    prevented: false,
    stopped: false,
    preventDefault() {
      this.prevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
    ...over,
  };
}

/** A brush tool that records the actions it takes. */
function brushTool(taken: string[], brush = true): CanvasTool {
  return {
    overlay: () => null,
    wants: (action) => brush && action.startsWith("brush."),
    onAction: (action) => {
      if (!brush || !action.startsWith("brush.")) return false;
      taken.push(action);
      return true;
    },
  };
}

const roll = (handle: (e: WheelEvent) => void, e: FakeWheel): FakeWheel => {
  handle(e as unknown as WheelEvent);
  return e;
};

afterEach(() => {
  useCanvasToolStore.setState({ held: null });
  useKeybindings.setState({ overrides: {} });
});

describe("the brush wheel", () => {
  it("grows the held brush a step per notch rolled up and shrinks it per notch down", () => {
    const taken: string[] = [];
    setCanvasTool("masks", brushTool(taken));
    const handle = brushWheel();
    const up = roll(handle, wheel({ deltaY: -100 }));
    roll(handle, wheel({ deltaY: 100 }));
    expect(taken).toEqual(["brush.larger", "brush.smaller"]);
    expect(up.prevented).toBe(true);
    expect(up.stopped).toBe(true);
  });

  // Shift turns the wheel sideways on Windows.
  it("reads a sideways roll as the wheel's", () => {
    const taken: string[] = [];
    setCanvasTool("masks", brushTool(taken));
    roll(brushWheel(), wheel({ deltaY: 0, deltaX: -100 }));
    expect(taken).toEqual(["brush.larger"]);
  });

  it("adds a trackpad's small deltas up to a notch", () => {
    const taken: string[] = [];
    setCanvasTool("masks", brushTool(taken));
    const handle = brushWheel();
    for (let i = 0; i < 4; i++) roll(handle, wheel({ deltaY: -10 }));
    expect(taken).toEqual([]);
    for (let i = 0; i < 6; i++) roll(handle, wheel({ deltaY: -10 }));
    expect(taken).toEqual(["brush.larger"]);
  });

  it("leaves the wheel alone without the gesture's modifier, so it still zooms", () => {
    const taken: string[] = [];
    setCanvasTool("masks", brushTool(taken));
    const e = roll(brushWheel(), wheel({ shiftKey: false }));
    expect(taken).toEqual([]);
    expect(e.prevented).toBe(false);
  });

  it("leaves the wheel alone when the held tool has no brush", () => {
    const taken: string[] = [];
    setCanvasTool("crop", brushTool(taken, false));
    const e = roll(brushWheel(), wheel());
    expect(e.prevented).toBe(false);
  });

  it("leaves the wheel alone with no tool held", () => {
    expect(roll(brushWheel(), wheel()).prevented).toBe(false);
  });

  it("follows a rebind", () => {
    const taken: string[] = [];
    setCanvasTool("masks", brushTool(taken));
    useKeybindings.setState({ overrides: { [BRUSH_WHEEL_ACTION]: "Alt+Wheel" } });
    const handle = brushWheel();
    expect(roll(handle, wheel()).prevented).toBe(false);
    roll(handle, wheel({ shiftKey: false, altKey: true, deltaY: -100 }));
    expect(taken).toEqual(["brush.larger"]);
  });
});
