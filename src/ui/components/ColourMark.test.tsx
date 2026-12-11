// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #369: a coloured marker (a colour label, a mixer's colour, a status) is a
// thin ring in its colour, so a row of them puts little colour beside the
// photo. It fills only to show the one that is chosen or on.

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ColourMark } from "./ColourMark";

const mark = (el: HTMLElement) => el.firstElementChild as HTMLElement;

describe("ColourMark", () => {
  it("is a ring in its colour with an empty centre", () => {
    const { container } = render(<ColourMark colour="#e74c3c" />);
    const m = mark(container);
    expect(m.style.borderColor).toBe("rgb(231, 76, 60)");
    expect(m.style.borderStyle).toBe("solid");
    expect(m.style.backgroundColor).toBe("transparent");
    expect(m.classList.contains("rounded-full")).toBe(true);
  });

  it("fills in its colour when filled", () => {
    const { container } = render(<ColourMark colour="#e74c3c" filled />);
    expect(mark(container).style.backgroundColor).toBe("rgb(231, 76, 60)");
  });

  it("takes any CSS colour, such as a theme token", () => {
    const { container } = render(<ColourMark colour="var(--color-label-red)" filled />);
    expect(mark(container).style.borderColor).toBe("var(--color-label-red)");
    expect(mark(container).style.backgroundColor).toBe("var(--color-label-red)");
  });

  it("is 10 px by default, never shrinks, and is hidden from a screen reader", () => {
    const { container } = render(<ColourMark colour="red" />);
    const m = mark(container);
    expect(m.style.width).toBe("10px");
    expect(m.style.height).toBe("10px");
    expect(m.classList.contains("shrink-0")).toBe(true);
    expect(m.getAttribute("aria-hidden")).toBe("true");
  });

  it("takes a size", () => {
    const { container } = render(<ColourMark colour="red" size={7} />);
    expect(mark(container).style.width).toBe("7px");
  });
});
