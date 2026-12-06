// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Putting photos back as a history holds them (a checkout, a merge, a resolved
// conflict) as ordinary changes, so the grid, Develop, History, the other
// windows and Studio Collab see them as they see any edit:
//
//   - ratings, flags, labels, keywords, stacks, copy names and input profiles
//     go in one catalogue write (restorePhotoFields), and turns follow, all in
//     one undo step of the Library's (groupMetadataUndo);
//   - edits go through Paste Settings' path (appendStoredSnapshots): a history
//     step on each photo, stored with one write, the open photo reloaded.
//
// The photo open in Develop is settled first, so a slider still settling is a
// step of its own rather than lost. A record restore never makes or removes
// a photo: one the catalogue lacks is left out.

import type { RestorableFields } from "@/catalog/types";
import type { DevelopParams } from "@/catalog/develop-params";
import { freshParams, normalizeParams, type EditState } from "@/catalog/types";
import { writeInTurn } from "@/catalog/edit-writes";
import { useDevelopStore } from "@/state/develop-store";
import { broadcast } from "@/state/broadcast";
import { emitEditCommit } from "@/extensions/registry";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { computedParamsOf } from "@/extensions/param-registry";
import { appendStoredSnapshots, storedSnapshotTargets } from "@/catalog/stored-edit";
import { useCatalogStore } from "@/state/catalog-store";
import { groupMetadataUndo, recordMetadataStep } from "@/state/metadata-undo";
import { settleOpenEdit } from "@/state/develop-store";
import { stableText } from "./stable-json";
import { storedEdit, type MirrorPhoto } from "./mirror-format";
import { catalogStorage } from "@/catalog/storage";

const same = (a: unknown, b: unknown) => stableText(a ?? null) === stableText(b ?? null);

const kindOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/** The params a history holds, to store as a step. A history is kept as JSON
 *  and may come from another machine, so the params are stored as they are only
 *  while every setting holds the kind of value its default does (a number, an
 *  object, an array; null where null is allowed); a value of the wrong kind
 *  otherwise takes its default, and the rest go through normalizeParams. Stored as they are, a commit's
 *  file and the catalogue's agree byte for byte. */
function storableParams(params: Record<string, unknown>, asShot: number): DevelopParams {
  const fresh: Record<string, unknown> = { ...freshParams(asShot) };
  const fits = (key: string, value: unknown) =>
    !(key in fresh) || value === null || fresh[key] === null || kindOf(value) === kindOf(fresh[key]);
  // The check is what makes the stored record a DevelopParams as far as every
  // reader is concerned: they all read it through normalizeParams.
  if (Object.entries(params).every(([key, value]) => fits(key, value))) return params as Partial<DevelopParams> as DevelopParams;
  const mended = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, fits(key, value) ? value : fresh[key]]));
  return normalizeParams(mended as Partial<DevelopParams>);
}

/** The record fields `wanted` sets that differ from `held`. */
function fieldChanges(held: { rating: number; flag: string; colorLabel: string; keywords: string[]; stackId?: string; stackCover?: true; copyName?: string; inputProfile?: string }, wanted: MirrorPhoto): RestorableFields | null {
  const out: RestorableFields = {};
  if (held.rating !== wanted.rating) out.rating = wanted.rating;
  if (held.flag !== wanted.flag) out.flag = wanted.flag;
  if (held.colorLabel !== wanted.colorLabel) out.colorLabel = wanted.colorLabel;
  if (!same(held.keywords, wanted.keywords)) out.keywords = [...wanted.keywords];
  if ((held.stackId ?? null) !== (wanted.stack?.id ?? null) || !!held.stackCover !== !!wanted.stack?.cover) {
    out.stackId = wanted.stack?.id;
    out.stackCover = wanted.stack?.cover ? true : undefined;
  }
  if ((held.copyName ?? null) !== (wanted.copyName ?? null)) out.copyName = wanted.copyName;
  if ((held.inputProfile ?? null) !== (wanted.inputProfile ?? null)) out.inputProfile = wanted.inputProfile;
  return Object.keys(out).length > 0 ? out : null;
}

/** Put each photo back as `photos` hold it, labelled `label` in History and
 *  in the undo notice. Resolves with the ids of the photos it changed, and the
 *  ids it left out because the catalogue doesn't show them. */
