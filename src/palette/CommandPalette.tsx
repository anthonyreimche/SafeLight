// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The command palette (Ctrl+Shift+P) and quick open (Ctrl+P): one box that
// finds commands, folders and photos by name. It opens over the app without
// dimming it, since a photo is judged against what surrounds it, takes the
// keyboard while it is up, and gives focus back before what was picked runs.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import type { ExtensionManifest } from "@/extensions/types";
import { registeredCommand, useRegistry } from "@/extensions/registry";
import { useT, type CoreKey } from "@/i18n";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import { comboFromEvent, getBinding, suspendShortcuts, useExtensionActions, useKeybindings } from "@/state/keybindings-store";
import { MenuLabel } from "@/ui/components/Menu";
import { prettyCombo } from "@/ui/components/ShortcutField";
import { useBackdropDismiss } from "@/ui/components/backdrop-dismiss";
import { MENU_SURFACE } from "@/ui/floating";
import { commandItems, type PaletteItem } from "./commands";
import { runConsoleCommand, useAskedCommand, wordsOf } from "./console-command";
import {
  closePalette,
  noteCommand,
  notePlace,
  openPalette,
  recentCommands,
  recentPlaces,
  usePaletteStore,
  type PaletteLead,
} from "./palette-store";
import { folderItems, isPlace, photoRow, searchPhoto } from "./places";
import { paletteSections, type PaletteRow, type PaletteSection, type SectionId } from "./results";

const HEADING: Readonly<Record<SectionId, CoreKey>> = {
  recent: "palette.recent",
  commands: "palette.commands",
  folders: "palette.folders",
  photos: "palette.photos",
};

const PAGE = 10;

export function CommandPalette() {
  const lead = usePaletteStore((s) => s.open);
  const asked = useAskedCommand((s) => s.name);
  if (lead) return <Finder lead={lead} />;
  return asked === null ? null : <WordsFor key={asked} name={asked} />;
}

/** The extensions on disk, so one that is turned off is found too. */
function useInstalled(): readonly ExtensionManifest[] {
  const [installed, setInstalled] = useState<readonly ExtensionManifest[]>([]);
  useEffect(() => {
    let left = false;
    window.safelightNative?.plugins
      .list()
      .then((list) => !left && setInstalled(list))
      .catch(() => {});
    return () => {
      left = true;
    };
  }, []);
  return installed;
}

function Finder({ lead }: { lead: PaletteLead }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const installed = useInstalled();
  const registry = useRegistry();
  const actions = useExtensionActions((s) => s.actions);
  const overrides = useKeybindings((s) => s.overrides);
  const photos = useCatalogStore((s) => s.photos);
  const tree = useProjectStore((s) => s.tree);

  // Read again when what they list changes, such as an extension that finishes
  // starting while the palette is open.
  const commands = useMemo(() => commandItems(installed), [installed, registry, actions, overrides, t]);
  const folders = useMemo(() => folderItems(), [tree, registry, t]);
  const recent = useMemo(() => ({ recentCommands: recentCommands(), recentPlaces: recentPlaces() }), []);
  const sections = useMemo(
    () => paletteSections(query, lead, { commands, folders, photos, searchPhoto, photoRow, ...recent }),
    [query, lead, commands, folders, photos, recent],
  );

  const pick = (item: PaletteItem) => {
    if (item.disabled) return;
    if (isPlace(item.id)) notePlace(item.id);
    else noteCommand(item.id);
    // Focus goes back first: what runs may read it or move it.
    flushSync(closePalette);
    item.run();
  };

  return (
    <PaletteBox
      label={t("action.app.commands")}
      placeholder={t("palette.placeholder")}
      query={query}
      onQuery={setQuery}
      sections={sections.map((s) => ({ ...s, heading: t(HEADING[s.id]) }))}
      empty={t("palette.none", { query: query.trim() })}
      onPick={pick}
      onClose={closePalette}
    />
  );
}

/** The step that takes a console command's words: its forms, and its first
 *  words and examples to fill in. */
