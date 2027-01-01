// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The palette's list for what is typed: commands, folders and photos under
// their own headings, what leads first.

import type { PaletteItem } from "./commands";
import { closeMatch, looseMatcher, queryWords, type Match, type Searchable } from "./match";
import type { PaletteLead } from "./palette-store";

export interface PaletteRow {
  item: PaletteItem;
  marks: readonly number[];
  /** Show the alias beside the title: it is what matched. */
  showAlias: boolean;
}

export type SectionId = "recent" | "commands" | "folders" | "photos";

export interface PaletteSection {
  id: SectionId;
  rows: PaletteRow[];
  /** How many matched, more than `rows` holds past the limit. */
  count: number;
}

export interface PaletteSources<Photo> {
  commands: readonly PaletteItem[];
  folders: readonly PaletteItem[];
  photos: readonly Photo[];
  /** What a photo is searched by, and its row; a row is only made for a photo
   *  that shows, of tens of thousands. */
  searchPhoto(photo: Photo): Searchable;
  photoRow(photo: Photo): PaletteItem;
  /** The ids used last, newest first. */
  recentCommands: readonly string[];
  recentPlaces: readonly string[];
}

const ROWS = 50;
const RECENT_ROWS = 6;

/** What having been used last adds to a match: enough to come before one that
 *  matches as well, not before a clearly better one. */
const RECENT_WORTH = 15;
/** What leading adds to a heading's best match. */
const LEAD_WORTH = 25;
/** A command that can't run now goes under those that match as well and can,
 *  but not under worse matches: Enter would run one of those instead. */
const DISABLED_COST = 10;

const plain = (item: PaletteItem): PaletteRow => ({ item, marks: [], showAlias: false });

const section = (id: SectionId, rows: PaletteRow[], count = rows.length): PaletteSection => ({ id, rows, count });

const filled = (sections: PaletteSection[]) => sections.filter((s) => s.rows.length > 0);

/** What shows before anything is typed. */
function untyped<P extends { id: string }>(lead: PaletteLead, from: PaletteSources<P>): PaletteSection[] {
  const commands = from.commands.filter((item) => !item.disabled);
  const recentOf = (ids: readonly string[], find: (id: string) => PaletteItem | undefined) =>
    ids.flatMap((id) => find(id) ?? []).slice(0, RECENT_ROWS).map(plain);
  if (lead === "places" && from.folders.length > 0) {
    const byId = new Map(from.folders.map((item) => [item.id, item]));
    const photo = (id: string) => from.photos.find((p) => id === `photo:${p.id}`);
    const place = (id: string) => {
      const found = photo(id);
      return byId.get(id) ?? (found && from.photoRow(found));
    };
    return filled([section("recent", recentOf(from.recentPlaces, place)), section("folders", from.folders.map(plain))]);
  }
  const byId = new Map(commands.map((item) => [item.id, item]));
  return filled([
    section("recent", recentOf(from.recentCommands, (id) => byId.get(id))),
    section("commands", commands.map(plain)),
  ]);
}

interface Scored<T> {
  thing: T;
  match: Match;
  score: number;
}

function matches<T>(
  things: readonly T[],
  match: (thing: T) => Match | null,
  worth: (thing: T, score: number) => number = (_, score) => score,
): Scored<T>[] {
  const found: Scored<T>[] = [];
  for (const thing of things) {
    const hit = match(thing);
    if (hit) found.push({ thing, match: hit, score: worth(thing, hit.score) });
  }
  return found.sort((a, b) => b.score - a.score);
}

export function paletteSections<P extends { id: string }>(
  query: string,
  lead: PaletteLead,
  from: PaletteSources<P>,
): PaletteSection[] {
  const words = queryWords(query);
  if (words.length === 0) return untyped(lead, from);

  const recent = new Map(from.recentCommands.map((id, i) => [id, RECENT_WORTH * (1 - i / from.recentCommands.length)]));
  const worth = (item: PaletteItem, score: number) =>
    score + (recent.get(item.id) ?? 0) - (item.disabled ? DISABLED_COST : 0);
  const close = (item: Searchable) => closeMatch(words, item);

  let commands = matches(from.commands, close, worth);
  let folders = matches(from.folders, close);
  const photos = matches(from.photos, (photo) => close(from.searchPhoto(photo)));
  if (commands.length + folders.length + photos.length === 0) {
    const loose = looseMatcher(query);
    commands = matches(from.commands, loose, worth);
    folders = matches(from.folders, loose);
  }

  const rows = (found: Scored<PaletteItem>[]) =>
    found.slice(0, ROWS).map(({ thing, match }) => ({ item: thing, marks: match.marks, showAlias: match.byAlias }));
  const best = (found: Scored<unknown>[], leads: boolean) => (found[0]?.score ?? 0) + (leads ? LEAD_WORTH : 0);
  const places = lead === "places";
  return filled(
    [
      { at: best(commands, !places), section: section("commands", rows(commands), commands.length) },
      { at: best(folders, places), section: section("folders", rows(folders), folders.length) },
      {
        at: best(photos, places),
        section: section(
          "photos",
          rows(photos.slice(0, ROWS).map((hit) => ({ ...hit, thing: from.photoRow(hit.thing) }))),
          photos.length,
        ),
      },
    ]
      .sort((a, b) => b.at - a.at)
      .map((s) => s.section),
  );
}