export async function restorePhotos(photos: readonly MirrorPhoto[], label: string): Promise<{ restored: string[]; notInCatalogue: string[] }> {
  await settleOpenEdit();
  const shown = new Map(useCatalogStore.getState().photos.map((p) => [p.id, p] as const));
  const notInCatalogue: string[] = [];
  const fields = new Map<string, RestorableFields>();
  const turns = new Map<number, string[]>();
  const edits = new Map<string, MirrorPhoto["edit"]>();
  const storage = catalogStorage();
  for (const wanted of photos) {
    const held = shown.get(wanted.id);
    if (!held) {
      notInCatalogue.push(wanted.id);
      continue;
    }
    const changes = fieldChanges(held, wanted);
    if (changes) fields.set(wanted.id, changes);
    const turn = (((wanted.rotation - held.rotation) % 360) + 360) % 360;
    if (turn !== 0) turns.set(turn, [...(turns.get(turn) ?? []), wanted.id]);
    const current = storedEdit(storage.heldEditState?.(wanted.id) ?? (await storage.getEditState(wanted.id)));
    if (!same(current, wanted.edit)) edits.set(wanted.id, wanted.edit);
  }
  const restored = new Set<string>([...fields.keys(), ...[...turns.values()].flat(), ...edits.keys()]);
  if (restored.size === 0) return { restored: [], notInCatalogue };
  // Where each changed edit's cursor stood, so the Library's undo of the
  // restore can put it back (and redo forward again).
  const prior = new Map<string, EditState | undefined>();
  for (const id of edits.keys()) prior.set(id, storage.heldEditState?.(id) ?? (await storage.getEditState(id)));
  const moves: CursorMove[] = [];
  await groupMetadataUndo(
    label,
    async () => {
      if (fields.size > 0) await useCatalogStore.getState().restorePhotoFields(fields);
      for (const [turn, ids] of turns) await useCatalogStore.getState().rotatePhotos(ids, turn);
      const unedited = [...edits].filter(([, edit]) => edit === null).map(([id]) => id);
      const edited = [...edits].filter(([, edit]) => edit !== null).map(([id]) => id);
      if (unedited.length > 0) await moveCursors(unedited.map((id) => ({ photoId: id, to: () => 0 })));
      if (edited.length > 0)
        await appendStoredSnapshots(storedSnapshotTargets(edited), label, (base, target) => {
          const edit = edits.get(target.photoId);
          if (!edit) return null;
          // The commit holds no computed values (mirror-format storedEdit): the
          // photo keeps the ones it has.
          return { params: storableParams(edit.params, target.asShot), paramBag: { ...computedParamsOf(base.paramBag), ...edit.paramBag } };
        });
      for (const [id, before] of prior) {
        const after = storage.heldEditState?.(id) ?? (await storage.getEditState(id));
        if (!after) continue;
        moves.push({ photoId: id, from: before?.currentIndex ?? 0, at: after.currentIndex, step: after.stack[after.currentIndex] });
      }
      // The edits are no metadata step of their own: this empty one makes the
      // group a step whatever else changed, so its undo takes them back.
      if (moves.length > 0) recordMetadataStep({ kind: "group", label, steps: [], hooks: [] });
    },
    {
      onUndo: () => void moveCursors(moves.map((m) => ({ photoId: m.photoId, to: (s) => (s.stack[m.at] === m.step && s.currentIndex === m.at ? m.from : null) }))),
      onRedo: () => void moveCursors(moves.map((m) => ({ photoId: m.photoId, to: (s) => (s.stack[m.at] === m.step && s.currentIndex === m.from ? m.at : null) }))),
    },
  );
  return { restored: [...restored], notInCatalogue };
}

/** A restored photo's history: where its cursor was, where the restore left
 *  it, and the step it left it on. */
interface CursorMove {
  photoId: string;
  from: number;
  at: number;
  step: EditState["stack"][number] | undefined;
}

/** Move photos' history cursors without adding a step, as undo and redo do:
 *  `to` gives the index for a photo's state as stored now, or null to leave it.
 *  Taking a photo to its Original step (index 0) makes it unedited again, every
 *  step kept for redo. */
async function moveCursors(targets: { photoId: string; to: (state: EditState) => number | null }[]): Promise<void> {
  if (targets.length === 0) return;
  const storage = catalogStorage();
  const moved = await writeInTurn(
    targets.map((t) => t.photoId),
    async () => {
      const states: EditState[] = [];
      for (const { photoId, to } of targets) {
        const state = await storage.getEditState(photoId);
        if (!state || state.stack.length === 0) continue;
        const index = to(state);
        if (index === null || index === state.currentIndex || index < 0 || index >= state.stack.length) continue;
        states.push({ ...state, currentIndex: index });
      }
      if (states.length > 0) await storage.putEditStates(states);
      return states;
    },
  );
  if (moved.length === 0) return;
  const develop = useDevelopStore.getState();
  const open = storedSnapshotTargets(moved.map((s) => s.photoId)).find((t) => t.photoId === develop.photoId);
  if (open) await develop.loadEdit(open.photoId, open.asShot);
  for (const editState of moved) {
    try {
      const photo = useCatalogStore.getState().photos.find((p) => p.id === editState.photoId);
      if (photo) await emitEditCommit({ photo, editState });
      broadcast({ type: "edit-update", payload: { photoId: editState.photoId } });
    } catch (error) {
      console.warn(`[git] announcing ${editState.photoId} failed:`, error);
    }
  }
  refreshStoredThumbnails(moved.map((s) => s.photoId));
}
