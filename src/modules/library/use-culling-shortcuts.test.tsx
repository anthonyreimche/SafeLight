// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The culling keys are a capture-phase window listener, so unlike the native
// confirm they replaced, an open in-app dialogue does not stop them: the first
// block pins that the shortcuts stand down while one is showing. The later
// blocks characterize the rest of the handler: which photos a key acts on, the
// grid-row stride, text-field and mask-tool deference, and the ref-counted
// listener shared by every mounted photo surface.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import type { CatalogPhoto, ColorLabel, FlagStatus } from "@/catalog/types";
import { photo } from "@/catalog/stored-edit.fixtures";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { setCanvasTool, useCanvasToolStore } from "@/modules/develop/canvas-tool";
import { KEY_ACTIONS, getBinding, resetBinding, setBinding } from "@/state/keybindings-store";
import { useSettings } from "@/state/settings-store";
import { useDevelopClipboard } from "@/state/develop-clipboard";
import { useUIStore } from "@/state/ui-store";
import { useNotifications } from "@/state/notification-store";
import { popEscapeHandler } from "@/ui/escape-stack";
import { alertDialog, ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { ContextMenu } from "@/ui/components/ContextMenu";
import { usePhotoOption } from "@/ui/components/use-photo-option";
import { normalizeParams } from "@/catalog/types";
import { registerLibraryGrouping, unregisterExtension } from "@/extensions/registry";
import { List, ListRow } from "@/extensions/ui-kit";
import { CopySettingsDialog } from "./CopySettingsDialog";
import { RenamePhotoDialog } from "./RenamePhotoDialog";
import { NO_FILTER } from "./visible-photos";
import { groupsOf } from "./photo-groups";
import { visibleList } from "./photo-navigation";
import {
  cullingShortcutsMounted,
  FOCUS_KEYWORD_INPUT_EVENT,
  removeConfirmMessage,
  useCullingShortcuts,
} from "./use-culling-shortcuts";

const pasteSettingsSpy = vi.fn(async (_ids: string[], _clip: unknown): Promise<void> => {});
vi.mock("@/catalog/paste-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/catalog/paste-settings")>()),
  pasteSettings: (ids: string[], clip: unknown) => pasteSettingsSpy(ids, clip),
}));

// The disk actions' own work, which the keys hand their photos to.
const disk = vi.hoisted(() => ({
  trash: vi.fn(async (_ids: string[]) => null),
  reveal: vi.fn(async (_id: string) => ({ ok: true as const })),
}));
vi.mock("./delete-from-disk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./delete-from-disk")>()),
  confirmAndDeleteFromDisk: disk.trash,
}));
vi.mock("@/project/folder-ops", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/project/folder-ops")>()),
  revealPhoto: disk.reveal,
}));
vi.mock("@/project/native-fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/project/native-fs")>()),
  isNativeFS: () => true,
}));

const removePhotos = vi.fn(async (_ids: string[]): Promise<void> => {});
const applyRating = vi.fn(
  async (_ids: string[], _rating: number): Promise<void> => {},
);

// Keys go to whatever holds focus, as in the app: the dialogue's confirm button
// while a card is open, the body otherwise.
function press(key: string, init: KeyboardEventInit = {}): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
}

beforeEach(() => {
  removePhotos.mockClear();
  applyRating.mockClear();
  pasteSettingsSpy.mockClear();
  useCatalogStore.setState({
    photos: [photo("a"), photo("b")],
    selectedIds: new Set(["a"]),
    activePhotoId: "a",
    removePhotos,
    applyRating,
  });
  render(<ConfirmDialogHost />);
  renderHook(() => useCullingShortcuts());
});

// The dialogue queue is module state: close whatever a spec left open (several
// end with a card showing) so it can't surface in the next one. Each close can
// mount the next queued card, so the escape stack is popped a few times.
afterEach(() => {
  for (let i = 0; i < 4; i++) act(() => void popEscapeHandler());
});

