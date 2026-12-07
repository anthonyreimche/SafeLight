// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The registered brush tips as a painter offers them (api.develop.BrushTipPicker):
// the round brush first, then each tip's thumbnail, those with a group filed
// under its heading, the picked one in the selected tint.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrushTipContribution } from "@/extensions/api/contributions";
import { brushTipThumbnail } from "./brush-tip-thumbnail";
import { BrushTipPicker } from "./BrushTipPicker";

const shape = (fill = 255) => ({ width: 2, height: 2, data: new Uint8Array(4).fill(fill) });
const tip = (id: string, group?: string, fill?: number): BrushTipContribution => ({
  id,
  label: id.toUpperCase(),
  alpha: shape(fill),
  ...(group ? { group } : {}),
});

let drawn = 0;

beforeEach(() => {
  drawn = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {
          drawn++;
        },
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) {
    return `data:image/png;base64,${this.width}x${this.height}#${drawn}`;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("brushTipThumbnail", () => {
  it("draws a tip once at an edge, and again for a tip registered over it with a new shape", () => {
    const a = tip("acme.a");
    const url = brushTipThumbnail(a);
    expect(url).toMatch(/^data:image\/png/);
    expect(brushTipThumbnail({ ...a, label: "Renamed" })).toBe(url);
    expect(drawn).toBe(1);
    expect(brushTipThumbnail({ ...a, alpha: shape(128) })).not.toBe(url);
    expect(drawn).toBe(2);
    brushTipThumbnail(a, 16);
    expect(drawn).toBe(3);
  });

  it("is empty where the window can't draw", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
    expect(brushTipThumbnail(tip("acme.none"))).toBe("");
  });

  it("is empty for a shape with no pixels or too few values", () => {
    expect(brushTipThumbnail({ ...tip("acme.flat"), alpha: { width: 0, height: 2, data: new Uint8Array(0) } })).toBe("");
    expect(brushTipThumbnail({ ...tip("acme.short"), alpha: { width: 2, height: 2, data: new Uint8Array(3) } })).toBe("");
  });

  it("draws at the default edge for an edge that isn't a number", () => {
    const t = tip("acme.nan");
    expect(brushTipThumbnail(t, Number.NaN)).toBe(brushTipThumbnail(t));
    expect(drawn).toBe(1);
  });
});

describe("BrushTipPicker", () => {
  const tips = [tip("acme.a"), tip("acme.cloud", "Clouds"), tip("acme.b"), tip("acme.fog", "Fog"), tip("acme.cloud2", "Clouds")];

  it("offers Round, then the ungrouped tips, then each group under its heading", () => {
    render(<BrushTipPicker tips={tips} value={null} onChange={() => {}} />);
    const names = screen.getAllByRole("radio").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Round", "ACME.A", "ACME.B", "ACME.CLOUD", "ACME.CLOUD2", "ACME.FOG"]);
    expect(screen.getByText("Clouds")).toBeTruthy();
    expect(screen.getByText("Fog")).toBeTruthy();
  });

  it("marks the picked tip, and Round for none or a tip no longer registered", () => {
    const { rerender } = render(<BrushTipPicker tips={tips} value="acme.b" onChange={() => {}} />);
    const pressed = () => screen.getAllByRole("radio").filter((b) => b.getAttribute("aria-checked") === "true");
    expect(pressed().map((b) => b.getAttribute("aria-label"))).toEqual(["ACME.B"]);
    expect(pressed()[0].className).toContain("sl-row-selected");
    rerender(<BrushTipPicker tips={tips} value="gone.tip" onChange={() => {}} />);
    expect(pressed().map((b) => b.getAttribute("aria-label"))).toEqual(["Round"]);
  });

  it("is one radio group across its groups, the arrows picking the next tip", () => {
    const onChange = vi.fn();
    render(<BrushTipPicker tips={tips} value="acme.b" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Brush tip" })).toBeTruthy();
    const b = screen.getByRole("radio", { name: "ACME.B" });
    expect(screen.getAllByRole("radio").filter((r) => r.tabIndex === 0)).toEqual([b]);
    b.focus();
    fireEvent.keyDown(b, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "ACME.CLOUD" }));
    expect(onChange).toHaveBeenLastCalledWith("acme.cloud", tips[1]);
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith(null, null);
  });

  it("hands back the tip picked, with its settings, or null for Round", () => {
    const onChange = vi.fn();
    const withBrush = { ...tip("acme.brushy"), brush: { spacing: 0.3 } };
    render(<BrushTipPicker tips={[withBrush]} value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "ACME.BRUSHY" }));
    expect(onChange).toHaveBeenLastCalledWith("acme.brushy", withBrush);
    fireEvent.click(screen.getByRole("radio", { name: "Round" }));
    expect(onChange).toHaveBeenLastCalledWith(null, null);
  });

  it("shows each tip as its thumbnail over the theme's text colour, named in its tooltip", () => {
    render(<BrushTipPicker tips={[tip("acme.a")]} value={null} onChange={() => {}} roundTitle="Round brush" />);
    const button = screen.getByRole("radio", { name: "ACME.A" });
    expect(button.getAttribute("title")).toBe("ACME.A");
    const thumb = button.firstElementChild as HTMLElement;
    expect(thumb.style.maskImage).toContain("data:image/png");
    expect(thumb.className).toContain("bg-text-primary");
    expect(screen.getByRole("radio", { name: "Round" }).getAttribute("title")).toBe("Round brush");
  });
});
