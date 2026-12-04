// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's NumberInput keeps what is typed while it is edited and reports only
// numbers: "-", "" and "-." never reach onChange as 0, a value outside min/max
// waits for the edit to end and lands clamped, and text that isn't a number
// gives the last value back when the field is left.

import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NumberInput } from "./ui-kit";
import type { NumberInputProps } from "./api/components";

type Harness = Omit<NumberInputProps, "value" | "onChange"> & {
  initial: number;
  onChange: (value: number) => void;
};

function Held({ initial, onChange, ...rest }: Harness) {
  const [value, setValue] = useState(initial);
  return (
    <NumberInput
      aria-label="Amount"
      value={value}
      onChange={(v) => {
        onChange(v);
        setValue(v);
      }}
      {...rest}
    />
  );
}

function field(): HTMLInputElement {
  return screen.getByLabelText("Amount") as HTMLInputElement;
}

describe("NumberInput", () => {
  it("keeps a leading minus while typing and never reports 0 for it", async () => {
    const onChange = vi.fn();
    render(<Held initial={5} onChange={onChange} />);
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "-30");
    expect(field().value).toBe("-30");
    expect(onChange.mock.calls.map(([v]) => v)).toEqual([-3, -30]);
  });

  it("reports nothing for a cleared field and shows the last value again on blur", async () => {
    const onChange = vi.fn();
    render(<Held initial={12} onChange={onChange} />);
    const user = userEvent.setup();
    await user.clear(field());
    expect(field().value).toBe("");
    await user.type(field(), "-.");
    expect(field().value).toBe("-.");
    await user.tab();
    expect(onChange).not.toHaveBeenCalled();
    expect(field().value).toBe("12");
  });

  it("holds a value outside min/max until the edit ends, then lands it clamped", async () => {
    const onChange = vi.fn();
    render(<Held initial={50} min={0} max={100} onChange={onChange} />);
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "250");
    expect(field().value).toBe("250");
    expect(onChange.mock.calls.map(([v]) => v)).toEqual([2, 25]);
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(100);
    expect(field().value).toBe("100");
  });

  it("waits for a value above min to be typed in full", async () => {
    const onChange = vi.fn();
    render(<Held initial={0.9} min={0.1} max={1} step={0.01} onChange={onChange} />);
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "0.85");
    expect(onChange.mock.calls.map(([v]) => v)).toEqual([0.8, 0.85]);
  });

  it("lands the clamped value on Enter and then runs the caller's onBlur", async () => {
    const calls: string[] = [];
    render(
      <Held
        initial={3}
        min={1}
        onChange={(v) => calls.push(`change ${v}`)}
        onBlur={() => calls.push("blur")}
      />,
    );
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "-4{Enter}");
    expect(calls).toEqual(["change 1", "blur"]);
    expect(field().value).toBe("1");
    expect(document.activeElement).not.toBe(field());
  });

  it("reads a comma as the decimal separator", async () => {
    const onChange = vi.fn();
    render(<Held initial={0} onChange={onChange} />);
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "1,5");
    expect(onChange).toHaveBeenLastCalledWith(1.5);
  });

  it("steps with the arrow keys by step, inside min/max", async () => {
    const onChange = vi.fn();
    render(<Held initial={0.9} max={1} step={0.05} onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(field());
    await user.keyboard("{ArrowUp}");
    expect(onChange).toHaveBeenLastCalledWith(0.95);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(onChange).toHaveBeenLastCalledWith(1);
    await user.keyboard("{ArrowDown}");
    expect(onChange).toHaveBeenLastCalledWith(0.95);
    expect(field().value).toBe("0.95");
  });

  it("lets an owner that commits from its own state in onBlur read the clamped value", async () => {
    const committed: number[] = [];
    function Owner() {
      const [edge, setEdge] = useState(2048);
      return (
        <NumberInput
          aria-label="Amount"
          value={edge}
          min={768}
          max={4096}
          onChange={setEdge}
          onBlur={() => committed.push(edge)}
        />
      );
    }
    render(<Owner />);
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), "5000{Enter}");
    await user.clear(field());
    await user.type(field(), "300");
    await user.tab();
    expect(committed).toEqual([4096, 768]);
    expect(field().value).toBe("768");
  });

  it("doesn't step a read-only field", async () => {
    const onChange = vi.fn();
    render(<Held initial={3} readOnly onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(field());
    await user.keyboard("{ArrowUp}{ArrowDown}");
    expect(onChange).not.toHaveBeenCalled();
    expect(field().value).toBe("3");
  });

  it("shows a new value from its owner once the edit has ended", () => {
    const { rerender } = render(<NumberInput aria-label="Amount" value={4} onChange={() => {}} />);
    rerender(<NumberInput aria-label="Amount" value={9} onChange={() => {}} />);
    expect(field().value).toBe("9");
  });
});
