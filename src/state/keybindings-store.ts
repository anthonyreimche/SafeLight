// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Central, rebindable keyboard shortcuts. Every shortcut in the app is an
// "action" with a default combo; user overrides persist in localStorage and
// sync across windows (same pattern as settings-store). Handlers look up
// actions by combo at keydown time, so rebinding needs no re-registration.
//
// Combo format: "Ctrl+Shift+Alt+<Key>" where <Key> is e.key, single chars
// uppercased ("G", ",", "["), named keys as-is ("Tab", "ArrowLeft", "Delete").

import { create } from "zustand";
import { t, type CoreKey } from "@/i18n";
import { extensionLabel, onAnyExtensionLanguageChange } from "@/i18n/extension-messages";

export type ActionCategory = "General" | "Develop" | "Library";

/** How an action's keys are taken: "press" runs it on each keydown, key repeat
 *  included; "hold" once per press, with the release to follow; "wheel" is a
 *  roll of the wheel, which only the code listening for it reads. */
export type KeyActionKind = "press" | "hold" | "wheel";

export interface KeyAction {
  id: string;
  label: CoreKey;
  category: ActionCategory;
  /** Default combo. */
  def: string;
  /** Secondary built-in combo (active only while the action isn't rebound). */
  altDef?: string;
  /** Bound to a wheel roll (combo key "Wheel") instead of a keypress; the
   *  Shortcuts editor captures a wheel gesture for these rows. */
  kind?: "wheel";
}

