// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { useSettings } from "@/state/settings-store";
import type { WelcomePointer } from "@/extensions/types";
import { createWelcomeStage, type WelcomeStageHandle } from "./stage";

/** jsdom lays nothing out, so each element is told where it is. */
function lay(el: HTMLElement, left: number, top: number, width: number, height: number): HTMLElement {
  const box = { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height };
  for (const [key, value] of Object.entries(box)) Object.defineProperty(el, key, { configurable: true, value });
  return el;
}

let root: HTMLElement, header: HTMLElement, scroller: HTMLElement, handle: WelcomeStageHandle;
const scaleBefore = useSettings.getState().uiScale;

const card = (id: string, left: number, top: number): HTMLElement => {
  const el = document.createElement("button");
  el.dataset.welcomeCard = id;
  el.style.borderTopLeftRadius = "8px";
  scroller.append(lay(el, left, top, 262, 270));
  return el;
};

beforeEach(() => {
  root = lay(document.createElement("div"), 0, 0, 1440, 900);
  header = lay(document.createElement("header"), 0, 0, 1440, 38);
  scroller = document.createElement("div");
  root.append(header, scroller);
  document.body.append(root);
  root.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 900);
});

afterEach(() => {
  handle.dispose();
  root.remove();
  useSettings.setState({ uiScale: scaleBefore });
});

const open = () => (handle = createWelcomeStage({ root, header }));
const heard = () => {
  const events: WelcomePointer[] = [];
  handle.stage.onPointer((e) => events.push(e));
  return events;
};

describe("the welcome stage's cards", () => {
  it("are where they are laid out, with their covers", () => {
    card("/p/rome", 32, 38);
    card("/p/oslo", 310, 38);
    open().setCovers(new Map([["/p/rome", "blob:rome"]]));
    expect(handle.stage.cards).toEqual([
      { id: "/p/rome", kind: "project", x: 32, y: 38, width: 262, height: 270, radius: 8, coverUrl: "blob:rome" },
      { id: "/p/oslo", kind: "project", x: 310, y: 38, width: 262, height: 270, radius: 8, coverUrl: null },
    ]);
  });

  it("move with the scroll position, and go once they are under the header", () => {
    card("/p/rome", 32, 38);
    card("/p/oslo", 32, 324);
    open().setCovers(new Map());
    const changed = vi.fn();
    handle.stage.onChange(changed);
    scroller.scrollTop = 290;
    fireEvent.scroll(scroller);
    expect(changed).toHaveBeenCalledOnce();
    expect(handle.stage.cards.map((c) => [c.id, c.y])).toEqual([["/p/oslo", 34]]);
  });

  it("can be any size, in any place, in a scroller of their own or in none", () => {
    const shelf = lay(document.createElement("div"), 0, 0, 400, 300);
    const big = lay(document.createElement("button"), 20, 60, 380, 500);
    const small = lay(document.createElement("button"), 900, 700, 90, 40);
    big.dataset.welcomeCard = "/p/big";
    small.dataset.welcomeCard = "/p/small";
    shelf.append(big);
    scroller.append(shelf);
    root.append(small);
    open().setCovers(new Map());
    shelf.scrollLeft = 15;
    fireEvent.scroll(shelf);
    expect(handle.stage.cards.map((c) => [c.id, c.x, c.y, c.width])).toEqual([["/p/big", 5, 60, 380], ["/p/small", 900, 700, 90]]);
  });

  it("are inside the border of whatever box holds them", () => {
    const frame = lay(document.createElement("div"), 100, 100, 300, 300);
    Object.defineProperty(frame, "clientLeft", { value: 3 });
    Object.defineProperty(frame, "clientTop", { value: 5 });
    const el = lay(document.createElement("button"), 10, 20, 200, 200);
    el.dataset.welcomeCard = "/p/framed";
    Object.defineProperty(el, "offsetParent", { value: frame });
    Object.defineProperty(frame, "offsetParent", { value: root });
    frame.append(el);
    root.append(frame);
    open().setCovers(new Map());
    expect(handle.stage.cards.map((c) => [c.x, c.y])).toEqual([[113, 125]]);
  });

  it("are measured again when one changes size by itself, as with larger text", () => {
    let resized = () => {};
    const watched = new Set<Element>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(run: () => void) {
        resized = run;
      }
      observe = (el: Element) => void watched.add(el);
      disconnect = () => watched.clear();
    });
    const rome = card("/p/rome", 32, 38);
    open().setCovers(new Map());
    const changed = vi.fn();
    handle.stage.onChange(changed);
    lay(rome, 32, 38, 262, 300);
    expect(watched.has(rome)).toBe(true);
    resized();
    expect(changed).toHaveBeenCalledOnce();
    expect(handle.stage.cards[0].height).toBe(300);
    vi.unstubAllGlobals();
  });

  it("are all in view on a screen without a header", () => {
    card("/p/rome", 32, 0);
    handle = createWelcomeStage({ root, header: null });
    handle.setCovers(new Map());
    expect(handle.stage.headerHeight).toBe(0);
    expect(handle.stage.cards).toHaveLength(1);
  });

  it("don't depend on a transform, so a card that slides in is already in its place", () => {
    const el = card("/p/rome", 32, 38);
    el.style.transform = "translateY(6px)";
    el.getBoundingClientRect = () => new DOMRect(32, 44, 262, 270);
    open().setCovers(new Map());
    expect(handle.stage.cards[0].y).toBe(38);
  });

  it("are the plate when there are no projects, and nothing before the list is read", () => {
    open().setCovers(new Map());
    expect(handle.stage.cards).toEqual([]);
    card("", 600, 390);
    handle.setCovers(new Map());
    expect(handle.stage.cards.map((c) => [c.id, c.kind])).toEqual([["empty", "empty"]]);
  });
});

