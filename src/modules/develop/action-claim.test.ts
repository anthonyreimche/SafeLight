// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// @vitest-environment jsdom

// An extension's claim on the tool shortcuts (Delete's "mask.delete", the
// brush keys) while it has a selection, without holding the canvas: core asks
// it after the held canvas tool, and never for an action core acts on itself.

import { afterEach, describe, expect, it, vi } from "vitest";
import { actionClaimed, claimAction, setActionClaim, type ActionClaim } from "./action-claim";
import { canvasToolClaims, setCanvasTool, useCanvasToolStore } from "./canvas-tool";
import { CALLBACK_FAILURE_LIMIT, forgetCallbackFailures } from "@/extensions/guard";
import { makeScopedAPI } from "@/extensions/host";
import { unregisterExtension } from "@/extensions/registry";

const claim = (takes: readonly string[]) => ({
  wants: (action: string) => takes.includes(action),
  onAction: vi.fn((action: string) => takes.includes(action)),
});

const deleteKey = () => new KeyboardEvent("keydown", { key: "Delete", cancelable: true });

afterEach(() => {
  setActionClaim("safelight.masks", null);
  setActionClaim("acme.layers", null);
  useCanvasToolStore.setState({ held: null });
  forgetCallbackFailures("acme.layers");
});

describe("an action claim", () => {
  it("takes the tool actions it wants", () => {
    const masks = claim(["mask.delete"]);
    setActionClaim("safelight.masks", masks);
    expect(actionClaimed("mask.delete")).toBe(true);
    expect(claimAction("mask.delete")).toBe(true);
    expect(masks.onAction).toHaveBeenCalledWith("mask.delete");
  });

  it("takes nothing it doesn't want", () => {
    const masks = claim([]);
    setActionClaim("safelight.masks", masks);
    expect(actionClaimed("mask.delete")).toBe(false);
    expect(claimAction("mask.delete")).toBe(false);
    expect(masks.onAction).not.toHaveBeenCalled();
  });

  it("is never asked for an action core acts on itself", () => {
    const greedy: ActionClaim = { wants: () => true, onAction: vi.fn(() => true) };
    setActionClaim("safelight.masks", greedy);
    expect(actionClaimed("develop.undo")).toBe(false);
    expect(claimAction("develop.undo")).toBe(false);
    expect(claimAction("photo.remove")).toBe(false);
    expect(greedy.onAction).not.toHaveBeenCalled();
    expect(claimAction("brush.larger")).toBe(true);
  });

  it("asks each extension's claim in the order of their ids, whichever set it first", () => {
    const order: string[] = [];
    const taking = (owner: string): ActionClaim => ({
      wants: () => true,
      onAction: () => {
        order.push(owner);
        return true;
      },
    });
    setActionClaim("safelight.masks", taking("safelight.masks"));
    setActionClaim("acme.layers", taking("acme.layers"));
    claimAction("mask.delete");
    expect(order).toEqual(["acme.layers"]);
  });

  it("lets go of the owner's claim only", () => {
    setActionClaim("safelight.masks", claim(["mask.delete"]));
    setActionClaim("acme.layers", null);
    expect(actionClaimed("mask.delete")).toBe(true);
    setActionClaim("safelight.masks", null);
    expect(actionClaimed("mask.delete")).toBe(false);
  });

  it("takes nothing once it throws", () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken: ActionClaim = {
      wants: () => {
        throw new Error("boom");
      },
      onAction: () => {
        throw new Error("boom");
      },
    };
    setActionClaim("acme.layers", broken);
    for (let i = 0; i <= CALLBACK_FAILURE_LIMIT; i++) {
      expect(actionClaimed("mask.delete")).toBe(false);
      expect(claimAction("mask.delete")).toBe(false);
    }
    warn.mockRestore();
  });
});

// The culling handler leaves Delete to Develop while something there takes it.
describe("canvasToolClaims with an action claim", () => {
  it("claims the key for a claim that wants its action, with no canvas tool held", () => {
    setActionClaim("safelight.masks", claim(["mask.delete"]));
    expect(canvasToolClaims(deleteKey())).toBe(true);
  });

  it("claims it for neither when neither wants it", () => {
    setActionClaim("safelight.masks", claim([]));
    setCanvasTool("acme.crop", { overlay: () => null, wants: () => false });
    expect(canvasToolClaims(deleteKey())).toBe(false);
  });
});

describe("api.develop.setActionClaim", () => {
  it("sets the extension's own claim, and the extension stopping drops it", () => {
    makeScopedAPI("acme.layers").develop.setActionClaim(claim(["mask.delete"]));
    expect(actionClaimed("mask.delete")).toBe(true);
    unregisterExtension("acme.layers");
    expect(actionClaimed("mask.delete")).toBe(false);
  });
});