// Scopes: General actions are global; Develop/Library actions only fire in
// their module, so the same combo may appear in both without conflict.
export const KEY_ACTIONS: KeyAction[] = [
  // ── General ──
  { id: "module.library", label: "shortcuts.module.library", category: "General", def: "G" },
  { id: "module.develop", label: "shortcuts.module.develop", category: "General", def: "D" },
  { id: "panels.toggle", label: "shortcuts.panels.toggle", category: "General", def: "Tab" },
  { id: "panels.toggleLeft", label: "shortcuts.panels.toggleLeft", category: "General", def: "" },
  { id: "panels.toggleRight", label: "shortcuts.panels.toggleRight", category: "General", def: "" },
  { id: "panels.toggleBottom", label: "shortcuts.panels.toggleBottom", category: "General", def: "" },
  { id: "panels.reopenClosed", label: "shortcuts.panels.reopenClosed", category: "General", def: "Ctrl+Shift+T" },
  { id: "focus.nextArea", label: "shortcuts.focus.nextArea", category: "General", def: "Ctrl+F6" },
  { id: "focus.previousArea", label: "shortcuts.focus.previousArea", category: "General", def: "Ctrl+Shift+F6" },
  { id: "view.fullscreen", label: "shortcuts.view.fullscreen", category: "General", def: "F" },
  { id: "app.preferences", label: "prefs.title", category: "General", def: "Ctrl+," },
  { id: "app.extensions", label: "shell.extensions", category: "General", def: "Ctrl+Shift+X" },
  { id: "app.reportIssue", label: "shell.reportIssue", category: "General", def: "F8" },
  { id: "app.help", label: "shortcuts.app.help", category: "General", def: "F1" },
  { id: "app.openFolder", label: "shortcuts.app.openFolder", category: "General", def: "Ctrl+O" },
  // The wheel-zoom gesture over the image viewport (Develop). Same
  // combo grammar with "Wheel" as the key, so it can carry a modifier
  // ("Alt+Wheel") or be cleared to disable wheel zoom entirely. Ctrl/⌘+Wheel
  // stays a fixed gesture on top (trackpad pinch + overlay passthrough).
  { id: "viewport.wheelZoom", label: "shortcuts.viewport.wheelZoom", category: "General", def: "Wheel", kind: "wheel" },
  // ── Develop ──
  { id: "develop.undo", label: "shortcuts.develop.undo", category: "Develop", def: "Ctrl+Z" },
  { id: "develop.redo", label: "shortcuts.develop.redo", category: "Develop", def: "Ctrl+Shift+Z", altDef: "Ctrl+Y" },
  { id: "develop.reset", label: "shortcuts.develop.reset", category: "Develop", def: "Ctrl+Shift+R" },
  // Photoshop's zoom set. The quartet drives whichever viewport is registered
  // in viewport-zoom-commands; with none mounted the combos fall through.
  { id: "develop.zoomIn", label: "shortcuts.develop.zoomIn", category: "Develop", def: "Ctrl+=", altDef: "Ctrl++" },
  { id: "develop.zoomOut", label: "shortcuts.develop.zoomOut", category: "Develop", def: "Ctrl+-" },
  { id: "develop.zoomFit", label: "shortcuts.develop.zoomFit", category: "Develop", def: "Ctrl+0" },
  { id: "develop.zoom100", label: "shortcuts.develop.zoom100", category: "Develop", def: "Ctrl+1" },
  { id: "develop.toggleClipping", label: "shortcuts.develop.toggleClipping", category: "Develop", def: "J" },
  { id: "develop.toggleProof", label: "shortcuts.develop.toggleProof", category: "Develop", def: "S" },
  { id: "develop.colorAssessment", label: "shortcuts.develop.colorAssessment", category: "Develop", def: "Ctrl+B" },
  { id: "develop.surroundDarker", label: "shortcuts.develop.surroundDarker", category: "Develop", def: "Ctrl+Shift+[", altDef: "Ctrl+Shift+{" },
  { id: "develop.surroundLighter", label: "shortcuts.develop.surroundLighter", category: "Develop", def: "Ctrl+Shift+]", altDef: "Ctrl+Shift+}" },
  { id: "brush.smaller", label: "shortcuts.brush.smaller", category: "Develop", def: "[" },
  { id: "brush.larger", label: "shortcuts.brush.larger", category: "Develop", def: "]" },
  { id: "brush.wheelSize", label: "shortcuts.brush.wheelSize", category: "Develop", def: "Shift+Wheel", kind: "wheel" },
  { id: "brush.featherDown", label: "shortcuts.brush.featherDown", category: "Develop", def: "Shift+[", altDef: "Shift+{" },
  { id: "brush.featherUp", label: "shortcuts.brush.featherUp", category: "Develop", def: "Shift+]", altDef: "Shift+}" },
  { id: "brush.opacityDown", label: "shortcuts.brush.opacityDown", category: "Develop", def: "," },
  { id: "brush.opacityUp", label: "shortcuts.brush.opacityUp", category: "Develop", def: "." },
  { id: "brush.flowDown", label: "shortcuts.brush.flowDown", category: "Develop", def: "Shift+,", altDef: "Shift+<" },
  { id: "brush.flowUp", label: "shortcuts.brush.flowUp", category: "Develop", def: "Shift+.", altDef: "Shift+>" },
  { id: "mask.delete", label: "shortcuts.mask.delete", category: "Develop", def: "Delete", altDef: "Backspace" },
  // ── Library ──
  // Ratings, flags, labels, keywords and turns (state/metadata-undo.ts). In
  // Develop, develop.undo and develop.redo take these steps as well.
  { id: "library.undo", label: "shortcuts.library.undo", category: "Library", def: "Ctrl+Z" },
  { id: "library.redo", label: "shortcuts.library.redo", category: "Library", def: "Ctrl+Shift+Z", altDef: "Ctrl+Y" },
  { id: "rate.0", label: "shortcuts.rate.0", category: "Library", def: "0" },
  { id: "rate.1", label: "shortcuts.rate.1", category: "Library", def: "1" },
  { id: "rate.2", label: "shortcuts.rate.2", category: "Library", def: "2" },
  { id: "rate.3", label: "shortcuts.rate.3", category: "Library", def: "3" },
  { id: "rate.4", label: "shortcuts.rate.4", category: "Library", def: "4" },
  { id: "rate.5", label: "shortcuts.rate.5", category: "Library", def: "5" },
  { id: "label.red", label: "shortcuts.label.red", category: "Library", def: "6" },
  { id: "label.yellow", label: "shortcuts.label.yellow", category: "Library", def: "7" },
  { id: "label.green", label: "shortcuts.label.green", category: "Library", def: "8" },
  { id: "label.blue", label: "shortcuts.label.blue", category: "Library", def: "9" },
  { id: "flag.pick", label: "shortcuts.flag.pick", category: "Library", def: "P" },
  { id: "flag.reject", label: "shortcuts.flag.reject", category: "Library", def: "X" },
  { id: "flag.unflag", label: "shortcuts.flag.unflag", category: "Library", def: "U" },
  { id: "photo.prev", label: "shortcuts.photo.prev", category: "Library", def: "ArrowLeft" },
  { id: "photo.next", label: "shortcuts.photo.next", category: "Library", def: "ArrowRight" },
  { id: "photo.rotateCCW", label: "shortcuts.photo.rotateCCW", category: "Library", def: "Alt+[" },
  { id: "photo.rotateCW", label: "shortcuts.photo.rotateCW", category: "Library", def: "Alt+]" },
  { id: "photo.remove", label: "photos.remove.title", category: "Library", def: "Delete", altDef: "Backspace" },
  // Ships unbound: deleting files from disk is opt-in even as a shortcut.
  { id: "photo.deleteDisk", label: "photos.delete.title", category: "Library", def: "" },
  { id: "photo.rename", label: "photos.rename.title", category: "Library", def: "F2" },
  { id: "photo.reveal", label: "photos.show.title", category: "Library", def: "Ctrl+R" },
  { id: "photo.copySettings", label: "shortcuts.photo.copySettings", category: "Library", def: "Ctrl+Shift+C" },
  { id: "photo.pasteSettings", label: "photos.menu.pasteSettings", category: "Library", def: "Ctrl+Shift+V" },
  { id: "keyword.focus", label: "shortcuts.keyword.focus", category: "Library", def: "K" },
  { id: "grid.smaller", label: "shortcuts.grid.smaller", category: "Library", def: "-" },
  { id: "grid.larger", label: "shortcuts.grid.larger", category: "Library", def: "=", altDef: "+" },
];

const DEFAULTS: Record<string, string> = Object.fromEntries(
  KEY_ACTIONS.map((a) => [a.id, a.def]),
);

const KEY = "sl_keybindings_v1";

