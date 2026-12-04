// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's Checkbox stays a native input, so input-styling extensions and the
// browser's own mixed state reach it. A mixed box is indeterminate, and a click
// on it asks for true, as a native checkbox's does.

import { useState } from "react";
import { flushSync } from "react-dom";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Checkbox } from "./ui-kit";
import type { CheckboxProps } from "./api/components";

const noop = () => {};

function box(): HTMLInputElement {
  return screen.getByRole("checkbox") as HTMLInputElement;
}

describe("Checkbox", () => {
  it("renders a native checkbox named by its label, in core's row look", () => {
    const { container } = render(<Checkbox checked onChange={noop} label="Show all" />);
    const input = screen.getByRole("checkbox", { name: "Show all" }) as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.type).toBe("checkbox");
    expect(input.checked).toBe(true);
    expect(input.indeterminate).toBe(false);
    const label = container.firstElementChild as HTMLElement;
    expect(label.tagName).toBe("LABEL");
    expect(label.contains(input)).toBe(true);
    const cls = label.className.split(" ");
    expect(cls).toEqual(expect.arrayContaining(["sl-checkbox", "text-[11px]", "text-text-secondary", "cursor-pointer"]));
  });

  it("reports the next state on a click", () => {
    const onChange = vi.fn();
    render(<Checkbox checked={false} onChange={onChange} label="Show all" />);
    fireEvent.click(box());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("shows mixed as an unchecked, indeterminate box", () => {
    render(<Checkbox checked="mixed" onChange={noop} label="Holiday" />);
    expect(box().checked).toBe(false);
    expect(box().indeterminate).toBe(true);
  });

  it("asks for true when a mixed box is clicked", () => {
    const onChange = vi.fn();
    render(<Checkbox checked="mixed" onChange={onChange} label="Holiday" />);
    fireEvent.click(box());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("stays mixed when the owner keeps it mixed after a click", () => {
    render(<Checkbox checked="mixed" onChange={noop} label="Holiday" />);
    fireEvent.click(box());
    expect(box().indeterminate).toBe(true);
    expect(box().checked).toBe(false);
  });

  it("follows the owner's state between mixed, on and off", () => {
    function Owner() {
      const [state, setState] = useState<CheckboxProps["checked"]>("mixed");
      return <Checkbox checked={state} onChange={(next) => setState(next ? true : false)} label="Holiday" />;
    }
    render(<Owner />);
    fireEvent.click(box());
    expect(box().indeterminate).toBe(false);
    expect(box().checked).toBe(true);
    fireEvent.click(box());
    expect(box().checked).toBe(false);
  });

  it("settles when the owner's update renders inside the change handler", () => {
    function Owner() {
      const [state, setState] = useState<CheckboxProps["checked"]>("mixed");
      return <Checkbox checked={state} onChange={(next) => flushSync(() => setState(next))} label="Holiday" />;
    }
    render(<Owner />);
    fireEvent.click(box());
    expect(box().checked).toBe(true);
    expect(box().indeterminate).toBe(false);
  });

  it("clears the mixed state when the owner settles it", () => {
    const { rerender } = render(<Checkbox checked="mixed" onChange={noop} label="Holiday" />);
    rerender(<Checkbox checked onChange={noop} label="Holiday" />);
    expect(box().indeterminate).toBe(false);
    expect(box().checked).toBe(true);
  });

  it("takes an aria-label when there is no visible label", () => {
    render(<Checkbox checked={false} onChange={noop} ariaLabel="Include Basic" />);
    expect(screen.getByRole("checkbox", { name: "Include Basic" })).toBeTruthy();
  });

  it("puts its tooltip over the label and the box", () => {
    const { container } = render(
      <Checkbox checked={false} onChange={noop} label="Holiday" title="Some selected photos are in it" />,
    );
    expect((container.firstElementChild as HTMLElement).getAttribute("title")).toBe("Some selected photos are in it");
  });

  it("when disabled, dims, ignores clicks and keeps its tooltip", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <Checkbox checked={false} onChange={onChange} label="Holiday" title="Select a photo first" disabled />,
    );
    const label = container.firstElementChild as HTMLElement;
    expect(box().disabled).toBe(true);
    expect(label.className.split(" ")).toContain("opacity-45");
    expect(label.className.split(" ")).not.toContain("cursor-pointer");
    expect(label.getAttribute("title")).toBe("Select a photo first");
    await userEvent.click(box());
    await userEvent.click(screen.getByText("Holiday"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
