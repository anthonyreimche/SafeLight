// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The catalogue as its history's files: each photo's path and git blob id,
// worked out from what the storage holds now. A photo's text is made again
// only when its record, edit or stamps are other objects than last time (the
// storage replaces them on a change, never changing one in place; catalog-json
// relies on the same), and is not kept: only the ids are. The work yields now
// and then, so a big catalogue's first pass leaves the window responsive.

import type { CatalogPhoto, EditState, StoredPhoto } from "@/catalog/types";
import type { ChangeStamp, PhotoStamps } from "@/project/change-stamps";
import { localKey, mirrorPhoto, mirrorPhotoText, photoKey, photoPath, type MirrorPhoto } from "./mirror-format";

export interface MirrorSource {
  heldRecords(): readonly (CatalogPhoto | StoredPhoto)[];
  heldEditState(id: string): EditState | undefined;
  changeStampsOf(id: string): { photo: PhotoStamps | undefined; edit: ChangeStamp | undefined };
}

interface Held {
  key: string;
  record: object;
  edit: object | undefined;
  photoStamps: object | undefined;
  editStamp: object | undefined;
  path: string;
  oid: string;
}

const encoder = new TextEncoder();

/** Git's id for a file holding `content`: SHA-1 of "blob <length>\0" and the bytes. */
export async function blobOid(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === "string" ? encoder.encode(content) : content;
  const head = encoder.encode(`blob ${bytes.byteLength}\0`);
  const whole = new Uint8Array(head.byteLength + bytes.byteLength);
  whole.set(head, 0);
  whole.set(bytes, head.byteLength);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", whole));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const yieldNow = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A photo's text without its change times: what the person can see of it. */
export const contentText = (photo: MirrorPhoto): string => mirrorPhotoText({ ...photo, changed: {} });

export class PhotoMirror {
  private held = new Map<string, Held>();
  /** Photos just put back from a commit, by id: that file's id, and its text
   *  without times. The write-back stamps what it writes anew, so the text
   *  differs in its times alone; while what it holds is still the commit's,
   *  the photo counts as that commit's file, so a checkout or branch switch
   *  leaves nothing to commit and keeps the commit's times for later merges. */
  private pinned = new Map<string, { oid: string; content: string }>();

  pin(id: string, oid: string, photo: MirrorPhoto): void {
    this.pinned.set(id, { oid, content: contentText(photo) });
  }

  /** Photo `id`'s file went into a commit as `oid`: its held state is that
   *  file now, and any pin is done with. */
  committed(id: string, oid: string): void {
    this.pinned.delete(id);
    const held = this.held.get(id);
    if (held) held.oid = oid;
  }

  /** Each record's key: photoKey, or, for a record whose key an earlier one
   *  holds (two copies with one name), its own id (localKey). */
  private keys = new Map<string, string>();

  private keyOf(record: CatalogPhoto | StoredPhoto): string {
    return this.keys.get(record.id) ?? photoKey(record);
  }

  /** Every photo's key, path and blob id, by photo id. */
  async build(source: MirrorSource, { yieldEvery = 250 }: { yieldEvery?: number } = {}): Promise<Map<string, { key: string; path: string; oid: string }>> {
    const records = source.heldRecords();
    const taken = new Set<string>();
    this.keys = new Map();
    for (const record of records) {
      let key = photoKey(record);
      if (taken.has(key)) key = localKey(record.id);
      taken.add(key);
      this.keys.set(record.id, key);
    }
    const out = new Map<string, { key: string; path: string; oid: string }>();
    let n = 0;
    for (const record of records) {
      const key = this.keys.get(record.id)!;
      const edit = source.heldEditState(record.id);
      const stamps = source.changeStampsOf(record.id);
      const was = this.held.get(record.id);
      if (was && was.key === key && was.record === record && was.edit === edit && was.photoStamps === stamps.photo && was.editStamp === stamps.edit) {
        out.set(record.id, { key, path: was.path, oid: was.oid });
        continue;
      }
      const path = photoPath(key);
      const photo = mirrorPhoto(record, edit, stamps, key);
      let oid = await blobOid(mirrorPhotoText(photo));
      const pin = this.pinned.get(record.id);
      if (pin) {
        if (pin.content === contentText(photo)) oid = pin.oid;
        else this.pinned.delete(record.id);
      }
      this.held.set(record.id, { key, record, edit, photoStamps: stamps.photo, editStamp: stamps.edit, path, oid });
      out.set(record.id, { key, path, oid });
      if (++n % yieldEvery === 0) await yieldNow();
    }
    for (const id of this.held.keys()) if (!out.has(id)) this.held.delete(id);
    return out;
  }

  /** The text of photo `id`'s file as the storage holds it now, or with its
   *  edit as `edit` gives it (an edit as it stood before a write). */
  text(
    source: MirrorSource,
    id: string,
    edit?: { edit: EditState | undefined; editStamp: ChangeStamp | undefined },
  ): string | null {
    const record = source.heldRecords().find((r) => r.id === id);
    if (!record) return null;
    const stamps = source.changeStampsOf(id);
    return edit
      ? mirrorPhotoText(mirrorPhoto(record, edit.edit, { photo: stamps.photo, edit: edit.editStamp }, this.keyOf(record)))
      : mirrorPhotoText(mirrorPhoto(record, source.heldEditState(id), stamps, this.keyOf(record)));
  }

  /** Texts for many photos at once, by id (one pass over the records). */
  texts(source: MirrorSource, ids: ReadonlySet<string>): Map<string, string> {
    const out = new Map<string, string>();
    for (const record of source.heldRecords())
      if (ids.has(record.id))
        out.set(record.id, mirrorPhotoText(mirrorPhoto(record, source.heldEditState(record.id), source.changeStampsOf(record.id), this.keyOf(record))));
    return out;
  }
}