/** Only string-valued entries of a stored object survive; any other payload
 *  (null, an array, malformed JSON) means no overrides. */
function parseOverrides(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const stored: unknown = JSON.parse(raw);
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(
      Object.entries(stored).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  } catch {
    return {};
  }
}

function load(): Record<string, string> {
  try {
    return parseOverrides(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

/** Maps action id → combo. Only overrides are stored. */
export const useKeybindings = create<{ overrides: Record<string, string> }>(
  () => ({ overrides: load() }),
);

function persist(overrides: Record<string, string>): void {
  useKeybindings.setState({ overrides });
  try {
    localStorage.setItem(KEY, JSON.stringify(overrides));
  } catch {}
}

export function getBinding(actionId: string): string {
  return (
    useKeybindings.getState().overrides[actionId] ??
    DEFAULTS[actionId] ??
    useExtensionActions.getState().actions.get(actionId)?.def ??
    ""
  );
}

export interface BindingInfo {
  id: string;
  label: string;
  category: ActionCategory;
  /** Current combo (override applied); "" when the action has no binding. */
  combo: string;
  kind: KeyActionKind;
  /** The extension that registered the action; unset for Safelight's own. */
  extensionId?: string;
}

/** Every key action with its CURRENT combo, the built-ins then the extensions'
 *  in the order they registered, so tools can check against live bindings
 *  instead of a hard-coded list (e.g. flag a remap that collides with a real
 *  shortcut). Non-reactive — read it when you need it. */
export function listBindings(): BindingInfo[] {
  const { overrides } = useKeybindings.getState();
  return [
    ...KEY_ACTIONS.map((a): BindingInfo => ({
      id: a.id,
      label: t(a.label),
      category: a.category,
      combo: overrides[a.id] ?? a.def,
      kind: a.kind ?? "press",
    })),
    ...Array.from(useExtensionActions.getState().actions.values(), (e): BindingInfo => ({
      id: e.id,
      label: e.label,
      category: e.category,
      combo: overrides[e.id] ?? e.def,
      kind: e.kind,
      extensionId: e.extensionId,
    })),
  ];
}

export function setBinding(actionId: string, combo: string): void {
  const o = { ...useKeybindings.getState().overrides };
  if (combo === DEFAULTS[actionId]) delete o[actionId];
  else o[actionId] = combo;
  persist(o);
}

export function resetBinding(actionId: string): void {
  const o = { ...useKeybindings.getState().overrides };
  delete o[actionId];
  persist(o);
}

export function resetAllBindings(): void {
  persist({});
}

// ─── Extension-registered actions ────────────────────────────────────────────

interface ExtensionActionEntry {
  extensionId: string;
  id: string;
  /** As the extension's language shows it. */
  label: string;
  /** As the extension registered it, in English. */
  source: string;
  category: ActionCategory;
  def: string;
  kind: KeyActionKind;
  handler: () => void;
  onRelease?: () => void;
}

/** Reactive store so Preferences ▸ Shortcuts re-renders when extensions load. */
export const useExtensionActions = create<{ actions: Map<string, ExtensionActionEntry> }>(
  () => ({ actions: new Map() }),
);

export function registerExtensionAction(
  extensionId: string,
  c: {
    id: string;
    label: string;
    category?: ActionCategory;
    defaultCombo: string;
    kind?: KeyActionKind;
    handler: () => void;
    onRelease?: () => void;
  },
): void {
  const holder = Object.hasOwn(DEFAULTS, c.id) ? "Safelight" : useExtensionActions.getState().actions.get(c.id)?.extensionId;
  if (holder !== undefined && holder !== extensionId) {
    console.warn(`[extensions] ${extensionId}: "${c.id}" is already registered by ${holder}; registerKeybinding ignored`);
    return;
  }
  useExtensionActions.setState((s) => {
    const next = new Map(s.actions);
    next.set(c.id, {
      extensionId,
      id: c.id,
      label: extensionLabel(extensionId, c.label),
      source: c.label,
      category: c.category ?? "General",
      def: c.defaultCombo,
      kind: c.kind === "hold" || c.kind === "wheel" ? c.kind : "press",
      handler: c.handler,
      ...(typeof c.onRelease === "function" ? { onRelease: c.onRelease } : {}),
    });
    return { actions: next };
  });
  warnIfComboHeld(extensionId, c.id, c.defaultCombo);
}

// An extension's action names are registered in English and shown in its
// language, switching with it (#326).
onAnyExtensionLanguageChange((extensionId) =>
  useExtensionActions.setState((s) => {
    const next = new Map(s.actions);
    for (const [id, a] of s.actions)
      if (a.extensionId === extensionId) next.set(id, { ...a, label: extensionLabel(extensionId, a.source) });
    return { actions: next };
  }),
);

const actionName = (a: { id: string; extensionId?: string }): string => `${a.extensionId ?? "Safelight"} ("${a.id}")`;

/** Name, for the extension's developer, every other action on `combo` and the
 *  one that has the keys (keysHolder). All stay registered. */
function warnIfComboHeld(extensionId: string, id: string, combo: string): void {
  if (combo === "") return;
  const { overrides } = useKeybindings.getState();
  const held = liveCombos(overrides).filter((e) => e.id !== id && e.combo === combo);
  if (held.length === 0) return;
  const holder = keysHolder(combo, overrides);
  if (!holder) return;
  console.warn(
    `[extensions] ${extensionId}: "${id}" defaults to ${combo}, which ${held.map(actionName).join(", ")} already uses. ` +
      `${actionName(holder)} has the key: the person's own keys come first, then Safelight's, ` +
      `then official or verified extensions', then by extension id. Rebind one in Preferences ▸ Shortcuts to use both.`,
  );
}

/** Drop every action `extensionId` registered, as its extension is swept. A
 *  key of one still held is forgotten without its release: the extension is
 *  going, and its own teardown undoes what the press did. */
export function unregisterExtensionActions(extensionId: string): void {
  for (const [code, h] of heldKeys) if (h.extensionId === extensionId) heldKeys.delete(code);
  useExtensionActions.setState((s) => {
    const next = new Map(s.actions);
    for (const [id, e] of next) {
      if (e.extensionId === extensionId) next.delete(id);
    }
    return { actions: next };
  });
}

/** Remove action `id` if `extensionId` registered it; another extension's is
 *  refused with a warning naming both. A rebind of it is kept, so registering
 *  it again brings the person's combo back. */
export function unregisterExtensionAction(extensionId: string, id: string): void {
  const holder = useExtensionActions.getState().actions.get(id)?.extensionId;
  if (holder === undefined) return;
  if (holder !== extensionId) {
    console.warn(`[extensions] ${extensionId}: "${id}" is registered by ${holder}; unregisterKeybinding ignored`);
    return;
  }
  releaseHeldKeys((h) => h.actionId === id);
  useExtensionActions.setState((s) => {
    const next = new Map(s.actions);
    next.delete(id);
    return { actions: next };
  });
}

/** Safelight's own live combos, aliases included, in every module. */
function coreCombos(overrides: Record<string, string>): Set<string> {
  return new Set(
    liveCombos(overrides)
      .filter((c) => c.extensionId === undefined && c.combo !== "")
      .map((c) => c.combo),
  );
}

// Whether an extension is official or verified, whose defaults come before
// other extensions' (shortcut-trust.ts supplies it; the store doesn't know
// the trust registry).
let trustedExtension: (extensionId: string) => boolean = () => false;

/** Set how the shortcuts tell an official or verified extension. */
export function setTrustedExtensionCheck(check: (extensionId: string) => boolean): void {
  trustedExtension = check;
}

/** The extension actions that can have `combo`, the one a press runs first:
 *  an action the person bound to it, then official and verified extensions'
 *  defaults, then every other default, each by extension id and action id,
 *  so load order never decides. A default on one of Safelight's own combos
 *  has none: Safelight keeps its keys. */
function extensionHolders(combo: string, overrides: Record<string, string>, core: Set<string>): ExtensionActionEntry[] {
  const bound = (ea: ExtensionActionEntry) => overrides[ea.id] !== undefined;
  const on = [...useExtensionActions.getState().actions.values()].filter(
    (ea) => (overrides[ea.id] ?? ea.def) === combo && (bound(ea) || !core.has(combo)),
  );
  const rank = new Map(on.map((ea) => [ea, bound(ea) ? 0 : trustedExtension(ea.extensionId) ? 1 : 2]));
  const byRank = (a: ExtensionActionEntry, b: ExtensionActionEntry) => (rank.get(a) ?? 2) - (rank.get(b) ?? 2);
  return on.sort(
    (a, b) =>
      byRank(a, b) ||
      (a.extensionId < b.extensionId ? -1 : a.extensionId > b.extensionId ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** The extension action a press of `e` runs: the one that has its combo (see
 *  extensionHolders). A wheel action is never a key's. */
export function matchExtensionAction(e: KeyboardEvent): ExtensionActionEntry | null {
  const { overrides } = useKeybindings.getState();
  const core = coreCombos(overrides);
  for (const combo of comboCandidates(e)) {
    const holder = extensionHolders(combo, overrides, core).find((ea) => ea.kind !== "wheel");
    if (holder) return holder;
  }
  return null;
}

/** The action that has extension action `actionId`'s keys instead of it, or
 *  null when it has them itself or is no extension's. */
export function extensionKeysHolder(actionId: string, overrides: Record<string, string>): ConflictingAction | null {
  const mine = useExtensionActions.getState().actions.get(actionId);
  if (!mine) return null;
  const combo = overrides[actionId] ?? mine.def;
  if (combo === "") return null;
  const core = coreCombos(overrides);
  const holder =
    overrides[actionId] === undefined && core.has(combo)
      ? liveCombos(overrides).find((c) => c.extensionId === undefined && c.combo === combo)
      : extensionHolders(combo, overrides, core)[0];
  return holder && holder.id !== actionId ? asConflicting(holder) : null;
}

/** Extension defaults that share a combo with another action, and so don't
 *  get it, for the person to be told: who has the keys (Safelight's own
 *  action, or the extension action a press runs), and the default actions
 *  that don't. Clashes the person made by binding keys are theirs and left
 *  out. By combo. */
export interface ShortcutClash {
  combo: string;
  holder: ConflictingAction;
  others: ConflictingAction[];
}

/** The action a press of `combo` runs: Safelight's own on one of its combos,
 *  otherwise the first of extensionHolders. */
function keysHolder(
  combo: string,
  overrides: Record<string, string>,
  core = coreCombos(overrides),
  live = liveCombos(overrides),
): ConflictingAction | undefined {
  const coreHolder = core.has(combo) ? live.find((c) => c.extensionId === undefined && c.combo === combo) : undefined;
  return coreHolder ?? extensionHolders(combo, overrides, core)[0];
}

export function extensionShortcutClashes(overrides: Record<string, string>): ShortcutClash[] {
  const core = coreCombos(overrides);
  const live = liveCombos(overrides);
  const clashes: ShortcutClash[] = [];
  const combos = [...new Set(live.filter((c) => c.extensionId !== undefined && c.combo !== "").map((c) => c.combo))];
  for (const combo of combos.sort()) {
    const holder = keysHolder(combo, overrides, core, live);
    if (!holder) continue;
    const others = live.filter(
      (c) => c.extensionId !== undefined && c.combo === combo && c.id !== holder.id && overrides[c.id] === undefined,
    );
    if (others.length > 0) clashes.push({ combo, holder: asConflicting(holder), others: others.map(asConflicting) });
  }
  return clashes;
}

// ─── Held keys ───────────────────────────────────────────────────────────────

interface HeldKey {
  extensionId: string;
  actionId: string;
  /** Pressed with Cmd: macOS sends no key-up for a key let go while Cmd is
   *  down, so Cmd's own key-up ends it. */
  meta: boolean;
  release: () => void;
}

// By physical key: the release is that key coming up, whatever the modifiers
// and the character it types by then.
const heldKeys = new Map<string, HeldKey>();

const heldKeyOf = (e: KeyboardEvent): string => e.code || e.key;

/** Call `release` when the key `e` pressed comes up, or on releaseAllHeldKeys.
 *  A key repeat of the press already held keeps its first release; a fresh
 *  press of a key still held (its key-up was lost) releases the old one first. */
export function holdUntilKeyUp(e: KeyboardEvent, action: { extensionId: string; id: string }, release: () => void): void {
  const code = heldKeyOf(e);
  const held = heldKeys.get(code);
  if (held && e.repeat && held.actionId === action.id && held.extensionId === action.extensionId) return;
  if (held) releaseHeldKeys((h) => h === held);
  heldKeys.set(code, { extensionId: action.extensionId, actionId: action.id, meta: e.metaKey, release });
}

/** Release what the key `e` brought up was holding; Cmd coming up releases
 *  every key pressed with it. */
export function releaseHeldKey(e: KeyboardEvent): void {
  if (e.key === "Meta") {
    releaseHeldKeys((h) => h.meta);
    return;
  }
  const held = heldKeys.get(heldKeyOf(e));
  if (held) releaseHeldKeys((h) => h === held);
}

/** Release every held key, for the window losing focus or being hidden, where
 *  the key-up never arrives. */
export function releaseAllHeldKeys(): void {
  releaseHeldKeys(() => true);
}

function releaseHeldKeys(which: (h: HeldKey) => boolean): void {
  for (const [code, h] of heldKeys) {
    if (!which(h)) continue;
    heldKeys.delete(code);
    h.release();
  }
}

/** Whether `e` is action `actionId`'s live shortcut: a keydown or keyup by
 *  the dispatcher's rules (layouts, AltGr, a key typed into a field left to
 *  it, or one the element it's aimed at owns), a wheel event for a wheel
 *  action. False while the app's shortcuts stand down or the event comes from
 *  an open native <dialog>. */
export function matchesAction(e: KeyboardEvent | WheelEvent, actionId: string): boolean {
  if (shortcutsSuspended() || inNativeDialog(e.target)) return false;
  const live = liveCombos(useKeybindings.getState().overrides)
    .filter((c) => c.id === actionId && c.combo !== "")
    .map((c) => c.combo);
  if (live.length === 0) return false;
  if (isWheelEvent(e)) return live.includes(comboFromWheelEvent(e));
  if (typesIntoField(e) || ownsKey(e) || movesFocus(e)) return false;
  return comboCandidates(e).some((c) => live.includes(c));
}

const isWheelEvent = (e: KeyboardEvent | WheelEvent): e is WheelEvent => "deltaY" in e;

/** Follow rebinds made in other windows. Call once at boot. */
export function initKeybindings(): void {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    useKeybindings.setState({ overrides: parseOverrides(e.newValue) });
  });
}

// The global handlers stand down while something owns the keyboard: the
// Preferences combo recorder (they listen in the capture phase too and would
// otherwise execute the very key being recorded), the welcome setup, core
// dialogues. Each holder takes a hold and releases it, so overlapping holders
// can close in any order without lifting the suspension under another.
const holds = new Set<symbol>();

/** Suspend the app's shortcuts until the returned release is called. A
 *  release counts once, however often it's called. */
export function suspendShortcuts(): () => void {
  const hold = Symbol("shortcut-hold");
  holds.add(hold);
  return () => void holds.delete(hold);
}

export const shortcutsSuspended = (): boolean => holds.size > 0;

/** Drop every hold and held key, for test teardown when a spec leaves one
 *  behind. */
export function resetShortcutHoldsForTests(): void {
  holds.clear();
  heldKeys.clear();
}

/** True when the key comes from inside an open native <dialog>. Core's own
 *  dialogues close through the escape stack; an extension's modal <dialog> (the
 *  Map's Set location) has no way onto it, so it owns its keys outright:
 *  Escape closes it rather than exiting a Develop tool behind it, and Ctrl
 *  combos stay with its fields. */
export function inNativeDialog(t: EventTarget | null): boolean {
  return t instanceof Element && t.closest("dialog[open]") !== null;
}

/** True when the element the key is aimed at, or one around it, keeps the key
 *  for itself: its data-own-keys attribute lists combos in the shortcut
 *  grammar, space-separated ("F2", "Delete Ctrl+D"), or its ARIA role moves
 *  with the key (roleOwnsKey). The app's shortcuts leave those keys to it, as
 *  data-own-escape does Esc, so a list row's F2 renames the row rather than
 *  the photo and a focused slider's arrows step the slider. */
export function ownsKey(e: KeyboardEvent): boolean {
  if (!(e.target instanceof Element)) return false;
  if (roleOwnsKey(e, e.target)) return true;
  const owner = e.target.closest<HTMLElement>("[data-own-keys]");
  if (!owner) return false;
  const owned = (owner.dataset.ownKeys ?? "").split(/\s+/);
  return comboCandidates(e).some((c) => owned.includes(c));
}

const STEP_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
const PAGE_KEYS = [...STEP_KEYS, "PageUp", "PageDown"];

/** The keys each ARIA role's keyboard pattern moves with, for the widget and
 *  the items inside it alike. A toolbar's arrows are optional in the pattern
 *  and core's bars don't take them, so a toolbar claims none. */
const ROLE_KEYS: Readonly<Record<string, readonly string[]>> = {
  slider: PAGE_KEYS,
  spinbutton: PAGE_KEYS,
  scrollbar: PAGE_KEYS,
  separator: STEP_KEYS,
  listbox: PAGE_KEYS,
  option: PAGE_KEYS,
  grid: PAGE_KEYS,
  treegrid: PAGE_KEYS,
  gridcell: PAGE_KEYS,
  tree: PAGE_KEYS,
  treeitem: PAGE_KEYS,
  tablist: STEP_KEYS,
  tab: STEP_KEYS,
  radiogroup: STEP_KEYS,
  radio: STEP_KEYS,
  menubar: STEP_KEYS,
  menu: STEP_KEYS,
  menuitem: STEP_KEYS,
  menuitemcheckbox: STEP_KEYS,
  menuitemradio: STEP_KEYS,
  combobox: STEP_KEYS,
};

const NATIVE_ROLES: Readonly<Record<string, string>> = { range: "slider", radio: "radio" };

const WIDGET_SELECTOR = [
  ...Object.keys(ROLE_KEYS).map((role) => `[role="${role}"]`),
  ...Object.keys(NATIVE_ROLES).map((type) => `input[type="${type}"]`),
].join(",");

/** True when the key, without Ctrl or Cmd, is one the focused widget's role
 *  moves with: a slider's arrows, Home, End and Page keys, a tab strip's
 *  arrows. The nearest widget around the target decides. Its Ctrl and Cmd
 *  combos stay the app's unless it lists them in data-own-keys. A widget whose
 *  keys are the app's own shortcuts marks itself data-app-keys: a photo cell,
 *  whose arrows are the culling keys moving the active photo. */
function roleOwnsKey(e: KeyboardEvent, target: Element): boolean {
  if (e.ctrlKey || e.metaKey) return false;
  const widget = target.closest<HTMLElement>(WIDGET_SELECTOR);
  if (!widget || widget.dataset.appKeys != null) return false;
  const role =
    widget instanceof HTMLInputElement ? NATIVE_ROLES[widget.type] : widget.getAttribute("role")?.trim().split(/\s+/)[0];
  return role !== undefined && (ROLE_KEYS[role]?.includes(e.key) ?? false);
}

/** True when the key is Tab or Shift+Tab on a control in the tab order that
 *  the keyboard brought focus to. It moves focus on, so no shortcut bound to
 *  it fires (a keyboard user could never leave a panel's first button while
 *  Tab also hid every panel). Focus left by a click or a slider drag came from
 *  the pointer, so Tab there still hides the panels. `:focus-visible` can't
 *  tell these apart: Chromium sets it on any focused element once a key is
 *  pressed, the Tab itself included. */
export function movesFocus(e: KeyboardEvent): boolean {
  return (
    e.key === "Tab" &&
    !(e.ctrlKey || e.metaKey || e.altKey) &&
    e.target instanceof HTMLElement &&
    e.target.tabIndex >= 0 &&
    e.target === keyboardFocused
  );
}

let lastInputWasKey = false;
let keyboardFocused: EventTarget | null = null;

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  const pointer = () => {
    lastInputWasKey = false;
  };
  document.addEventListener("keydown", () => (lastInputWasKey = true), true);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("mousedown", pointer, true);
  document.addEventListener("focusin", (e) => (keyboardFocused = lastInputWasKey ? e.target : null), true);
}

/** True when the event target actually accepts typed text — shortcuts must
 *  stay out of its way. Sliders, checkboxes and buttons are NOT editable:
 *  after dragging a slider it keeps focus, and Ctrl+Z should still undo. */
export function isEditableTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  // Custom canvas editors (tone curve, mask handles, …) opt in via
  // data-keyboard-capture so global bare-key shortcuts defer to them while
  // focused — their own onKeyDown owns arrows/Enter/Delete/etc. Their Ctrl/Cmd
  // combos (Ctrl+Z, …) still reach the app: see typesIntoField.
  if (t.dataset.keyboardCapture != null) return true;
  // An open menu owns its bare keys too: letters jump to its items, and the
  // culling shortcuts' ↑/↓ would otherwise also step the photo behind it.
  if (t.closest('[role="menu"]')) return true;
  if (t instanceof HTMLSelectElement) return true;
  return acceptsText(t);
}

const NON_TEXT_INPUTS: ReadonlySet<string> = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "color",
  "file",
  "submit",
  "reset",
]);