describe("the welcome stage's pointer", () => {
  it("is in layout pixels at any Interface scale", () => {
    useSettings.setState({ uiScale: 1.5 });
    open();
    const events = heard();
    fireEvent.pointerMove(root, { clientX: 150, clientY: 300 });
    expect(events[0]).toMatchObject({ type: "move", x: 100, y: 200, pressed: false });
  });

  it("knows the card under it", () => {
    card("/p/rome", 32, 38);
    open().setCovers(new Map());
    const events = heard();
    fireEvent.pointerMove(root, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(root, { clientX: 300, clientY: 100 });
    expect(events.map((e) => e.cardId)).toEqual(["/p/rome", null]);
  });

  it("taps between cards, and not on a card or a control", () => {
    const rome = card("/p/rome", 32, 38);
    const folder = document.createElement("button");
    header.append(folder);
    open().setCovers(new Map());
    const events = heard();
    fireEvent.click(rome, { clientX: 100, clientY: 100 });
    fireEvent.click(folder, { clientX: 1200, clientY: 20 });
    fireEvent.click(scroller, { clientX: 700, clientY: 700 });
    expect(events.filter((e) => e.type === "tap").map((e) => [e.x, e.y])).toEqual([[700, 700]]);
  });

  it("lets a claimed press end without a click or a tap, and only that press", () => {
    const rome = card("/p/rome", 32, 38);
    const opened = vi.fn();
    rome.addEventListener("click", opened);
    open().setCovers(new Map());
    const events = heard();
    handle.stage.onPointer((e) => e.type === "move" && e.pressed && e.claim());

    fireEvent.pointerDown(rome, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(rome, { clientX: 130, clientY: 130 });
    fireEvent.pointerUp(rome, { button: 0, clientX: 130, clientY: 130 });
    fireEvent.click(rome, { clientX: 130, clientY: 130 });
    fireEvent.pointerDown(scroller, { button: 0, clientX: 700, clientY: 700 });
    fireEvent.pointerMove(scroller, { clientX: 720, clientY: 720 });
    fireEvent.pointerUp(scroller, { button: 0, clientX: 720, clientY: 720 });
    fireEvent.click(scroller, { clientX: 720, clientY: 720 });
    expect(opened).not.toHaveBeenCalled();
    expect(events.some((e) => e.type === "tap")).toBe(false);

    fireEvent.pointerDown(rome, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(rome, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.click(rome, { clientX: 100, clientY: 100 });
    expect(opened).toHaveBeenCalledOnce();
  });

  it("leaves an unclaimed press alone, even after the pointer moved", () => {
    const rome = card("/p/rome", 32, 38);
    const opened = vi.fn();
    rome.addEventListener("click", opened);
    open();
    fireEvent.pointerDown(rome, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(rome, { clientX: 130, clientY: 130 });
    fireEvent.pointerUp(rome, { button: 0, clientX: 130, clientY: 130 });
    fireEvent.click(rome, { clientX: 130, clientY: 130 });
    expect(opened).toHaveBeenCalledOnce();
  });

  it("forgets a claimed press that ended without a click", async () => {
    const rome = card("/p/rome", 32, 38);
    const opened = vi.fn();
    rome.addEventListener("click", opened);
    open();
    handle.stage.onPointer((e) => e.type === "down" && e.claim());
    fireEvent.pointerDown(rome, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window, { button: 0, clientX: -20, clientY: 100 });
    await new Promise((done) => setTimeout(done, 0));
    fireEvent.click(rome); // Enter on the focused card
    expect(opened).toHaveBeenCalledOnce();
  });
});

it("keeps the cards working when a listener throws", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  card("/p/rome", 32, 38);
  open();
  const after = vi.fn();
  handle.stage.onChange(() => {
    throw new Error("boom");
  });
  handle.stage.onChange(after);
  expect(() => handle.setCovers(new Map())).not.toThrow();
  expect(after).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledOnce();
  error.mockRestore();
});

it("hears nothing once it is disposed", () => {
  open();
  const events = heard();
  handle.dispose();
  fireEvent.pointerMove(root, { clientX: 100, clientY: 100 });
  expect(events).toEqual([]);
});
