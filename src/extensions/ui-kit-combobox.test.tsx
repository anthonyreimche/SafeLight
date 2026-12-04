// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.ui.TextInput with `suggestions` is a combobox: the list opens under the
// field on the menu surface while focus stays in the field. api.ui.KeywordInput
// is the keyword field built on it, with each keyword as a removable chip.
// Preferences ▸ Interface ▸ Highlight the top suggestion decides whether Enter
// takes the first suggestion before any arrow key is pressed.

import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KeywordInput, TextInput, uiKit } from "./ui-kit";
import type { KeywordSuggestion, TextInputProps, TextSuggestion } from "./api/components";
import { MENU_SURFACE } from "@/ui/floating";
import { Popover } from "@/ui/components/Popover";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { resetSettings, updateSettings } from "@/state/settings-store";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  resetSettings();
});

afterEach(() => {
  resetSettings();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const BIRDS: TextSuggestion[] = [
  { value: "Eagle", context: "Nature > Birds" },
  { value: "Egret", context: "Nature > Birds" },
  { value: "Emu" },
];

type ComboProps = Partial<Omit<TextInputProps, "value" | "onChange">> & {
  initial?: string;
  onChange?: (value: string) => void;
};

function Combo({ initial = "", onChange, suggestions = BIRDS, ...rest }: ComboProps) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TextInput
        aria-label="Keyword"
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange?.(v);
        }}
        suggestions={suggestions}
        {...rest}
      />
      <button type="button">Elsewhere</button>
    </>
  );
}

const field = () => screen.getByRole("combobox", { name: "Keyword" });
const options = () => screen.queryAllByRole("option");
const highlighted = () => {
  const id = field().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent ?? null : null;
};

describe("ui.TextInput", () => {
  it("stays a plain field without suggestions", () => {
    render(<TextInput aria-label="Name" value="" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input.getAttribute("aria-expanded")).toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("shows its suggestions under the field while it has focus, on the menu surface", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listbox")).toBeNull();

    await user.click(field());
    const list = screen.getByRole("listbox");
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(field().getAttribute("aria-controls")).toBe(list.id);
    expect(field().getAttribute("aria-autocomplete")).toBe("list");
    for (const cls of MENU_SURFACE.split(" ")) expect(list.classList.contains(cls)).toBe(true);
    expect(options().map((o) => o.firstElementChild?.textContent)).toEqual(["Eagle", "Egret", "Emu"]);
    expect(document.activeElement).toBe(field());
  });

  it("opens the list as wide as the field, under it", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this instanceof HTMLInputElement
        ? new DOMRect(40, 100, 180, 24)
        : new DOMRect(0, 0, 0, 0);
    });
    render(<Combo />);
    await user.click(field());
    const list = screen.getByRole("listbox");
    expect(list.style.width).toBe("180px");
    expect(list.dataset.side).toBe("bottom");
  });

  it("shows each suggestion's context in muted text at the row's end", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    const context = screen.getAllByText("Nature > Birds")[0];
    expect(context.classList.contains("text-text-muted")).toBe(true);
    expect(options()[0].classList.contains("text-[11px]")).toBe(true);
  });

  it("shows no list while there are no suggestions", async () => {
    const user = userEvent.setup();
    render(<Combo suggestions={[]} />);
    await user.click(field());
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  it("highlights the top suggestion, and Enter takes it", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onKeyDown = vi.fn();
    render(<Combo onAccept={onAccept} onKeyDown={onKeyDown} />);
    await user.click(field());
    expect(highlighted()).toContain("Eagle");
    expect(options()[0].getAttribute("aria-selected")).toBe("true");

    await user.keyboard("{Enter}");
    expect(onAccept).toHaveBeenCalledWith("Eagle");
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("moves the highlight with the arrows, round from either end", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    await user.keyboard("{ArrowDown}");
    expect(highlighted()).toContain("Egret");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(highlighted()).toContain("Eagle");
    await user.keyboard("{ArrowUp}");
    expect(highlighted()).toContain("Emu");
  });

  it("takes a suggestion clicked, keeping focus in the field", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(<Combo onAccept={onAccept} />);
    await user.click(field());
    await user.click(screen.getByText("Emu"));
    expect(onAccept).toHaveBeenCalledWith("Emu");
    expect(document.activeElement).toBe(field());
  });

  it("puts the suggestion in the field when there's no onAccept", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(field()).toHaveProperty("value", "Egret");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Esc without the key reaching onKeyDown, and opens again on typing", async () => {
    const user = userEvent.setup();
    const onKeyDown = vi.fn();
    render(<Combo onKeyDown={onKeyDown} />);
    await user.click(field());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onKeyDown).not.toHaveBeenCalled();

    await user.keyboard("E");
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("opens again on ↓ after Esc", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    await user.keyboard("{Escape}{ArrowDown}");
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("passes Enter on to onKeyDown while the list is shut", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onKeyDown = vi.fn();
    render(<Combo onAccept={onAccept} onKeyDown={onKeyDown} />);
    await user.click(field());
    await user.keyboard("{Escape}{Enter}");
    expect(onAccept).not.toHaveBeenCalled();
    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: "Enter" }));
  });

  it("leaves on Tab without taking the top suggestion", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(<Combo onAccept={onAccept} />);
    await user.click(field());
    await user.tab();
    expect(onAccept).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("takes on Tab a suggestion moved to with the arrows", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(<Combo onAccept={onAccept} />);
    await user.click(field());
    await user.keyboard("{ArrowDown}");
    await user.tab();
    expect(onAccept).toHaveBeenCalledWith("Egret");
    expect(document.activeElement).toBe(field());
  });

  it("scrolls the row the arrows move to into view", async () => {
    const user = userEvent.setup();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    render(<Combo />);
    await user.click(field());
    scrolled.mockClear();
    await user.keyboard("{ArrowUp}");
    expect(scrolled).toHaveBeenCalled();
    expect(scrolled.mock.contexts.at(-1)).toBe(document.getElementById(field().getAttribute("aria-activedescendant")!));
  });

  it("keeps focus in the field on a press in the list between its rows", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    const list = screen.getByRole("listbox");
    expect(list.hasAttribute("tabindex")).toBe(false);
    expect(fireEvent.mouseDown(list)).toBe(false);
  });

  it("closes when the field loses focus", async () => {
    const user = userEvent.setup();
    render(<Combo />);
    await user.click(field());
    await user.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("shows no list while disabled", () => {
    render(<Combo disabled />);
    act(() => field().focus());
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  describe("with Highlight the top suggestion off", () => {
    beforeEach(() => updateSettings({ highlightTopSuggestion: false }));

    it("highlights nothing until ↓, so Enter keeps what was typed", async () => {
      const user = userEvent.setup();
      const onAccept = vi.fn();
      const onKeyDown = vi.fn();
      render(<Combo onAccept={onAccept} onKeyDown={onKeyDown} />);
      await user.click(field());
      expect(screen.getByRole("listbox")).toBeTruthy();
      expect(highlighted()).toBeNull();

      await user.keyboard("{Enter}");
      expect(onAccept).not.toHaveBeenCalled();
      expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: "Enter" }));
    });

    it("starts the highlight at the top on ↓ and at the bottom on ↑", async () => {
      const user = userEvent.setup();
      render(<Combo />);
      await user.click(field());
      await user.keyboard("{ArrowDown}");
      expect(highlighted()).toContain("Eagle");
      await user.keyboard("{Escape}E{ArrowUp}");
      expect(highlighted()).toContain("Emu");
    });
  });
});