/** True when `t` takes typed text, so it has a copy, paste and undo of its own. */
function acceptsText(t: HTMLElement): boolean {
  if (t instanceof HTMLTextAreaElement) return true;
  if (t instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(t.type);
  return t.isContentEditable;
}

/** True when the keydown types into a text field rather than giving a
 *  shortcut. Only a Ctrl/Cmd combo is a shortcut there: Alt/Option types
 *  characters on a Mac (Option+[ is "“", a German Mac's @ and [), and so does
 *  AltGr, which Linux reports on its own and Windows as Ctrl+Alt. A Ctrl+Alt
 *  that gives a Latin letter or digit is a shortcut on both; one that types
 *  anything else (German "{", Polish "ą") is Windows AltGr. The field also
 *  keeps its own copy, paste, cut, undo, redo and select-all, with or without
 *  Shift. A control that only takes bare keys (a dropdown, a curve canvas, an
 *  open menu) types no text, so its Ctrl/Cmd combos are the app's unless it
 *  lists one in data-own-keys. */
export function typesIntoField(e: KeyboardEvent): boolean {
  if (!isEditableTarget(e.target)) return false;
  if (!(e.ctrlKey || e.metaKey)) return true;
  if (!(e.target instanceof HTMLElement && acceptsText(e.target))) return false;
  if (TEXT_EDIT_KEYS.has(e.key.toLowerCase())) return true;
  // On a non-Latin layout the typed key is no Latin letter (Ctrl+Z is "я"), so
  // the combo is matched by its physical key.
  const physical = /^Key([A-Z])$/.exec(e.code ?? "")?.[1].toLowerCase();
  if (physical && TEXT_EDIT_KEYS.has(physical) && !/^[a-z]$/i.test(e.key)) return true;
  if (e.ctrlKey && e.altKey && !onMac()) return !/^[A-Za-z0-9]$/.test(e.key);
  return !!e.getModifierState?.("AltGraph");
}

const TEXT_EDIT_KEYS: ReadonlySet<string> = new Set(["c", "v", "x", "z", "y", "a"]);

// The US-layout character of each physical punctuation key, which the default
// combos are written in.
const CODE_KEYS: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
};