describe("culling shortcuts while an in-app dialogue is open", () => {
  it("rates the selection when no dialogue is open", () => {
    press("3");
    expect(applyRating).toHaveBeenCalledWith(["a"], 3);
  });

  it("pressing Delete twice opens one confirmation, not two", async () => {
    const user = userEvent.setup();
    press("Delete");
    screen.getByRole("dialog", { name: "Remove from catalogue" });
    press("Delete");
    press("Delete", { repeat: true });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removePhotos).not.toHaveBeenCalled();
  });

  it("says the file stays on disk while the photo and its edits leave the catalogue", () => {
    press("Delete");
    const dialog = screen.getByRole("dialog", { name: "Remove from catalogue" });
    expect(dialog.textContent).toMatch(/original file on disk won't be deleted/);
    expect(dialog.textContent).toMatch(/edits, ratings and labels/);
  });

  it("asks as a destructive action, with Cancel focused", () => {
    press("Delete");
    const dialog = screen.getByRole("dialog", { name: "Remove from catalogue" });
    expect(within(dialog).getByRole("button", { name: "Remove" }).className).toContain("bg-danger");
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
  });

  it("still holds when focus has left the dialogue", () => {
    press("Delete");
    screen.getByRole("dialog", { name: "Remove from catalogue" });
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    fireEvent.keyDown(document.body, { key: "Delete" });
    fireEvent.keyDown(document.body, { key: "3" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("ignores a rating key while a confirmation is open", () => {
    press("Delete");
    screen.getByRole("dialog", { name: "Remove from catalogue" });
    press("3");
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("ignores a rating key while an alert is open", () => {
    act(() => {
      void alertDialog({ title: "Export data", message: "Done." });
    });
    screen.getByRole("alertdialog", { name: "Export data" });
    press("3");
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("works again once the dialogue is answered", async () => {
    const user = userEvent.setup();
    press("Delete");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(removePhotos).not.toHaveBeenCalled();

    press("3");
    expect(applyRating).toHaveBeenCalledWith(["a"], 3);

    press("Delete");
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(removePhotos).toHaveBeenCalledTimes(1);
    expect(removePhotos).toHaveBeenCalledWith(["a"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// A focused checkbox or button isn't a text field, so the text-entry deferral
// alone would let 1-5 or Backspace act on the selection behind these dialogues.
describe("culling shortcuts behind the Copy settings and Rename dialogues", () => {
  it("ignores rating and remove keys after a checkbox in Copy settings is clicked", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <CopySettingsDialog
        params={normalizeParams({ exposure: 1.2 })}
        paramBag={{}}
        sourceName="IMG_0001.NEF"
        onCopy={() => {}}
        onCancel={() => {}}
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: /^Exposure/ }));
    press("3");
    press("Backspace");
    expect(applyRating).not.toHaveBeenCalled();
    expect(removePhotos).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Remove from catalogue" })).toBeNull();

    unmount();
    press("3");
    expect(applyRating).toHaveBeenCalledWith(["a"], 3);
  });

  it("ignores a rating key while the Rename dialogue's buttons hold focus", () => {
    render(
      <RenamePhotoDialog
        title="Rename photo"
        value="IMG_0001"
        onSubmit={() => {}}
        onCancel={() => {}}
      />,
    );
    screen.getByRole("button", { name: "Cancel" }).focus();
    press("3");
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("leaves the arrow keys to an open photo menu", () => {
    render(
      <ContextMenu
        x={10}
        y={10}
        items={[
          { label: "Open", onClick: () => {} },
          { label: "Rotate", onClick: () => {} },
        ]}
        onClose={() => {}}
      />,
    );
    press("ArrowDown");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Rotate" }));
    expect(useCatalogStore.getState().activePhotoId).toBe("a");
  });
});

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const INITIAL_CATALOG = useCatalogStore.getState();
const INITIAL_UI = useUIStore.getState();
const INITIAL_DEVELOP = useDevelopStore.getState();
const INITIAL_SETTINGS = useSettings.getState();

const MODIFIERS = [
  ["Ctrl+", "ctrlKey"],
  ["Shift+", "shiftKey"],
  ["Alt+", "altKey"],
] as const;

/** The live combo of a built-in action, so a changed default fails loudly here
 *  instead of leaving a spec pressing a dead key. */
function bound(actionId: string): string {
  if (!KEY_ACTIONS.some((a) => a.id === actionId))
    throw new Error(`no key action "${actionId}"`);
  return getBinding(actionId);
}

function keyInit(combo: string): KeyboardEventInit {
  const init: KeyboardEventInit = { bubbles: true, cancelable: true };
  let key = combo;
  for (let more = true; more; ) {
    more = false;
    for (const [prefix, flag] of MODIFIERS) {
      if (key.length > prefix.length && key.startsWith(prefix)) {
        init[flag] = true;
        key = key.slice(prefix.length);
        more = true;
      }
    }
  }
  return { ...init, key };
}

/** Dispatches a keydown at `target`; true when a handler consumed it. */
function fire(target: EventTarget, combo: string): boolean {
  const event = new KeyboardEvent("keydown", keyInit(combo));
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

function seed(
  photos: CatalogPhoto[],
  selected: string[],
  active: string | null,
): void {
  useCatalogStore.setState({
    photos,
    selectedIds: new Set(selected),
    activePhotoId: active,
  });
}

function labelled(id: string, colorLabel: ColorLabel): CatalogPhoto {
  return { ...photo(id), colorLabel };
}

describe("culling shortcuts: which photos a key acts on", () => {
  const applyColorLabel = vi.fn(
    async (_ids: string[], _label: ColorLabel): Promise<void> => {},
  );
  const applyFlag = vi.fn(
    async (_ids: string[], _flag: FlagStatus): Promise<void> => {},
  );

  beforeEach(() => {
    applyColorLabel.mockClear();
    applyFlag.mockClear();
    useCatalogStore.setState({ applyColorLabel, applyFlag });
  });
  afterEach(() => {
    useCatalogStore.setState(INITIAL_CATALOG, true);
  });

  it("rates the whole selection, ahead of the active photo", () => {
    seed([photo("a"), photo("b"), photo("c")], ["a", "b"], "c");
    expect(fire(document.body, bound("rate.3"))).toBe(true);
    expect(applyRating).toHaveBeenCalledTimes(1);
    expect(applyRating).toHaveBeenCalledWith(["a", "b"], 3);
  });

  it("rates the active photo when nothing is selected", () => {
    seed([photo("a"), photo("b"), photo("c")], [], "c");
    expect(fire(document.body, bound("rate.3"))).toBe(true);
    expect(applyRating).toHaveBeenCalledTimes(1);
    expect(applyRating).toHaveBeenCalledWith(["c"], 3);
  });

  it("does nothing, and leaves the key alone, with no selection and no active photo", () => {
    seed([photo("a"), photo("b")], [], null);
    expect(fire(document.body, bound("rate.3"))).toBe(false);
    expect(applyRating).not.toHaveBeenCalled();
  });

  it.each([
    ["rate.0", 0],
    ["rate.5", 5],
  ])("%s applies rating %i", (action, rating) => {
    seed([photo("a"), photo("b")], ["a"], "a");
    fire(document.body, bound(action));
    expect(applyRating).toHaveBeenCalledWith(["a"], rating);
  });

  it("clears the red label when every target already has it", () => {
    seed([labelled("a", "red"), labelled("b", "red"), photo("c")], ["a", "b"], "a");
    expect(fire(document.body, bound("label.red"))).toBe(true);
    expect(applyColorLabel).toHaveBeenCalledTimes(1);
    expect(applyColorLabel).toHaveBeenCalledWith(["a", "b"], "none");
  });

  it("sets the red label when the targets are mixed", () => {
    seed([labelled("a", "red"), photo("b")], ["a", "b"], "a");
    fire(document.body, bound("label.red"));
    expect(applyColorLabel).toHaveBeenCalledTimes(1);
    expect(applyColorLabel).toHaveBeenCalledWith(["a", "b"], "red");
  });

  it("sets the red label over a different label", () => {
    seed([labelled("a", "blue")], ["a"], "a");
    fire(document.body, bound("label.red"));
    expect(applyColorLabel).toHaveBeenCalledWith(["a"], "red");
  });

  it.each([
    ["flag.pick", "pick"],
    ["flag.reject", "reject"],
    ["flag.unflag", "none"],
  ] as const)("%s sets the flag %s on the selection", (action, flag) => {
    seed([photo("a"), photo("b")], ["a", "b"], "a");
    expect(fire(document.body, bound(action))).toBe(true);
    expect(applyFlag).toHaveBeenCalledWith(["a", "b"], flag);
  });
});

describe("culling shortcuts: removing from the catalogue", () => {
  beforeEach(() => {
    useSettings.setState({ confirmRemovePhotos: true });
    useCatalogStore.setState({ selectedIds: new Set(["a", "b"]) });
  });
  afterEach(() => {
    useSettings.setState(INITIAL_SETTINGS, true);
    useDevelopStore.setState(INITIAL_DEVELOP, true);
    useUIStore.setState(INITIAL_UI, true);
    useCanvasToolStore.setState({ held: null });
  });

  it("leaves Delete to the canvas tool while it would take mask.delete", () => {
    useUIStore.setState({ activeModule: "develop" });
    setCanvasTool("safelight.masks", { overlay: () => null, wants: (action) => action === "mask.delete" });
    expect(fire(document.body, bound("photo.remove"))).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removePhotos).not.toHaveBeenCalled();
  });

  it("leaves Delete to the canvas tool under whichever Develop action the key resolves to", () => {
    setBinding("mask.delete", "Shift+Delete");
    setBinding("brush.smaller", "Delete");
    useUIStore.setState({ activeModule: "develop" });
    try {
      setCanvasTool("acme.heal", { overlay: () => null, wants: (action) => action === "brush.smaller" });
      expect(fire(document.body, "Delete")).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      resetBinding("mask.delete");
      resetBinding("brush.smaller");
    }
  });

  // A tool stays held after Develop is left, and Develop's handler hands it
  // nothing while the Library shows.
  it("asks to remove in the Library while a canvas tool held in Develop would take Delete", () => {
    setCanvasTool("safelight.masks", { overlay: () => null, wants: (action) => action === "mask.delete" });
    expect(fire(document.body, bound("photo.remove"))).toBe(true);
    screen.getByRole("dialog", { name: "Remove from catalogue" });
  });

  it("acts on nothing another handler already took", () => {
    useSettings.setState({ confirmRemovePhotos: false });
    for (const combo of [bound("photo.remove"), bound("rate.3")]) {
      const event = new KeyboardEvent("keydown", keyInit(combo));
      event.preventDefault();
      act(() => {
        document.body.dispatchEvent(event);
      });
    }
    expect(removePhotos).not.toHaveBeenCalled();
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("still asks to remove while the canvas tool wouldn't take it", () => {
    setCanvasTool("safelight.masks", { overlay: () => null, wants: () => false });
    expect(fire(document.body, bound("photo.remove"))).toBe(true);
    screen.getByRole("dialog", { name: "Remove from catalogue" });
    expect(removePhotos).not.toHaveBeenCalled();
  });

  it("removes nothing when the confirmation is cancelled, and asks again next time", async () => {
    const user = userEvent.setup();
    expect(fire(document.body, bound("photo.remove"))).toBe(true);
    screen.getByRole("dialog", { name: "Remove from catalogue" });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removePhotos).not.toHaveBeenCalled();

    fire(document.body, bound("photo.remove"));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(removePhotos).toHaveBeenCalledTimes(1);
    expect(removePhotos).toHaveBeenCalledWith(["a", "b"]);
  });

  it("removes at once, with no dialogue, when confirmation is switched off", () => {
    useSettings.setState({ confirmRemovePhotos: false });
    expect(fire(document.body, bound("photo.remove"))).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removePhotos).toHaveBeenCalledTimes(1);
    expect(removePhotos).toHaveBeenCalledWith(["a", "b"]);
  });

  it("treats a bare Backspace as the same remove key", () => {
    expect(fire(document.body, "Backspace")).toBe(true);
    screen.getByRole("dialog", { name: "Remove from catalogue" });
  });
});

describe("culling shortcuts: arrow keys", () => {
  const letters = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
  const active = (): string | null => useCatalogStore.getState().activePhotoId;

  beforeEach(() => {
    vi.stubGlobal("BroadcastChannel", SilentChannel);
    useUIStore.setState({
      sortField: "filename",
      sortDirection: "asc",
      activeFolder: null,
      filter: NO_FILTER,
    });
    seed(letters.map((id) => photo(id)), ["a"], "a");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useUIStore.setState(INITIAL_UI, true);
    useCatalogStore.setState(INITIAL_CATALOG, true);
  });

  it("ArrowDown moves a whole row at the grid's column count", () => {
    useUIStore.setState({ gridColumns: 4 });
    expect(fire(document.body, "ArrowDown")).toBe(true);
    expect(active()).toBe("e");
  });

  it("ArrowDown moves one photo when the grid has a single column", () => {
    useUIStore.setState({ gridColumns: 1 });
    fire(document.body, "ArrowDown");
    expect(active()).toBe("b");
  });

  it("ArrowDown stops at the last photo instead of overshooting", () => {
    useUIStore.setState({ gridColumns: 4 });
    seed(letters.map((id) => photo(id)), ["i"], "i");
    fire(document.body, "ArrowDown");
    expect(active()).toBe("j");
  });

  it("ArrowUp moves a row back, then stops at the first photo", () => {
    useUIStore.setState({ gridColumns: 4 });
    seed(letters.map((id) => photo(id)), ["f"], "f");
    fire(document.body, "ArrowUp");
    expect(active()).toBe("b");
    fire(document.body, "ArrowUp");
    expect(active()).toBe("a");
  });

  it("the next-photo key moves one photo whatever the column count", () => {
    useUIStore.setState({ gridColumns: 4 });
    expect(fire(document.body, bound("photo.next"))).toBe(true);
    expect(active()).toBe("b");
  });

  it("leaves the arrow keys to a focused slider", () => {
    render(<input type="range" aria-label="Exposure" />);
    expect(fire(screen.getByLabelText("Exposure"), bound("photo.next"))).toBe(false);
    expect(active()).toBe("a");
  });

  // A focused control whose ARIA role moves with a key keeps it: its role's
  // keyboard pattern is the claim, with no data-own-keys of its own. Each key is
  // bound to Next photo in turn (↑/↓ also step a row), so every one is a
  // shortcut somewhere and the table pins exactly where it isn't.
  describe("on a focused control whose role moves with the key", () => {
    const PAGING = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
    const STEPPING = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    const CONTROLS: [string, () => React.ReactElement, readonly string[]][] = [
      ["a slider (the ColourField's hue bar)", () => <div role="slider" tabIndex={0} aria-label="Control" aria-valuenow={0} />, PAGING],
      ["a native range input", () => <input type="range" aria-label="Control" />, PAGING],
      ["a spinbutton", () => <div role="spinbutton" tabIndex={0} aria-label="Control" aria-valuenow={0} />, PAGING],
      ["a scrollbar", () => <div role="scrollbar" tabIndex={0} aria-label="Control" aria-controls="x" aria-valuenow={0} />, PAGING],
      ["a listbox", () => <div role="listbox" tabIndex={0} aria-label="Control" />, PAGING],
      [
        "an option in a listbox",
        () => (
          <div role="listbox">
            <div role="option" tabIndex={0} aria-label="Control" aria-selected />
          </div>
        ),
        PAGING,
      ],
      ["a grid", () => <div role="grid" tabIndex={0} aria-label="Control" />, PAGING],
      [
        "a button in a grid cell",
        () => (
          <div role="grid">
            <div role="row">
              <div role="gridcell">
                <button type="button" aria-label="Control" />
              </div>
            </div>
          </div>
        ),
        PAGING,
      ],
      ["a tree", () => <div role="tree" tabIndex={0} aria-label="Control" />, PAGING],
      [
        "a tree item",
        () => (
          <div role="tree">
            <div role="treeitem" tabIndex={0} aria-label="Control" aria-selected />
          </div>
        ),
        PAGING,
      ],
      [
        "a tab",
        () => (
          <div role="tablist">
            <button type="button" role="tab" aria-label="Control" aria-selected />
          </div>
        ),
        STEPPING,
      ],
      [
        "a radio in a radio group",
        () => (
          <div role="radiogroup">
            <div role="radio" tabIndex={0} aria-label="Control" aria-checked />
          </div>
        ),
        STEPPING,
      ],
      ["a native radio", () => <input type="radio" aria-label="Control" />, STEPPING],
      [
        "a menu bar item",
        () => (
          <div role="menubar">
            <button type="button" role="menuitem" aria-label="Control" />
          </div>
        ),
        STEPPING,
      ],
      ["a combobox", () => <div role="combobox" tabIndex={0} aria-label="Control" aria-expanded={false} />, STEPPING],
    ];

    beforeEach(() => {
      useUIStore.setState({ gridColumns: 1 });
      seed(letters.map((id) => photo(id)), ["e"], "e");
    });
    afterEach(() => resetBinding("photo.next"));

    const press = (target: EventTarget, key: string): boolean => {
      setBinding("photo.next", key);
      return fire(target, key);
    };

    describe.each(CONTROLS)("%s", (_name, control, keys) => {
      it.each(keys)("keeps %s and the photo stays", (key) => {
        render(control());
        expect(press(screen.getByLabelText("Control"), key)).toBe(false);
        expect(active()).toBe("e");
      });

      it.each(keys)("keeps Shift+%s too", (key) => {
        render(control());
        expect(press(screen.getByLabelText("Control"), `Shift+${key}`)).toBe(false);
        expect(active()).toBe("e");
      });

      it("leaves a Ctrl combo of its keys to the app", () => {
        render(control());
        expect(press(screen.getByLabelText("Control"), "Ctrl+ArrowRight")).toBe(true);
        expect(active()).toBe("f");
      });

      it("leaves a key its role doesn't move with to the app", () => {
        render(control());
        expect(fire(screen.getByLabelText("Control"), bound("rate.3"))).toBe(true);
        expect(applyRating).toHaveBeenCalledWith(["e"], 3);
      });
    });

    describe.each([
      ["the page", () => document.body],
      [
        "a focused canvas",
        () => {
          render(<canvas aria-label="Photo" tabIndex={0} />);
          return screen.getByLabelText("Photo");
        },
      ],
      [
        "a plain button",
        () => {
          render(<button type="button">Auto</button>);
          return screen.getByRole("button", { name: "Auto" });
        },
      ],
      [
        "a button in a toolbar",
        () => {
          render(
            <div role="toolbar">
              <button type="button">Auto</button>
            </div>,
          );
          return screen.getByRole("button", { name: "Auto" });
        },
      ],
    ])("from %s", (_name, target) => {
      it.each(PAGING)("%s still steps the photo", (key) => {
        expect(press(target(), key)).toBe(true);
        expect(active()).not.toBe("e");
      });
    });

    it("still steps the photo from a focused photo cell, whose arrows are the app's", () => {
      function Cell({ id }: { id: string }) {
        const ref = useRef<HTMLDivElement>(null);
        return <div ref={ref} aria-label={`Photo ${id}`} {...usePhotoOption(ref, id, id === "e", id === "e", undefined)} />;
      }
      render(
        <div role="listbox">
          <Cell id="e" />
        </div>,
      );
      expect(fire(screen.getByLabelText("Photo e"), "ArrowRight")).toBe(true);
      expect(active()).toBe("f");
      expect(fire(screen.getByLabelText("Photo e"), "ArrowDown")).toBe(true);
      expect(active()).toBe("g");
    });
  });

  // Develop's canvas mounts the keys with rowSteps: false: it has no grid rows.
  describe("on a surface without grid rows", () => {
    beforeEach(() => {
      cleanup();
      renderHook(() => useCullingShortcuts({ sizeSteps: false, rowSteps: false }));
      useUIStore.setState({ gridColumns: 4 });
    });

    it("leaves ArrowUp and ArrowDown alone", () => {
      expect(fire(document.body, "ArrowDown")).toBe(false);
      expect(fire(document.body, "ArrowUp")).toBe(false);
      expect(active()).toBe("a");
    });

    it("still steps one photo with the next-photo key", () => {
      expect(fire(document.body, bound("photo.next"))).toBe(true);
      expect(active()).toBe("b");
    });

    it("steps rows again while a surface with rows is mounted beside it", () => {
      const grid = renderHook(() => useCullingShortcuts());
      fire(document.body, "ArrowDown");
      expect(active()).toBe("e");
      grid.unmount();
      expect(fire(document.body, "ArrowDown")).toBe(false);
      expect(active()).toBe("e");
    });
  });
});

describe("culling shortcuts: focus and select-all", () => {
  const rotatePhotos = vi.fn(
    async (_ids: string[], _deg: number): Promise<void> => {},
  );

  beforeEach(() => {
    rotatePhotos.mockClear();
    useCatalogStore.setState({ rotatePhotos });
  });
  afterEach(() => {
    useUIStore.setState(INITIAL_UI, true);
    useCatalogStore.setState(INITIAL_CATALOG, true);
  });

  it("ignores a bare key typed into a text field", () => {
    render(<input aria-label="Caption" />);
    expect(fire(screen.getByLabelText("Caption"), bound("rate.3"))).toBe(false);
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("does not let a focused slider block a key", () => {
    render(<input type="range" aria-label="Exposure" />);
    expect(fire(screen.getByLabelText("Exposure"), bound("rate.3"))).toBe(true);
    expect(applyRating).toHaveBeenCalledWith(["a"], 3);
  });

  it("still runs a Ctrl combo typed into a text field", () => {
    setBinding("photo.rotateCW", "Ctrl+]");
    try {
      render(<input aria-label="Caption" />);
      expect(fire(screen.getByLabelText("Caption"), "Ctrl+]")).toBe(true);
      expect(rotatePhotos).toHaveBeenCalledWith(["a"], 90);
    } finally {
      resetBinding("photo.rotateCW");
    }
  });

  it("leaves an Alt combo to a text field, which types with it", () => {
    render(<input aria-label="Caption" />);
    expect(fire(screen.getByLabelText("Caption"), bound("photo.rotateCW"))).toBe(false);
    expect(rotatePhotos).not.toHaveBeenCalled();
  });

  it("leaves Option+[ to a text field on a Mac, where it types a quote", () => {
    Object.defineProperty(window, "safelightNative", { value: { platform: "darwin" }, configurable: true });
    try {
      render(<input aria-label="Caption" />);
      const e = new KeyboardEvent("keydown", { key: "“", code: "BracketLeft", altKey: true, bubbles: true, cancelable: true });
      act(() => {
        screen.getByLabelText("Caption").dispatchEvent(e);
      });
      expect(e.defaultPrevented).toBe(false);
      expect(rotatePhotos).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(window, "safelightNative");
    }
  });

  it("leaves every key to an extension's open native dialogue", () => {
    render(
      <dialog open>
        <input aria-label="Coordinates" />
        <button type="button">Cancel</button>
      </dialog>,
    );
    expect(fire(screen.getByLabelText("Coordinates"), bound("photo.rotateCW"))).toBe(false);
    expect(fire(screen.getByRole("button", { name: "Cancel" }), "3")).toBe(false);
    expect(rotatePhotos).not.toHaveBeenCalled();
    expect(applyRating).not.toHaveBeenCalled();
  });

  it("leaves Ctrl+A to a text field's own select-all", () => {
    render(<input aria-label="Caption" />);
    expect(fire(screen.getByLabelText("Caption"), "Ctrl+a")).toBe(false);
    expect([...useCatalogStore.getState().selectedIds]).toEqual(["a"]);
  });

  it("selects every photo on Ctrl+A from a control that types no text", () => {
    render(
      <>
        <button type="button" data-keyboard-capture="">
          Mode
        </button>
        <canvas aria-label="Curve" tabIndex={0} data-keyboard-capture="" />
      </>,
    );
    expect(fire(screen.getByRole("button", { name: "Mode" }), "Ctrl+a")).toBe(true);
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["a", "b"]);
    seed([photo("a"), photo("b")], ["a"], "a");
    expect(fire(screen.getByLabelText("Curve"), "Ctrl+a")).toBe(true);
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["a", "b"]);
  });

  it("leaves Ctrl+A to a control that lists it in data-own-keys", () => {
    render(<div aria-label="Grid" tabIndex={0} data-keyboard-capture="" data-own-keys="Ctrl+A" />);
    expect(fire(screen.getByLabelText("Grid"), "Ctrl+a")).toBe(false);
    expect([...useCatalogStore.getState().selectedIds]).toEqual(["a"]);
  });

  it("selects only the visible photos on Ctrl+A over the grid", () => {
    useUIStore.setState({
      activeFolder: null,
      filter: { ...NO_FILTER, rating: 1, ratingOp: "gte" },
    });
    seed(
      [
        { ...photo("a"), rating: 3 },
        { ...photo("b"), rating: 0 },
        { ...photo("c"), rating: 5 },
      ],
      [],
      null,
    );
    expect(fire(document.body, "Ctrl+a")).toBe(true);
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["a", "c"]);
  });

  it("leaves a group closed in the Library out of Ctrl+A", () => {
    registerLibraryGrouping("ext", {
      id: "ext.name",
      label: "Name",
      groupOf: (p) => ({ id: p.id, label: p.id }),
    });
    useUIStore.setState({ activeModule: "library", activeFolder: null, filter: NO_FILTER, groupBy: "ext.name" });
    seed([photo("a"), photo("b"), photo("c")], [], null);
    const closed = groupsOf(visibleList())?.find((g) => g.id === "b");
    useUIStore.setState({ closedGroups: new Set([closed?.key ?? ""]) });
    fire(document.body, "Ctrl+a");
    useUIStore.setState({ groupBy: null, closedGroups: new Set() });
    unregisterExtension("ext");
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["a", "c"]);
  });
});

describe("culling shortcuts: keys a focused element owns", () => {
  const renamePhoto = vi.fn();
  beforeEach(() => {
    renamePhoto.mockClear();
    window.addEventListener("sl-rename-photo", renamePhoto);
  });
  afterEach(() => window.removeEventListener("sl-rename-photo", renamePhoto));

  it("leaves a key listed in data-own-keys to the element it's aimed at", () => {
    render(
      <button type="button" data-own-keys="Delete F2">
        Mask 1
      </button>,
    );
    const row = screen.getByRole("button", { name: "Mask 1" });
    expect(fire(row, bound("photo.rename"))).toBe(false);
    expect(fire(row, "Delete")).toBe(false);
    expect(renamePhoto).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves it to an element inside the owner too", () => {
    render(
      <div data-own-keys="F2">
        <button type="button">Mask 1</button>
      </div>,
    );
    expect(fire(screen.getByRole("button", { name: "Mask 1" }), "F2")).toBe(false);
    expect(renamePhoto).not.toHaveBeenCalled();
  });

  it("still acts on a key the element doesn't list", () => {
    render(
      <button type="button" data-own-keys="F2">
        Mask 1
      </button>,
    );
    expect(fire(screen.getByRole("button", { name: "Mask 1" }), bound("rate.3"))).toBe(true);
    expect(applyRating).toHaveBeenCalledWith(["a"], 3);
  });

  it("hands F2 to a focused kit row that renames in place, not to Rename photo", async () => {
    const user = userEvent.setup();
    render(
      <List>
        <ListRow label="Mask 1" onRename={vi.fn()} />
      </List>,
    );
    screen.getByRole("button", { name: "Mask 1" }).focus();
    await user.keyboard("{F2}");
    screen.getByRole("textbox", { name: "Name" });
    expect(renamePhoto).not.toHaveBeenCalled();
  });

  it("still renames the photo from a kit row that doesn't rename", () => {
    render(
      <List>
        <ListRow label="Mask 1" />
      </List>,
    );
    expect(fire(screen.getByRole("button", { name: "Mask 1" }), "F2")).toBe(true);
    expect(renamePhoto).toHaveBeenCalledOnce();
  });
});

describe("culling shortcuts: shared listener across surfaces", () => {
  it("applies one rating per key press with two surfaces mounted", () => {
    cleanup();
    renderHook(() => useCullingShortcuts());
    renderHook(() => useCullingShortcuts());
    fire(document.body, bound("rate.3"));
    expect(applyRating).toHaveBeenCalledTimes(1);
  });

  it("stays live while any surface is mounted and goes quiet with the last", () => {
    cleanup();
    const first = renderHook(() => useCullingShortcuts());
    const second = renderHook(() => useCullingShortcuts());
    expect(cullingShortcutsMounted()).toBe(true);

    first.unmount();
    expect(cullingShortcutsMounted()).toBe(true);
    expect(fire(document.body, bound("rate.3"))).toBe(true);
    expect(applyRating).toHaveBeenCalledTimes(1);

    second.unmount();
    expect(cullingShortcutsMounted()).toBe(false);
    expect(fire(document.body, bound("rate.3"))).toBe(false);
    expect(applyRating).toHaveBeenCalledTimes(1);
  });
});

describe("culling shortcuts: copy and paste settings", () => {
  const clip = { params: { exposure: 1 }, paramBag: {}, sourceName: "a.NEF", fieldCount: 1 };
  afterEach(() => useDevelopClipboard.getState().clear());

  it("ships Ctrl/Cmd+Shift+C and +V as Library actions", () => {
    expect(KEY_ACTIONS.find((a) => a.id === "photo.copySettings")).toMatchObject({
      category: "Library",
      def: "Ctrl+Shift+C",
    });
    expect(KEY_ACTIONS.find((a) => a.id === "photo.pasteSettings")).toMatchObject({
      category: "Library",
      def: "Ctrl+Shift+V",
    });
  });

  it("copy asks the photo surface to open the checklist for the one selected photo", () => {
    const seen = vi.fn();
    window.addEventListener("sl-copy-settings", seen);
    expect(fire(document.body, bound("photo.copySettings"))).toBe(true);
    window.removeEventListener("sl-copy-settings", seen);
    expect(seen).toHaveBeenCalledTimes(1);
    expect((seen.mock.calls[0][0] as CustomEvent<{ id: string }>).detail.id).toBe("a");
  });

  it("copy does nothing with several photos selected", () => {
    seed([photo("a"), photo("b")], ["a", "b"], "a");
    const seen = vi.fn();
    window.addEventListener("sl-copy-settings", seen);
    expect(fire(document.body, bound("photo.copySettings"))).toBe(false);
    window.removeEventListener("sl-copy-settings", seen);
    expect(seen).not.toHaveBeenCalled();
  });

  it("paste applies the clipboard to the whole selection", () => {
    seed([photo("a"), photo("b")], ["a", "b"], "a");
    useDevelopClipboard.getState().copy(clip);
    expect(fire(document.body, bound("photo.pasteSettings"))).toBe(true);
    expect(pasteSettingsSpy).toHaveBeenCalledWith(["a", "b"], clip);
  });

  it("paste does nothing while nothing is copied", () => {
    expect(fire(document.body, bound("photo.pasteSettings"))).toBe(false);
    expect(pasteSettingsSpy).not.toHaveBeenCalled();
  });

  describe("in a text field", () => {
    beforeEach(() => {
      useDevelopClipboard.getState().copy(clip);
      render(<input aria-label="Keyword" />);
    });

    it("leaves Ctrl+Shift+V to the field's paste as plain text", () => {
      expect(fire(screen.getByLabelText("Keyword"), bound("photo.pasteSettings"))).toBe(false);
      expect(pasteSettingsSpy).not.toHaveBeenCalled();
    });

    it("leaves Cmd+Shift+V to the field on a Mac", () => {
      Object.defineProperty(window, "safelightNative", { value: { platform: "darwin" }, configurable: true });
      try {
        const e = new KeyboardEvent("keydown", { key: "V", metaKey: true, shiftKey: true, bubbles: true, cancelable: true });
        act(() => {
          screen.getByLabelText("Keyword").dispatchEvent(e);
        });
        expect(e.defaultPrevented).toBe(false);
        expect(pasteSettingsSpy).not.toHaveBeenCalled();
      } finally {
        Reflect.deleteProperty(window, "safelightNative");
      }
    });

    it("leaves Ctrl+Shift+C to the field's copy", () => {
      const seen = vi.fn();
      window.addEventListener("sl-copy-settings", seen);
      expect(fire(screen.getByLabelText("Keyword"), bound("photo.copySettings"))).toBe(false);
      window.removeEventListener("sl-copy-settings", seen);
      expect(seen).not.toHaveBeenCalled();
    });
  });
});

describe("culling shortcuts: keyword focus", () => {
  it("asks the keyword field to take focus through the named window event", () => {
    const focus = vi.fn();
    window.addEventListener(FOCUS_KEYWORD_INPUT_EVENT, focus);
    expect(fire(document.body, bound("keyword.focus"))).toBe(true);
    window.removeEventListener(FOCUS_KEYWORD_INPUT_EVENT, focus);
    expect(FOCUS_KEYWORD_INPUT_EVENT).toBe("sl-focus-keyword-input");
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe("the Remove from catalogue question", () => {
  const present = { missing: undefined };
  const gone = { missing: true as const };

  it("says the file on disk stays", () => {
    expect(removeConfirmMessage([present])).toBe(
      "Remove 1 photo from the catalogue? Its edits, ratings and labels are discarded. The original file on disk won't be deleted.",
    );
  });

  it("says nothing of a file on disk for a photo whose original is missing", () => {
    expect(removeConfirmMessage([gone, gone])).toBe(
      "Remove 2 photos from the catalogue? Their edits, ratings and labels are discarded.",
    );
  });

  it("counts only the originals still on disk among a mix", () => {
    expect(removeConfirmMessage([present, gone, gone])).toBe(
      "Remove 3 photos from the catalogue? Their edits, ratings and labels are discarded. The original file on disk won't be deleted.",
    );
  });
});

// A photo whose original is missing has no file for the disk keys to act on:
// they leave it be and say why, and act on the rest of a selection.
describe("culling shortcuts: the disk keys on a photo whose original is missing", () => {
  const notices = () => useNotifications.getState().notices.map((n) => n.message);
  const renamed = vi.fn();

  beforeEach(() => {
    disk.trash.mockClear();
    disk.reveal.mockClear();
    useNotifications.setState({ notices: [] });
    window.addEventListener("sl-rename-photo", renamed);
    setBinding("photo.deleteDisk", "Ctrl+Shift+Delete");
    useCatalogStore.setState({
      photos: [photo("a"), { ...photo("m"), missing: true }, { ...photo("n"), missing: true }],
      selectedIds: new Set(["m"]),
      activePhotoId: "m",
    });
  });
  afterEach(() => {
    window.removeEventListener("sl-rename-photo", renamed);
    renamed.mockClear();
    resetBinding("photo.deleteDisk");
  });

  it("renames nothing on F2, saying the original isn't available", () => {
    fire(document.body, bound("photo.rename"));
    expect(renamed).not.toHaveBeenCalled();
    expect(notices()).toEqual(["The original isn't available."]);
  });

  it("shows no folder on Show in folder, saying why", () => {
    fire(document.body, bound("photo.reveal"));
    expect(disk.reveal).not.toHaveBeenCalled();
    expect(notices()).toEqual(["The original isn't available."]);
  });

  it("deletes nothing when every targeted original is missing, saying why", () => {
    useCatalogStore.setState({ selectedIds: new Set(["m", "n"]) });
    fire(document.body, bound("photo.deleteDisk"));
    expect(disk.trash).not.toHaveBeenCalled();
    expect(notices()).toEqual(["The originals aren't available."]);
  });

  it("deletes only the photos whose originals are there in a mixed selection", () => {
    useCatalogStore.setState({ selectedIds: new Set(["a", "m"]) });
    fire(document.body, bound("photo.deleteDisk"));
    expect(disk.trash).toHaveBeenCalledWith(["a"]);
    expect(notices()).toEqual([]);
  });

  it("still renames and shows a photo whose original is there", () => {
    useCatalogStore.setState({ selectedIds: new Set(["a"]), activePhotoId: "a" });
    fire(document.body, bound("photo.rename"));
    fire(document.body, bound("photo.reveal"));
    expect(renamed).toHaveBeenCalledTimes(1);
    expect(disk.reveal).toHaveBeenCalledWith("a");
    expect(notices()).toEqual([]);
  });
});