const VOCABULARY: KeywordSuggestion[] = [
  { value: "Bird", count: 2 },
  { value: "Seabird", count: 40 },
  { value: "Birch", count: 5 },
  { value: "Sunset", count: 9 },
  { value: "birthday", count: 1 },
];

function Keywords(props: {
  initial?: string[];
  suggestions?: KeywordSuggestion[];
  onAdd?: (k: string) => void;
  onRemove?: (k: string) => void;
  tone?: "neutral" | "accent";
  removeLabel?: (k: string) => string;
}) {
  const [values, setValues] = useState(props.initial ?? []);
  return (
    <KeywordInput
      values={values}
      onAdd={(k) => {
        props.onAdd?.(k);
        setValues((v) => [...v, k]);
      }}
      onRemove={(k) => {
        props.onRemove?.(k);
        setValues((v) => v.filter((x) => x !== k));
      }}
      suggestions={props.suggestions ?? VOCABULARY}
      placeholder="Add keyword…"
      tone={props.tone}
      removeLabel={props.removeLabel}
    />
  );
}

const keywordField = () => screen.getByRole("combobox", { name: "Add keyword…" });
const chips = () => [...document.querySelectorAll(".sl-chip")].map((c) => c.firstChild?.textContent);

describe("ui.KeywordInput", () => {
  it("is in the kit", () => {
    expect(uiKit.KeywordInput).toBe(KeywordInput);
    expect(uiKit.TextInput).toBe(TextInput);
  });

  it("shows each keyword as a chip with an ✕", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    render(<Keywords initial={["Sunset", "Beach"]} onRemove={onRemove} />);
    expect(chips()).toEqual(["Sunset", "Beach"]);
    expect(document.querySelector(".sl-chip-accent")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove Beach" }));
    expect(onRemove).toHaveBeenCalledWith("Beach");
    expect(chips()).toEqual(["Sunset"]);
  });

  it("takes the chips' tone and ✕ name", () => {
    render(<Keywords initial={["Sunset"]} tone="accent" removeLabel={(k) => `Remove ${k} from keyword filter`} />);
    expect(document.querySelector(".sl-chip-accent")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Remove Sunset from keyword filter" })).toBeTruthy();
  });

  it("adds what's typed on Enter, trimmed, and clears the field", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords onAdd={onAdd} suggestions={[]} />);
    await user.type(keywordField(), "  Harbour {Enter}");
    expect(onAdd).toHaveBeenCalledWith("Harbour");
    expect(keywordField()).toHaveProperty("value", "");
  });

  it("adds what's typed on a comma, even with a suggestion highlighted", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords onAdd={onAdd} />);
    await user.type(keywordField(), "bir,");
    expect(onAdd).toHaveBeenCalledWith("bir");
    expect(keywordField()).toHaveProperty("value", "");
  });

  it("adds each keyword of a pasted list", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords onAdd={onAdd} suggestions={[]} />);
    await user.click(keywordField());
    await user.paste("Harbour, Fog ,, Dawn");
    await user.keyboard("{Enter}");
    expect(onAdd.mock.calls.map((c) => c[0])).toEqual(["Harbour", "Fog", "Dawn"]);
  });

  it("never adds a keyword already there, whatever its case", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords initial={["Sunset"]} onAdd={onAdd} suggestions={[]} />);
    await user.type(keywordField(), "sunset{Enter}");
    expect(onAdd).not.toHaveBeenCalled();
    expect(keywordField()).toHaveProperty("value", "");
  });

  it("suggests the keywords containing what's typed, those starting with it first, then by count", async () => {
    const user = userEvent.setup();
    render(<Keywords initial={["Bird"]} />);
    await user.type(keywordField(), "bir");
    const rows = options().map((o) => [o.firstElementChild?.textContent, o.lastElementChild?.textContent]);
    expect(rows).toEqual([
      ["Birch", "5"],
      ["birthday", "1"],
      ["Seabird", "40"],
    ]);
  });

  it("suggests a keyword matching what's typed exactly before any longer one", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords onAdd={onAdd} suggestions={[{ value: "Sunset", count: 50 }, { value: "Sun", count: 1 }]} />);
    await user.type(keywordField(), "sun");
    expect(options().map((o) => o.firstElementChild?.textContent)).toEqual(["Sun", "Sunset"]);
    await user.keyboard("{Enter}");
    expect(onAdd).toHaveBeenCalledWith("Sun");
  });

  it("suggests at most eight", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, i) => ({ value: `Tag ${i}`, count: i }));
    render(<Keywords suggestions={many} />);
    await user.type(keywordField(), "tag");
    expect(options()).toHaveLength(8);
    expect(options()[0].firstElementChild?.textContent).toBe("Tag 11");
  });

  it("suggests nothing until something is typed", async () => {
    const user = userEvent.setup();
    render(<Keywords />);
    await user.click(keywordField());
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("adds the highlighted suggestion on Enter", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<Keywords onAdd={onAdd} />);
    await user.type(keywordField(), "sun{Enter}");
    expect(onAdd).toHaveBeenCalledWith("Sunset");
    expect(keywordField()).toHaveProperty("value", "");
    expect(chips()).toEqual(["Sunset"]);
  });

  it("removes the last keyword on Backspace in the empty field", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    render(<Keywords initial={["Sunset", "Beach"]} onRemove={onRemove} />);
    await user.click(keywordField());
    await user.keyboard("{Backspace}");
    expect(onRemove).toHaveBeenCalledWith("Beach");
    await user.type(keywordField(), "x{Backspace}");
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("hands its field to inputRef, for a shortcut to focus", () => {
    function Focusable() {
      const ref = useRef<HTMLInputElement>(null);
      return (
        <>
          <KeywordInput values={[]} onAdd={() => {}} onRemove={() => {}} ariaLabel="Keywords" inputRef={ref} />
          <button type="button" onClick={() => ref.current?.focus()}>
            Focus
          </button>
        </>
      );
    }
    render(<Focusable />);
    act(() => screen.getByRole("button", { name: "Focus" }).click());
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Keywords" }));
  });
});

describe("a suggestion list inside a Popover", () => {
  function InPopover({ onClose }: { onClose: () => void }) {
    useKeyboardShortcuts();
    const anchor = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={anchor} type="button">
          Keywords
        </button>
        <Popover open onClose={onClose} ariaLabel="Keywords" anchor={anchor}>
          <Keywords />
        </Popover>
      </>
    );
  }

  it("closes on the first Esc and keeps the text; the next Esc closes the Popover", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<InPopover onClose={onClose} />);
    await user.type(keywordField(), "bir");
    expect(screen.getByRole("listbox")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(keywordField()).toHaveProperty("value", "bir");
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
