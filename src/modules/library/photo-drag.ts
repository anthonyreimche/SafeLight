// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The payload photos carry when dragged from a photo surface (the Library grid,
// the Map's strip) to a drop target (a folder, a collection, a keyword). The
// type and the JSON id list are what extensions released before this module
// read and write themselves, so they must not change.

const TYPE = "application/x-safelight-photos";

/** A drag or drop event: React's or the DOM's. */
export interface PhotoDragEvent {
  readonly dataTransfer: DataTransfer | null;
}

export interface PhotoDrag {
  /** The MIME type the ids travel under. */
  readonly type: typeof TYPE;
  /** Put `ids` on a drag as it starts, for a target to copy or move. */
  set(e: PhotoDragEvent, ids: readonly string[]): void;
  /** The ids a drop carries, or null when it carries no photos. */
  read(e: PhotoDragEvent): string[] | null;
  /** Whether a drag carries photos, by its type alone, which is all a
   *  `dragover` may read. */
  has(e: PhotoDragEvent): boolean;
}

function read(e: PhotoDragEvent): string[] | null {
  const raw = e.dataTransfer?.getData(TYPE);
  if (!raw) return null;
  let ids: unknown;
  try {
    ids = JSON.parse(raw);
  } catch {
    return null;
  }
  return Array.isArray(ids) && ids.every((id) => typeof id === "string") ? ids : null;
}

export const PHOTO_DRAG: PhotoDrag = Object.freeze({
  type: TYPE,
  set(e: PhotoDragEvent, ids: readonly string[]) {
    const dt = e.dataTransfer;
    if (!dt) return;
    dt.setData(TYPE, JSON.stringify(ids));
    // A drop's dropEffect must be one effectAllowed names, or the browser
    // refuses it: Folders moves photos, Collections and keywords copy them.
    dt.effectAllowed = "copyMove";
  },
  read,
  has: (e: PhotoDragEvent) => e.dataTransfer?.types.includes(TYPE) ?? false,
});
