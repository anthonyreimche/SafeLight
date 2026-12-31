// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The command palette in the app: opened by its shortcuts, searched, driven by
// the keyboard alone, and what each kind of row does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CatalogPhoto } from "@/catalog/types";
import { photo as storedPhoto } from "@/catalog/stored-edit.fixtures";
import { useDockStore } from "@/extensions/dock";
import { noteCommandPermission } from "@/extensions/command-permissions";
import {
  registerCommand,
  registerGridMenuItem,
  registerPanel,
  registerSettings,
  registerTopBarButton,
  unregisterExtension,
} from "@/extensions/registry";
import type { CommandRunContext } from "@/extensions/types";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { usePhotoActions } from "@/modules/library/photo-actions";
import { NO_FILTER } from "@/modules/library/visible-photos";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import {
  registerExtensionAction,
  resetAllBindings,
  resetShortcutHoldsForTests,
  setBinding,
  unregisterExtensionActions,
} from "@/state/keybindings-store";
import { useNotifications } from "@/state/notification-store";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { useUIStore } from "@/state/ui-store";
import { registerEssentialModules, unregisterEssentialModules } from "@/test/essential-modules.test-support";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { usePreferencesStore } from "@/ui/preferences/preferences-store";
import { CommandPalette } from "./CommandPalette";
import { closePalette, noteCommand, usePaletteStore } from "./palette-store";
import { useAskedCommand } from "./console-command";

const EXT = "acme.tools";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

function PhotoSurface() {
  return <>{usePhotoActions().overlays}</>;
}

function App() {
  useKeyboardShortcuts();
  return (
    <>
      <button>before</button>
      <PhotoSurface />
      <CommandPalette />
      <ConfirmDialogHost />
    </>
  );
}

const photo = (id: string, filename: string, folder = "2026/Trip"): CatalogPhoto => ({
  ...storedPhoto(id),
  filename,
  folder,
  relPath: `${folder}/${filename}`,
});

const box = () => screen.getByRole("combobox");
const rows = () => screen.queryAllByRole("option").map((el) => el.querySelectorAll("span")[1].textContent);
const picked = () => screen.getAllByRole("option").find((el) => el.getAttribute("aria-selected") === "true");
const row = (name: string) => {
  const found = screen.getAllByRole("option").find((el) => el.querySelectorAll("span")[1].textContent === name);
  if (!found) throw new Error(`no row "${name}" in ${rows().join(" | ")}`);
  return found;
};

/** Open the palette with its keys and type `text`. */
async function search(text: string, keys = "{Control>}{Shift>}p{/Shift}{/Control}") {
  const user = userEvent.setup();
  await user.keyboard(keys);
  if (text) await user.type(box(), text);
  return user;
}

const PLACES = "{Control>}p{/Control}";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  Element.prototype.scrollIntoView = vi.fn();
  useSettings.setState({ ...DEFAULT_SETTINGS });
  registerEssentialModules();
  useUIStore.setState({ activeModule: "library", activeFolder: null, filter: NO_FILTER });
  useProjectStore.setState({
    root: { name: "Photos" } as FileSystemDirectoryHandle,
    name: "Photos",
    tree: {
      name: "Photos",
      path: "",
      count: 0,
      children: [
        {
          name: "2026",
          path: "2026",
          count: 0,
          children: [{ name: "Trip", path: "2026/Trip", count: 3, children: [] }],
        },
      ],
    },
  });
  useCatalogStore.setState({
    photos: [photo("a", "DSC_0412.NEF"), photo("b", "DSC_0998.NEF"), photo("c", "beach.jpg", "2026")],
    selectedIds: new Set(["b"]),
    activePhotoId: "b",
  });
  useDockStore.setState({ module: "library", rails: [], floating: {}, zOrder: [], collapsed: {}, open: [] });
});