/** The combo key of the physical key `code`, or null for keys without one. A
 *  letter key only stands in for a typed character that isn't a Latin letter
 *  (Cyrillic, Option's ©): on QWERTZ or AZERTY the letter follows the label. */
function keyFromCode(code: string, typed: string): string | null {
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1];
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return /^[a-z]$/i.test(typed) ? null : letter[1];
  return CODE_KEYS[code] ?? null;
}

export const onMac = (): boolean => globalThis.window?.safelightNative?.platform === "darwin";

function joinCombo(ctrl: boolean, shift: boolean, alt: boolean, k: string): string {
  const parts: string[] = [];
  if (ctrl) parts.push("Ctrl");
  if (shift) parts.push("Shift");
  if (alt) parts.push("Alt");
  parts.push(k);
  return parts.join("+");
}

/** The combos a keydown may mean, best first; empty for bare modifier presses.
 *  The typed key comes first, then the key at its position on a US layout, so
 *  digit and bracket shortcuts still reach layouts that type other characters
 *  there (AZERTY's "&" on the 1 key). macOS Option composes a character
 *  (Option+[ types "“"), so an Option combo is the physical key, and failing
 *  that the composed character bare: a German Mac types "[" as Option+5.
 *  Windows reports AltGr as Ctrl+Alt; the symbol it types is the key. */