function WordsFor({ name }: { name: string }) {
  const t = useT();
  const [line, setLine] = useState("");
  const command = registeredCommand(name);
  const close = () => useAskedCommand.setState({ name: null });
  // Its extension stopped meanwhile.
  useEffect(() => {
    if (!command) close();
  }, [command]);
  if (!command) return null;

  const typed = line.trimStart().toLowerCase();
  const fill = (id: string, words: string, where: string, more: string): PaletteRow[] =>
    words.toLowerCase().startsWith(typed) && words !== line.trim()
      ? [{ item: { id, title: words, where, run: () => setLine(words + more) }, marks: [], showAlias: false }]
      : [];
  const verb = `${name} `;
  // The list below says what may come first; the forms show for the one typed.
  const [start] = typed.split(/\s+/);
  const forms = start
    ? command.usage.filter((form) => form.toLowerCase().startsWith(verb + start))
    : command.subcommands?.length
      ? []
      : command.usage;
  const rows = [
    ...(command.subcommands ?? []).flatMap((s) => fill(`word:${s.name}`, s.name, s.summary, " ")),
    ...(command.examples ?? []).flatMap((e) =>
      e.startsWith(verb) ? fill(`example:${e}`, e.slice(verb.length), t("palette.examples"), "") : [],
    ),
  ];
  return (
    <PaletteBox
      label={t("palette.words", { name })}
      placeholder={(command.usage[0] ?? "").replace(verb, "")}
      prefix={name}
      query={line}
      onQuery={setLine}
      sections={rows.length > 0 ? [{ id: "commands", rows, count: rows.length }] : []}
      note={forms}
      startsUnpicked
      onPick={(item) => item.run()}
      onEnter={() => {
        flushSync(close);
        void runConsoleCommand(command, wordsOf(line));
      }}
      onClose={close}
    />
  );
}

interface BoxProps {
  label: string;
  placeholder: string;
  /** Fixed text before what is typed. */
  prefix?: string;
  query: string;
  onQuery(query: string): void;
  sections: readonly (PaletteSection & { heading?: string })[];
  /** Said when nothing matches. */
  empty?: string;
  /** Lines under the field. */
  note?: readonly string[];
  /** No row is picked until an arrow key picks one; Enter is `onEnter` then. */
  startsUnpicked?: boolean;
  onPick(item: PaletteItem): void;
  onEnter?(): void;
  onClose(): void;
}

const stop = (e: SyntheticEvent) => e.stopPropagation();

