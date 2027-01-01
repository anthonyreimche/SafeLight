// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where the welcome screen's cards are and what the pointer does there, for an
// extension that draws behind them (api.welcome). It reads core's own markup, so
// an extension never has to.

import type { WelcomeCard, WelcomePointer, WelcomeStage } from "@/extensions/api/welcome";
import { frameLocalPoint, uiZoom } from "@/ui/frame-point";

export interface StageParts {
  root: HTMLElement;
  /** Null on a layout without one. */
  header: HTMLElement | null;
}

export interface WelcomeStageHandle {
  stage: WelcomeStage;
  /** Call after the list was drawn, with each card's cover. */
  setCovers(covers: ReadonlyMap<string, string | null>): void;
  dispose(): void;
}

const CARD = "[data-welcome-card]";
const CONTROL = "button, a, input, select, textarea, [role='button'], [role='dialog'], [role='menu']";

/** Layout offsets, because the cards slide up as they arrive and the Interface
 *  scale zooms the page: getBoundingClientRect sees both, offsets see neither. */
function placeIn(root: HTMLElement, el: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let box = el.parentElement; box && box !== root; box = box.parentElement) {
    x -= box.scrollLeft;
    y -= box.scrollTop;
  }
  for (let node: Element | null = el; node instanceof HTMLElement && node !== root; node = node.offsetParent) {
    // An offset starts inside the border of the box it is in.
    const border = node === el ? null : node;
    x += node.offsetLeft + (border?.clientLeft ?? 0);
    y += node.offsetTop + (border?.clientTop ?? 0);
  }
  return { x, y };
}

/** A listener is an extension's code: one that throws must not stop the others, or the cards. */
function tell<T extends unknown[]>(listeners: ReadonlySet<(...args: T) => void>, ...args: T): void {
  for (const listener of [...listeners]) {
    try {
      listener(...args);
    } catch (error) {
      console.error("[extensions] a welcome screen listener failed", error);
    }
  }
}

const listenTo = <T>(listeners: Set<T>) => (listener: T) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function createWelcomeStage({ root, header }: StageParts): WelcomeStageHandle {
  const headerHeight = () => header?.offsetHeight ?? 0;
  const changed = new Set<() => void>();
  const pointed = new Set<(event: WelcomePointer) => void>();
  let covers: ReadonlyMap<string, string | null> = new Map();
  let cards: readonly WelcomeCard[] = [];
  let pressed = false;
  let claimed = false;

  const measure = (): WelcomeCard[] =>
    [...root.querySelectorAll<HTMLElement>(CARD)].flatMap((el) => {
      const { x, y } = placeIn(root, el);
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (y + height <= headerHeight() || y >= root.offsetHeight) return [];
      const project = el.dataset.welcomeCard ?? "";
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      return [{
        id: project || "empty",
        kind: project ? ("project" as const) : ("empty" as const),
        x, y, width, height, radius,
        coverUrl: covers.get(project) ?? null,
      }];
    });
  const refresh = () => {
    cards = measure();
    tell(changed);
  };

  const cardAt = (x: number, y: number) =>
    y < headerHeight()
      ? null
      : (cards.find((c) => x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height)?.id ?? null);
  const send = (type: WelcomePointer["type"], e: MouseEvent) => {
    if (pointed.size === 0) return;
    const { x, y } = frameLocalPoint(root.getBoundingClientRect(), e.clientX, e.clientY);
    const claim = () => {
      if (pressed) claimed = true;
    };
    tell(pointed, { type, x, y, cardId: cardAt(x, y), pressed, claim });
  };

  const onMove = (e: PointerEvent) => send("move", e);
  const onLeave = (e: PointerEvent) => send("leave", e);
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    pressed = true;
    claimed = false;
    send("down", e);
  };
  const onUp = (e: PointerEvent) => {
    if (!pressed) return;
    pressed = false;
    send("up", e);
    // The click that belongs to this press comes before this runs. One pressed
    // later with the keyboard must not be taken for it.
    setTimeout(() => {
      claimed = false;
    });
  };
  // Capture, so a claimed press never reaches the card.
  const onClickFirst = (e: MouseEvent) => {
    if (!claimed) return;
    claimed = false;
    e.stopPropagation();
    e.preventDefault();
  };
  const onClick = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest(CONTROL)) return;
    const { x, y } = frameLocalPoint(root.getBoundingClientRect(), e.clientX, e.clientY);
    if (cardAt(x, y) === null) send("tap", e);
  };

  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerleave", onLeave);
  root.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  root.addEventListener("click", onClickFirst, { capture: true });
  root.addEventListener("click", onClick);
  // A scroll doesn't bubble, but it is captured on the way down: whatever scrolls in here, and however many.
  root.addEventListener("scroll", refresh, { capture: true, passive: true });
  window.addEventListener("resize", refresh);
  const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refresh);
  // Larger text changes a card's size and not the window's.
  const watchSizes = () => {
    resized?.disconnect();
    resized?.observe(root);
    for (const el of root.querySelectorAll(CARD)) resized?.observe(el);
  };
  watchSizes();

  return {
    stage: {
      get width() {
        return root.offsetWidth;
      },
      get height() {
        return root.offsetHeight;
      },
      get headerHeight() {
        return headerHeight();
      },
      get pixelRatio() {
        return window.devicePixelRatio * uiZoom();
      },
      get cards() {
        return cards;
      },
      onChange: listenTo(changed),
      onPointer: listenTo(pointed),
    },
    setCovers(next) {
      covers = next;
      watchSizes();
      refresh();
    },
    dispose() {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      root.removeEventListener("click", onClickFirst, { capture: true });
      root.removeEventListener("click", onClick);
      root.removeEventListener("scroll", refresh, { capture: true });
      window.removeEventListener("resize", refresh);
      resized?.disconnect();
      changed.clear();
      pointed.clear();
    },
  };
}