function comboCandidates(e: KeyboardEvent): string[] {
  const k = e.key;
  if (k === "Control" || k === "Shift" || k === "Alt" || k === "Meta") return [];
  const ctrl = e.ctrlKey || e.metaKey;
  const typed = k.length === 1 ? k.toUpperCase() : k;
  const physical = k.length === 1 || k === "Dead" ? keyFromCode(e.code ?? "", k) : null;
  const asTyped = joinCombo(ctrl, e.shiftKey, e.altKey, typed);
  // A dead key (Option+E, US-International's ') names no key of its own.
  if (k === "Dead" && physical) return [joinCombo(ctrl, e.shiftKey, e.altKey, physical)];
  if (e.altKey && onMac()) {
    if (!physical) return [asTyped];
    const byPosition = [joinCombo(ctrl, e.shiftKey, true, physical), joinCombo(ctrl, e.shiftKey, false, typed)];
    // Bindings recorded before Option combos went by position hold the
    // composed character ("Alt+©"), so it is still tried last. An ASCII one
    // is a key of its own (German Option+5 is "["), which "Alt+[" means.
    return /^[\x20-\x7e]$/.test(k) ? byPosition : [...byPosition, asTyped];
  }
  // A letter or digit under Ctrl+Alt is a deliberate combo even where the
  // layout has AltGr; only a symbol is AltGr typing.
  if (e.ctrlKey && e.altKey && /^[^A-Za-z0-9]$/.test(k) && e.getModifierState?.("AltGraph")) {
    return [joinCombo(e.metaKey, e.shiftKey, false, typed), asTyped];
  }
  return physical && physical !== typed
    ? [asTyped, joinCombo(ctrl, e.shiftKey, e.altKey, physical)]
    : [asTyped];
}