afterEach(() => {
  act(() => {
    closePalette();
    useAskedCommand.setState({ name: null });
    usePreferencesStore.setState({ open: false, target: undefined, search: undefined });
    useNotifications.setState({ notices: [] });
  });
  unregisterExtension(EXT);
  unregisterExtensionActions(EXT);
  unregisterEssentialModules();
  resetAllBindings();
  resetShortcutHoldsForTests();
  useProjectStore.setState({ root: null, name: "", tree: null });
  useCatalogStore.setState({ photos: [], selectedIds: new Set(), activePhotoId: null });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("opening and closing", () => {
  it("opens on Ctrl+Shift+P with the field focused, and Esc gives focus back", async () => {
    render(<App />);
    screen.getByText("before").focus();
    const user = await search("");
    expect(document.activeElement).toBe(box());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("before"));
  });

  it("closes on the keys that opened it, rebound ones too", async () => {
    setBinding("app.commands", "Ctrl+Alt+K");
    render(<App />);
    const keys = "{Control>}{Alt>}k{/Alt}{/Control}";
    const user = await search("", keys);
    expect(box()).toBeTruthy();
    await user.keyboard(keys);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("keeps what was typed when the other shortcut changes what leads", async () => {
    render(<App />);
    const user = await search("trip");
    await user.keyboard(PLACES);
    expect(usePaletteStore.getState().open).toBe("places");
    expect((box() as HTMLInputElement).value).toBe("trip");
  });

  it("closes on a press outside it, and runs nothing", async () => {
    render(<App />);
    await search("library");
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("holds the app's own shortcuts while it is open", async () => {
    render(<App />);
    await search("p");
    expect(useCatalogStore.getState().photos.find((p) => p.id === "b")?.flag).toBe("none");
  });
});

describe("the keyboard", () => {
  it("walks the rows with the arrows, telling a screen reader which, and wraps", async () => {
    render(<App />);
    const user = await search("label");
    const first = picked();
    expect(box().getAttribute("aria-activedescendant")).toBe(first?.id);
    await user.keyboard("{ArrowDown}");
    expect(picked()).not.toBe(first);
    expect(box().getAttribute("aria-activedescendant")).toBe(picked()?.id);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(picked()).toBe(screen.getAllByRole("option").at(-1));
  });

  it("runs the picked row on Enter", async () => {
    render(<App />);
    const user = await search("flag as pick");
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("combobox")).toBeNull();
    await waitFor(() => expect(useCatalogStore.getState().photos.find((p) => p.id === "b")?.flag).toBe("pick"));
  });

  it("leaves Enter to an input method choosing its characters", async () => {
    render(<App />);
    await search("flag as pick");
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(box()).toBeTruthy();
  });

  it("says how many rows there are", async () => {
    render(<App />);
    await search("0998");
    expect(screen.getByRole("status").textContent).toBe("1 result");
  });
});

describe("commands", () => {
  it("shows a row's name, where it belongs and its live shortcut", async () => {
    setBinding("photo.rotateCW", "Ctrl+Alt+R");
    render(<App />);
    await search("rotate right");
    expect(row("Rotate right").textContent).toBe("Rotate rightPhotoCtrl+Alt+R");
  });

  it("finds a command by its English name in another language, and shows it", async () => {
    updateSettings({ language: "de" });
    render(<App />);
    await search("rotate right");
    expect(rows()[0]).toBe("Nach rechts drehen · Rotate right");
  });

  it("puts what was used last first, before typing and among equal matches", async () => {
    noteCommand("action:label.green");
    render(<App />);
    const user = await search("");
    expect(screen.getAllByRole("group")[0].textContent).toMatch(/^Recently used.*Green label/);
    await user.type(box(), "label");
    expect(rows()[0]).toBe("Green label");
  });

  it("remembers a command that was run", async () => {
    render(<App />);
    const user = await search("flag as reject");
    await user.keyboard("{Enter}");
    await search("");
    expect(rows()[0]).toBe("Flag as reject");
  });

  it("greys out what can't run now, and leaves it out before typing", async () => {
    render(<App />);
    const user = await search("");
    expect(rows()).not.toContain("Paste settings");
    await user.type(box(), "paste settings");
    expect(row("Paste settings").getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{Enter}");
    expect(box()).toBeTruthy();
  });

  it("leaves out what belongs to another module", async () => {
    render(<App />);
    await search("zoom to fit");
    expect(rows()).not.toContain("Zoom to fit");
  });

  it("has the photo menu's items that no shortcut has", async () => {
    act(() => useCatalogStore.setState({ selectedIds: new Set(["a", "b"]) }));
    render(<App />);
    const user = await search("stack");
    expect(rows()[0]).toBe("Stack (2)");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(useCatalogStore.getState().photos.filter((p) => p.stackId).length).toBe(2));
  });

  it("opens a setting by name, in Preferences with its search", async () => {
    render(<App />);
    const user = await search("mark edited photos");
    await user.keyboard("{Enter}");
    expect(usePreferencesStore.getState()).toEqual({ open: true, target: "Library", search: "Mark edited photos" });
  });

  it("brings an open panel into view instead of closing it", async () => {
    registerPanel(EXT, { id: "acme.curve", title: "Grain curve", component: () => null });
    act(() => useDockStore.setState({ collapsed: { "acme.curve": true }, open: ["acme.curve"], rails: [{ id: "r", side: "left", width: 280, panels: ["acme.curve"] }] }));
    render(<App />);
    const user = await search("grain curve");
    await user.keyboard("{Enter}");
    expect(useDockStore.getState().open).toContain("acme.curve");
    expect(useDockStore.getState().collapsed["acme.curve"]).toBe(false);
  });

  it("opens a closed panel", async () => {
    registerPanel(EXT, { id: "acme.curve", title: "Grain curve", component: () => null });
    render(<App />);
    const user = await search("grain curve");
    await user.keyboard("{Enter}");
    expect(useDockStore.getState().open).toContain("acme.curve");
  });
});

describe("what extensions add", () => {
  it("lists their shortcuts' actions, one without keys too, and runs them", async () => {
    const handler = vi.fn();
    registerExtensionAction(EXT, { id: "acme.scan", label: "Find dust spots", defaultCombo: "", handler });
    render(<App />);
    const user = await search("dust spots");
    await user.keyboard("{Enter}");
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("leaves out an action that lasts while its key is held", async () => {
    registerExtensionAction(EXT, { id: "acme.peek", label: "Peek at original", defaultCombo: "", kind: "hold", handler: () => {} });
    render(<App />);
    await search("peek at original");
    expect(rows()).toEqual([]);
  });

  it("greys out an action its extension says can't run now", async () => {
    const handler = vi.fn();
    registerExtensionAction(EXT, { id: "acme.scan", label: "Find dust spots", defaultCombo: "", handler, enabled: () => false });
    render(<App />);
    const user = await search("dust spots");
    await user.keyboard("{Enter}");
    expect(row("Find dust spots").getAttribute("aria-disabled")).toBe("true");
    expect(handler).not.toHaveBeenCalled();
  });

  it("lists their photo menu items, top-bar buttons and settings", async () => {
    const menu = vi.fn();
    const button = vi.fn();
    registerGridMenuItem(EXT, { id: "acme.menu", label: "Send to acme", onClick: menu });
    registerTopBarButton(EXT, { id: "acme.button", label: "Acme store", svg: "<svg/>", onClick: button });
    registerSettings(EXT, { title: "Acme", fields: [{ key: "k", label: "Acme strength", type: "boolean", default: true }] });
    render(<App />);
    const user = await search("acme");
    expect(rows()).toEqual(expect.arrayContaining(["Send to acme", "Acme store", "Acme", "Acme strength"]));
    await user.click(row("Send to acme"));
    expect(menu).toHaveBeenCalledWith(["b"]);
  });

  it("lists a photo menu item once when the extension has a shortcut for it", async () => {
    registerGridMenuItem(EXT, { id: "acme.menu", label: "Make a copy", onClick: () => {} });
    registerExtensionAction(EXT, { id: "acme.copy", label: "Make a copy", defaultCombo: "Ctrl+Alt+M", handler: () => {} });
    render(<App />);
    await search("make a copy");
    expect(rows()).toEqual(["Make a copy"]);
  });

  it("asks for a console command's words, runs it on the selection and shows what it printed", async () => {
    noteCommandPermission({ id: EXT });
    const run = vi.fn(async (ctx: CommandRunContext) => ctx.print("three spots"));
    registerCommand(EXT, {
      name: "dust",
      summary: "Finds dust on photos",
      usage: ["dust find <size>"],
      subcommands: [{ name: "find", summary: "Finds spots" }],
      run,
    });
    render(<App />);
    const user = await search("finds dust");
    await user.keyboard("{Enter}");
    expect(run).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}{Enter}");
    expect((box() as HTMLInputElement).value).toBe("find ");
    expect(screen.getByText("dust find <size>")).toBeTruthy();
    await user.type(box(), '"very small"');
    await user.keyboard("{Enter}");
    expect(run.mock.calls[0][0].words).toEqual(["find", "very small"]);
    expect(run.mock.calls[0][0].photos.map((p) => p.id)).toEqual(["b"]);
    expect(run.mock.calls[0][0].from).toBe("safelight");
    await screen.findByText("three spots");
  });

  it("runs a console command that takes no words at once, and says why one failed", async () => {
    registerCommand(EXT, {
      name: "dust",
      summary: "Finds dust on photos",
      usage: ["dust"],
      run: async () => {
        throw new Error("no lens data");
      },
    });
    render(<App />);
    const user = await search("dust");
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(useNotifications.getState().notices.map((n) => n.message)).toEqual(["dust couldn't finish: no lens data"]),
    );
  });
});

describe("folders and photos", () => {
  it("lists the folders first on Ctrl+P", async () => {
    render(<App />);
    await search("", PLACES);
    expect(rows()).toEqual(["Whole project", "2026", "Trip"]);
  });

  it("goes to a folder", async () => {
    render(<App />);
    const user = await search("trip", PLACES);
    await user.keyboard("{Enter}");
    expect(useUIStore.getState().activeFolder).toBe("2026/Trip");
  });

  it("finds a photo by its number from either shortcut, and selects it", async () => {
    render(<App />);
    const user = await search("dsc412");
    expect(rows()).toEqual(["DSC_0412.NEF"]);
    await user.keyboard("{Enter}");
    expect(useCatalogStore.getState().activePhotoId).toBe("a");
  });

  it("leaves the filters and folder alone for a photo the grid already shows", async () => {
    useUIStore.setState({ activeFolder: "2026/Trip" });
    render(<App />);
    const user = await search("dsc412", PLACES);
    await user.keyboard("{Enter}");
    expect(useUIStore.getState().activeFolder).toBe("2026/Trip");
  });

  it("shows a photo another folder or a filter hides", async () => {
    useUIStore.setState({ activeFolder: "2026/Trip", filter: { ...NO_FILTER, rating: 3 } });
    render(<App />);
    const user = await search("beach", PLACES);
    await user.keyboard("{Enter}");
    expect(useUIStore.getState().activeFolder).toBe("2026");
    expect(useUIStore.getState().filter).toEqual(NO_FILTER);
    expect(useCatalogStore.getState().activePhotoId).toBe("c");
  });

  it("opens a photo in Develop when Develop is showing, and changes no filter", async () => {
    useUIStore.setState({ activeModule: "develop", filter: { ...NO_FILTER, rating: 3 } });
    render(<App />);
    const user = await search("beach", PLACES);
    await user.keyboard("{Enter}");
    expect(useCatalogStore.getState().activePhotoId).toBe("c");
    expect(useUIStore.getState().activeModule).toBe("develop");
    expect(useUIStore.getState().filter.rating).toBe(3);
  });
});
