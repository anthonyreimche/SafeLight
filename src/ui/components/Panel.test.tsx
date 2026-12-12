// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A collapsible Panel keeps whether it is open. A translated title changes
// with the language, so a panel names that place with an `id` (#326).

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Panel } from "./Panel";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const toggle = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

describe("Panel", () => {
  it("remembers being closed under its title", () => {
    render(<Panel title="Grain">body</Panel>);
    fireEvent.click(toggle("Grain"));
    cleanup();
    render(<Panel title="Grain">body</Panel>);
    expect(toggle("Grain").getAttribute("aria-expanded")).toBe("false");
  });

  it("remembers it under its id whatever language the title is in", () => {
    render(<Panel id="Grain" title="Grain">body</Panel>);
    fireEvent.click(toggle("Grain"));
    cleanup();
    render(<Panel id="Grain" title="Körnung">body</Panel>);
    expect(toggle("Körnung").getAttribute("aria-expanded")).toBe("false");
  });
});