/** Normalized combo from a keydown event; null for bare modifier presses. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  return comboCandidates(e)[0] ?? null;
}

/** Normalized combo from a wheel event — the same grammar as comboFromEvent
 *  with "Wheel" as the key, so wheel gestures store and conflict-check like
 *  any other binding. */
export function comboFromWheelEvent(e: WheelEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");
  parts.push("Wheel");
  return parts.join("+");
}

/** Combo has no modifier keys and is a single printable character. */
export function isBareKey(combo: string): boolean {
  return !combo.includes("+") || combo === "+";
}

/** First action (within `categories`) whose binding matches the event. */
export function matchAction(
  e: KeyboardEvent,
  categories: ActionCategory[],
): string | null {
  const { overrides } = useKeybindings.getState();
  for (const combo of comboCandidates(e)) {
    for (const a of KEY_ACTIONS) {
      if (!categories.includes(a.category)) continue;
      const override = overrides[a.id];
      if ((override ?? a.def) === combo) return a.id;
      // Built-in aliases (e.g. Ctrl+Y for redo) apply until the user rebinds.
      if (override === undefined && a.altDef === combo) return a.id;
    }
  }
  return null;
}

/** An action that shares another's keys; `extensionId` is unset for
 *  Safelight's own. */
export interface ConflictingAction {
  id: string;
  label: string;
  extensionId?: string;
}

