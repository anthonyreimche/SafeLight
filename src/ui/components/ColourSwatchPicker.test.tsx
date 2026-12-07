// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The compact colour control: a small swatch that shows the colour at its own
// opacity and opens core's picker parts in a popover, speaking hex in and out
// (8 digits with alpha) and leaving the value alone until the person moves it.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { uiKit } from "@/extensions/ui-kit";
import { popEscapeHandler } from "@/ui/escape-stack";
import type { ColourSwatchPickerProps } from "@/extensions/api/components";
import { ColourSwatchPicker } from "./ColourSwatchPicker";

afterEach(cleanup);

function setup(props: Partial<ColourSwatchPickerProps> = {}) {
  const onChange = vi.fn<(hex: string) => void>();
  const onCommit = vi.fn<() => void>();
  const view = render(
    <ColourSwatchPicker label="Accent colour" value="#ff000080" alpha onChange={onChange} onCommit={onCommit} {...props} />,
  );
  const swatch = screen.getByRole("button", { name: "Accent colour" });
  const open = () => fireEvent.click(swatch);
  const last = () => onChange.mock.lastCall?.[0];
  return { user: userEvent.setup(), swatch, open, onChange, onCommit, last, view };
}

const card = () => screen.queryByRole("dialog", { name: "Accent colour" });
const bar = (name: string) => screen.getByRole("slider", { name });
const slide = (name: string, value: number) => {
  fireEvent.change(bar(name), { target: { value: String(value) } });
  fireEvent.keyUp(bar(name), { key: "ArrowRight" });
};
const hex = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Accent colour hex" });

describe("ColourSwatchPicker", () => {
  it("is handed to extensions as api.ui.ColourSwatchPicker", () => {
    expect(uiKit.ColourSwatchPicker).toBe(ColourSwatchPicker);
  });

  it("shows the colour at its own opacity, over a checkerboard", () => {
    const { swatch } = setup({ value: "#11223380" });
    const fill = swatch.querySelector<HTMLElement>(".sl-colour-swatch-fill");
    expect(fill?.style.backgroundColor).toBe("rgba(17, 34, 51, 0.502)");
  });

  it("is a button that opens the picker in a popover, says so, and closes on Escape", () => {
    const { swatch, open } = setup();
    expect(swatch.getAttribute("aria-expanded")).toBe("false");
    expect(swatch.getAttribute("title")).toBe("Choose the accent colour");
    open();
    expect(card()).not.toBeNull();
    expect(swatch.getAttribute("aria-expanded")).toBe("true");
    act(() => void popEscapeHandler());
    expect(card()).toBeNull();
  });

  it("leaves the value alone until the person moves it", () => {
    const { open, onChange } = setup({ value: "#3a3a3a52" });
    open();
    expect(hex().value).toBe("#3a3a3a52");
    fireEvent.click(screen.getByRole("button", { name: "Accent colour" }));
    expect(card()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("moves the lightness on its bar, keeping the opacity, and commits", () => {
    const { open, last, onCommit } = setup({ value: "#ff000080" });
    open();
    slide("Accent colour lightness", 40);
    expect(last()).toBe("#cc000080");
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("moves hue and saturation with the arrows on the area", () => {
    const { open, last } = setup({ value: "#cc0000" });
    open();
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(bar("Accent colour hue and saturation"), { key: "ArrowRight", shiftKey: true });
    expect(last()).toBe("#cccc00");
  });

  it("sets the opacity on its own bar, dropping the alpha digits at full opacity", () => {
    const { open, last } = setup({ value: "#cc0000" });
    open();
    expect((bar("Accent colour opacity") as HTMLInputElement).value).toBe("100");
    slide("Accent colour opacity", 90);
    expect(last()).toBe("#cc0000e6");
    slide("Accent colour opacity", 100);
    expect(last()).toBe("#cc0000");
  });

  it("takes a typed hex, 8 digits with alpha, and puts back one it can't read", async () => {
    const { open, user, last, onCommit } = setup({ value: "#cc0000" });
    open();
    await user.clear(hex());
    await user.type(hex(), "#11223344{Enter}");
    expect(last()).toBe("#11223344");
    expect(onCommit).toHaveBeenCalledTimes(1);
    await user.clear(hex());
    await user.type(hex(), "#12345");
    fireEvent.blur(hex());
    expect(last()).toBe("#11223344");
  });

  it("speaks #rrggbb only without alpha: no opacity bar and no 8-digit hex", async () => {
    const { open, user, last, onChange } = setup({ value: "#cc0000", alpha: false });
    open();
    expect(screen.queryByRole("slider", { name: "Accent colour opacity" })).toBeNull();
    await user.clear(hex());
    await user.type(hex(), "#11223344{Enter}");
    expect(onChange).not.toHaveBeenCalled();
    expect(hex().value).toBe("#cc0000");
    await user.clear(hex());
    await user.type(hex(), "abc{Enter}");
    expect(last()).toBe("#aabbcc");
  });

  it("follows a value changed from outside while open", () => {
    function Outside() {
      const [value, setValue] = useState("#cc0000");
      return (
        <>
          <button type="button" onClick={() => setValue("#00ff00")}>
            Change
          </button>
          <ColourSwatchPicker label="Accent colour" value={value} alpha onChange={setValue} />
        </>
      );
    }
    render(<Outside />);
    fireEvent.click(screen.getByRole("button", { name: "Accent colour" }));
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(hex().value).toBe("#00ff00");
    expect((bar("Accent colour lightness") as HTMLInputElement).value).toBe("50");
  });

  it("keeps a grey's hue while its lightness moves", () => {
    const { open, last } = setup({ value: "#808080", alpha: false });
    open();
    slide("Accent colour lightness", 51);
    expect(last()).toBe("#828282");
  });

  it("draws its bars as core Sliders that keep their colour, since the colour is the value chosen", () => {
    const { open } = setup();
    open();
    for (const name of ["Accent colour lightness", "Accent colour opacity"]) {
      const wrap = bar(name).closest(".sl-slider-wrap");
      expect(bar(name).getAttribute("type")).toBe("range");
      expect(wrap?.querySelector<HTMLElement>(".sl-slider-track")?.style.background).toContain("linear-gradient");
    }
  });

  it("draws the area in full colour whatever the colour chosen, so white still shows every hue", () => {
    const area = (value: string) => {
      const { open, view } = setup({ value });
      open();
      const shown = bar("Accent colour hue and saturation").style.background;
      view.unmount();
      return shown;
    };
    expect(area("#ffffff")).toBe(area("#ff0000"));
    expect(area("#808080")).toBe(area("#ff0000"));
  });

  it("opens no picker while disabled", () => {
    const { swatch, open } = setup({ disabled: true });
    expect((swatch as HTMLButtonElement).disabled).toBe(true);
    open();
    expect(card()).toBeNull();
  });
});
