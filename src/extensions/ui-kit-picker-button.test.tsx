// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ui.PickerButton: the one eyedropper button every colour tool shows. Core
// owns its label and icon so no extension names it differently; the tool says
// what its pick does in the tooltip, and the pressed look is the Button's.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PickerButton, uiKit } from "./ui-kit";

describe("ui.PickerButton", () => {
  it("is in the kit", () => {
    expect(uiKit.PickerButton).toBe(PickerButton);
  });

  it("is labelled Picker with core's eyedropper and the tool's tooltip", () => {
    render(<PickerButton title="Mark a colour on the graph" active={false} onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Picker" });
    expect(button.title).toBe("Mark a colour on the graph");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("says whether it is pressed, in the active Button's look", () => {
    const { rerender } = render(<PickerButton title="t" active onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Picker" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.classList.contains("bg-slider-fill")).toBe(true);
    rerender(<PickerButton title="t" active={false} onClick={() => {}} />);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.classList.contains("bg-slider-fill")).toBe(false);
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(<PickerButton title="t" active={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Picker" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("sets its label on one line, sm by default", () => {
    render(<PickerButton title="t" active={false} onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Picker" });
    expect(button.classList.contains("whitespace-nowrap")).toBe(true);
    expect(button.classList.contains("text-[10px]")).toBe(true);
  });

  it("shows its dots while busy, such as a pick waiting for its first sample, and keeps its name", () => {
    const { rerender } = render(<PickerButton title="t" active onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Picker" }).querySelector(".sl-dots")).toBeNull();
    rerender(<PickerButton title="t" active busy onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Picker" });
    expect(button.querySelector(".sl-dots")).not.toBeNull();
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("takes the md size and dims when disabled", () => {
    render(<PickerButton title="t" size="md" disabled active={false} onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Picker" }) as HTMLButtonElement;
    expect(button.classList.contains("text-[11px]")).toBe(true);
    expect(button.disabled).toBe(true);
  });
});