// `global` entries overlap every scope: extension actions match in any module
// (matchExtensionAction ignores scope).
interface LiveCombo extends ConflictingAction {
  category: ActionCategory;
  combo: string;
  global: boolean;
}

function liveCombos(overrides: Record<string, string>): LiveCombo[] {
  return [
    ...KEY_ACTIONS.map((a) => ({
      id: a.id,
      label: t(a.label),
      category: a.category,
      combo: overrides[a.id] ?? a.def,
      global: false,
    })),
    // Built-in aliases are live only while unbound (see matchAction); scan them
    // under their action's id so an alias collision surfaces too.
    ...KEY_ACTIONS.flatMap((a) =>
      a.altDef !== undefined && overrides[a.id] === undefined
        ? [{ id: a.id, label: t(a.label), category: a.category, combo: a.altDef, global: false }]
        : [],
    ),
    ...Array.from(useExtensionActions.getState().actions.values()).map((e) => ({
      id: e.id,
      label: e.label,
      extensionId: e.extensionId,
      category: e.category,
      combo: overrides[e.id] ?? e.def,
      global: true,
    })),
  ];
}

// Unbound actions (empty combo) never clash: flip H/V ship unbound.
const clash = (a: LiveCombo, b: LiveCombo): boolean =>
  a.id !== b.id &&
  a.combo !== "" &&
  a.combo === b.combo &&
  (a.global ||
    b.global ||
    a.category === b.category ||
    a.category === "General" ||
    b.category === "General");

const asConflicting = ({ id, label, extensionId }: ConflictingAction): ConflictingAction =>
  extensionId === undefined ? { id, label } : { id, label, extensionId };

/** Conflicts: same combo used twice in scopes that can both be active
 *  (same category, or one of them General). Returns the set of action ids.
 *  Extension-registered actions take part as if General, since they match in
 *  every module. */
export function findConflicts(
  overrides: Record<string, string>,
): Set<string> {
  const out = new Set<string>();
  const entries = liveCombos(overrides);
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (clash(entries[i], entries[j])) {
        out.add(entries[i].id);
        out.add(entries[j].id);
      }
    }
  }
  return out;
}

/** The other actions sharing `actionId`'s live keys, by the same rules as
 *  findConflicts. */
export function findConflictsWith(
  actionId: string,
  overrides: Record<string, string>,
): ConflictingAction[] {
  const entries = liveCombos(overrides);
  const mine = entries.filter((e) => e.id === actionId);
  const others = new Map<string, ConflictingAction>();
  for (const e of entries) {
    if (mine.some((m) => clash(m, e))) others.set(e.id, asConflicting(e));
  }
  return [...others.values()];
}