function PaletteBox({
  label,
  placeholder,
  prefix,
  query,
  onQuery,
  sections,
  empty,
  note,
  startsUnpicked = false,
  onPick,
  onEnter,
  onClose,
}: BoxProps) {
  const t = useT();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const first = startsUnpicked ? -1 : 0;
  const [active, setActive] = useState(first);
  const backdrop = useBackdropDismiss(onClose);
  const flat = sections.flatMap((s) => s.rows);
  const picked = active < flat.length ? active : first;

  // Before paint, and undone as it closes, so what is picked runs with focus
  // back where it was.
  useLayoutEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const release = suspendShortcuts();
    inputRef.current?.focus();
    return () => {
      release();
      before?.focus();
    };
  }, []);

  const typed = useRef(query);
  if (typed.current !== query) {
    typed.current = query;
    if (active !== first) setActive(first);
  }

  const move = (to: number) => {
    setActive(to);
    listRef.current?.querySelector(`[data-row="${to}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    // An input method's own Enter, arrows and Esc choose its characters.
    if (e.nativeEvent.isComposing) return;
    const last = flat.length - 1;
    const step: Record<string, () => void> = {
      ArrowDown: () => move(picked >= last ? 0 : picked + 1),
      ArrowUp: () => move(picked <= 0 ? last : picked - 1),
      PageDown: () => move(Math.min(last, picked + PAGE)),
      PageUp: () => move(Math.max(0, picked - PAGE)),
    };
    if (e.key === "Escape") onClose();
    else if (e.key === "Enter") {
      if (picked >= 0 && flat[picked]) onPick(flat[picked].item);
      else onEnter?.();
    } else if (Object.hasOwn(step, e.key)) {
      if (last >= 0) step[e.key]();
    } else if (e.key !== "Tab" && !ownShortcut(e.nativeEvent, onClose)) return;
    e.preventDefault();
  };

  let at = -1;
  return createPortal(
    <div
      className="fixed inset-0 z-[180]"
      {...backdrop}
      // Focus stays in the field on a press anywhere in the palette.
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target !== inputRef.current) e.preventDefault();
      }}
      onDoubleClick={stop}
      onContextMenu={stop}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`sl-enter-fade absolute left-1/2 top-[46px] flex w-[560px] max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col overflow-hidden ${MENU_SURFACE}`}
      >
        <div className="flex shrink-0 items-center gap-2 p-1.5">
          {prefix !== undefined && (
            <span aria-hidden="true" className="shrink-0 pl-1.5 text-[13px] text-text-secondary">
              {prefix}
            </span>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={placeholder}
            aria-label={label}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={picked >= 0 && flat[picked] ? `${id}-${picked}` : undefined}
            aria-describedby={note?.length ? `${id}-note` : undefined}
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-sm bg-surface-1 px-1.5 py-1 text-[13px] text-text-primary outline-none placeholder:text-text-muted"
          />
        </div>
        {note !== undefined && note.length > 0 && (
          <div id={`${id}-note`} className="shrink-0 px-3 pb-1.5 text-[11px] text-text-muted">
            {note.map((form) => (
              <div key={form} className="truncate" title={form}>
                {form}
              </div>
            ))}
          </div>
        )}
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className={`max-h-[calc(60vh/var(--sl-ui-scale,1))] overflow-y-auto overscroll-contain ${flat.length > 0 ? "pb-1" : ""}`}
        >
          {sections.map((s) => (
            <div key={s.id} role="group" aria-labelledby={s.heading && `${id}-${s.id}`} className="not-first:mt-1">
              {s.heading && (
                <MenuLabel id={`${id}-${s.id}`}>
                  <span className="flex justify-between gap-2">
                    <span>{s.heading}</span>
                    {s.count > s.rows.length && (
                      <span className="tabular-nums tracking-normal">
                        {t("palette.firstOf", { shown: s.rows.length, count: s.count })}
                      </span>
                    )}
                  </span>
                </MenuLabel>
              )}
              {s.rows.map((row) => {
                const index = ++at;
                return (
                  <Row
                    key={row.item.id}
                    id={`${id}-${index}`}
                    index={index}
                    row={row}
                    active={index === picked}
                    onPoint={() => index !== picked && setActive(index)}
                    onPick={() => onPick(row.item)}
                  />
                );
              })}
            </div>
          ))}
        </div>
        {flat.length === 0 && empty && <p className="px-3 pb-2 pt-0.5 text-[11px] text-text-muted">{empty}</p>}
        <div role="status" className="sr-only">
          {query.trim() !== "" && (flat.length === 0 ? empty : t("palette.results", { count: flat.length }))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The palette's own two shortcuts, which the app's handler has stood down
 *  for: the one that opened it closes it, the other changes what leads. */
function ownShortcut(e: globalThis.KeyboardEvent, close: () => void): boolean {
  const combo = comboFromEvent(e);
  const lead = (["commands", "places"] as const).find(
    (l) => combo !== null && combo === getBinding(l === "commands" ? "app.commands" : "app.goTo"),
  );
  if (!lead) return false;
  if (usePaletteStore.getState().open === lead) close();
  else if (usePaletteStore.getState().open) openPalette(lead);
  return true;
}

function Row({
  id,
  index,
  row: { item, marks, showAlias },
  active,
  onPoint,
  onPick,
}: {
  id: string;
  index: number;
  row: PaletteRow;
  active: boolean;
  onPoint(): void;
  onPick(): void;
}) {
  const t = useT();
  const tooltip = item.disabled ? t("palette.unavailable") : item.tooltip;
  return (
    <div
      id={id}
      role="option"
      data-row={index}
      aria-selected={active}
      aria-disabled={item.disabled || undefined}
      title={tooltip ?? `${item.title}${item.where && ` · ${item.where}`}`}
      // Moving, not entering: a list scrolled by the arrow keys slides rows
      // under a pointer that is only resting there.
      onPointerMove={onPoint}
      onClick={onPick}
      className={`flex w-full items-center gap-2 px-3 py-1 text-[11px] ${
        active ? "bg-surface-3 text-text-primary" : "text-text-secondary"
      } ${item.disabled ? "cursor-not-allowed" : ""}`}
    >
      <span aria-hidden="true" className="w-3 shrink-0 text-slider-fill">
        {item.checked ? "✓" : ""}
      </span>
      <span className={`min-w-0 truncate ${item.disabled ? "opacity-40" : ""}`}>
        <Marked text={item.title} marks={marks} />
        {showAlias && ` · ${item.alias}`}
      </span>
      <span className="max-w-[70%] shrink-0 truncate text-text-muted">{item.where}</span>
      {item.combo && <span className="ml-auto shrink-0">{prettyCombo(item.combo)}</span>}
    </div>
  );
}

/** `text` with the letters at `marks` brighter. */
function Marked({ text, marks }: { text: string; marks: readonly number[] }) {
  if (marks.length === 0) return text;
  const on = new Set(marks);
  const runs: { text: string; marked: boolean }[] = [];
  Array.from({ length: text.length }, (_, i) => {
    const marked = on.has(i);
    const last = runs.at(-1);
    if (last?.marked === marked) last.text += text[i];
    else runs.push({ text: text[i], marked });
  });
  return runs.map((run, i) =>
    run.marked ? (
      <span key={i} className="font-semibold text-text-primary">
        {run.text}
      </span>
    ) : (
      run.text
    ),
  );
}
