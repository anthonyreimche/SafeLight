// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A collapsible Section's header is one button that folds the body away, so it
// is reachable by keyboard and announced as expanded or not. Its `right` control
// sits beside that button, never inside it, so using it never folds the section.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Section } from "./ui-kit";
import type { SectionProps } from "./api/components";

describe("Section", () => {
  it("stays a plain header without collapsible", () => {
    render(
      <Section title="Folders">
        <p>Body</p>
      </Section>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("ignores open and defaultOpen without collapsible", () => {
    render(
      <Section title="Folders" open={false} defaultOpen={false}>
        <p>Body</p>
      </Section>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("puts titleTip on the header title", () => {
    render(
      <Section title="Folders" titleTip="Folders this catalog reads" right={<button type="button">Add</button>}>
        <p>Body</p>
      </Section>,
    );
    expect(screen.getByText("Folders").getAttribute("title")).toBe("Folders this catalog reads");
    expect(screen.getByRole("button", { name: "Add" }).hasAttribute("title")).toBe(false);
  });
});

describe("Section collapsible", () => {
  const props: SectionProps = { title: "Presets", collapsible: true, children: <p>Body</p> };

  it("renders the header as a button announced as expanded", () => {
    render(<Section {...props} />);
    const header = screen.getByRole("button", { name: "Presets" });
    expect(header.getAttribute("type")).toBe("button");
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("folds and unfolds the body on click", () => {
    const onOpenChange = vi.fn();
    render(<Section {...props} onOpenChange={onOpenChange} />);
    const header = screen.getByRole("button", { name: "Presets" });
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Body")).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Body")).toBeTruthy();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("starts folded with defaultOpen false", () => {
    render(<Section {...props} defaultOpen={false} />);
    expect(screen.getByRole("button", { name: "Presets" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("follows open when controlled, and asks for the change", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<Section {...props} open={false} onOpenChange={onOpenChange} />);
    const header = screen.getByRole("button", { name: "Presets" });
    fireEvent.click(header);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Body")).toBeNull();
    rerender(<Section {...props} open onOpenChange={onOpenChange} />);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("keeps the right control outside the header button", () => {
    const onAdd = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <Section
        {...props}
        onOpenChange={onOpenChange}
        right={
          <button type="button" onClick={onAdd}>
            Add
          </button>
        }
      />,
    );
    const header = screen.getByRole("button", { name: "Presets" });
    const add = screen.getByRole("button", { name: "Add" });
    expect(header.contains(add)).toBe(false);
    fireEvent.click(add);
    expect(onAdd).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText("Body")).toBeTruthy();
  });

  it("puts titleTip on the header button", () => {
    render(<Section {...props} titleTip="Saved looks for this photo" />);
    expect(screen.getByRole("button", { name: "Presets" }).getAttribute("title")).toBe("Saved looks for this photo");
  });

  it("hides the marker from screen readers", () => {
    render(<Section {...props} />);
    const header = screen.getByRole("button", { name: "Presets" });
    const marker = header.querySelector("[aria-hidden='true']");
    expect(marker?.textContent).toBe("▾");
    fireEvent.click(header);
    expect(marker?.textContent).toBe("▸");
  });
});
