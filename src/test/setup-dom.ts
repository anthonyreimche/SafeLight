// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Setup for the `dom` vitest project (see vite.config.ts). jsdom ships no
// layout engine and no pointer-capture implementation, so a few DOM methods the
// UI calls unconditionally are simply missing from Element.prototype. They are
// stubbed here — not emulated — because the components under test only need
// them not to throw; anything that depends on the geometry they would produce
// is stubbed per-test instead, where the expected numbers are visible.

import { afterEach, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// The extensions that come with Safelight change with its releases: a test that needs
// one gives its own list (src/extensions/bundled.test.tsx).
vi.mock("@/extensions/bundled-extensions.json", () => ({ default: { extensions: [] } }));

// `globals` is off, so Testing Library can't install its own auto-cleanup.
afterEach(cleanup);

// How long findBy and waitFor look before they say what is missing. They answer as
// soon as it is there; their own limit of 1 s is less than a busy computer can keep a
// worker waiting. Under the 5 s a test has, so theirs is the message that shows.
configure({ asyncUtilTimeout: 4_000 });

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView(): void {};
}

// user-event probes hasPointerCapture before every pointer gesture, so the
// three have to agree with each other rather than each being a no-op.
if (!Element.prototype.setPointerCapture) {
  const captured = new WeakMap<Element, Set<number>>();
  Element.prototype.setPointerCapture = function setPointerCapture(
    pointerId: number,
  ): void {
    const ids = captured.get(this) ?? new Set<number>();
    ids.add(pointerId);
    captured.set(this, ids);
  };
  Element.prototype.releasePointerCapture = function releasePointerCapture(
    pointerId: number,
  ): void {
    captured.get(this)?.delete(pointerId);
  };
  Element.prototype.hasPointerCapture = function hasPointerCapture(
    pointerId: number,
  ): boolean {
    return captured.get(this)?.has(pointerId) ?? false;
  };
}

// jsdom has no Web Animations API; the store's browse cards animate in on mount.
if (!Element.prototype.animate) {
  Element.prototype.animate = function animate(): Animation {
    return { cancel(): void {} } as Animation;
  };
}
