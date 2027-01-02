// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pixels of a photo's layers (catalog/pixel-layers.ts): 8-bit PNG files in
// .safelight/blobs/, named by their content, under the original's id. An edit
// only names them, so a history step keeps the pixels it was made with. A file
// goes once no step of any photo names it, nor any catalogue saved beside the
// project's, which the person may go back to.

import { catalogStorage, type CatalogStorage } from "@/catalog/storage";
import { layerOwner, LAYERS_KEY, MAX_LAYER_EDGE, MAX_LAYER_PIXELS, pixelFile, pixelIdsIn, type LayerPixels } from "@/catalog/pixel-layers";
import type { LayerPicture } from "@/extensions/api/layers";
import { historyHooks } from "@/git/hooks";
import { safeName } from "@/project/fs";
import { useCatalogStore } from "./catalog-store";

const fileKey = (id: string): string => `${LAYERS_KEY}.${id}`;

/** The pixels stored lately, by id, so the first frame that draws them doesn't
 *  wait for the disk. */
const FRESH_MS = 30_000;
const fresh = new Map<string, Blob>();

/** Every one this window stored since it opened, which the steps that name them
 *  may not be saved with yet. The next session's sweep looks at them. */
const storedHere = new Set<string>();

function sizeWithin(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_LAYER_EDGE / Math.max(width, height), Math.sqrt(MAX_LAYER_PIXELS / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** `picture` as an 8-bit PNG, made smaller when it is larger than a layer may be. */
async function encoded(picture: LayerPicture): Promise<{ blob: Blob; width: number; height: number }> {
  const own = picture instanceof ImageBitmap;
  const image = own ? picture : await createImageBitmap(picture);
  try {
    const { width, height } = sizeWithin(image.width, image.height);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2D canvas for the layer");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, width, height);
    return { blob: await canvas.convertToBlob({ type: "image/png" }), width, height };
  } finally {
    if (!own) image.close();
  }
}

async function contentId(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Store `picture` for the photo whose files are under `owner`, in `storage`.
 *  Rejects when it couldn't be written. */
export async function storePixels(storage: CatalogStorage, owner: string, picture: LayerPicture): Promise<LayerPixels> {
  if (!storage.putPhotoBlob) throw new Error("no project is open to keep the layer in");
  const { blob, width, height } = await encoded(picture);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const id = await contentId(bytes);
  storedHere.add(id);
  await storage.putPhotoBlob(owner, fileKey(id), bytes);
  fresh.set(id, blob);
  setTimeout(() => fresh.delete(id), FRESH_MS);
  return { id, width, height };
}

/** The bytes of pixel file `id`: `owner`'s, or the same picture under another
 *  photo. Catalogues of one folder brought together can make the photo a copy of
 *  another, and its edit may have come from another photo whole. */
async function pixelBytes(storage: CatalogStorage, owner: string, id: string): Promise<Uint8Array | null> {
  const own = await storage.getPhotoBlob?.(owner, fileKey(id));
  if (own) return own;
  for (const name of (await storage.listPhotoBlobFiles?.()) ?? []) {
    const file = pixelFile(name);
    if (file?.id !== id || file.photo === undefined || file.photo === safeName(owner)) continue;
    const found = await storage.getPhotoBlob?.(file.photo, fileKey(id));
    if (found) return found;
  }
  return null;
}

/** The pixels stored as `id`, as they are in the file, or null when it isn't
 *  there or can't be read. */
export async function readPixels(owner: string, id: string): Promise<ImageBitmap | null> {
  const bytes = fresh.has(id) ? null : await pixelBytes(catalogStorage(), owner, id);
  const blob = fresh.get(id) ?? (bytes ? new Blob([bytes.slice()], { type: "image/png" }) : null);
  if (!blob) return null;
  return createImageBitmap(blob, { colorSpaceConversion: "none" }).catch(() => null);
}

/** Every pixel file of the open project that no step names, as [photo, id], the
 *  photo as file names have it. One whose photo isn't in the catalogue is left
 *  alone, as is every one when the steps can't be told. */
async function unnamedFiles(storage: CatalogStorage): Promise<[photo: string, id: string][]> {
  const files = ((await storage.listPhotoBlobFiles?.()) ?? []).flatMap((name) => pixelFile(name) ?? []);
  if (files.length === 0 || !storage.getAllEditStates) return [];
  const named = pixelIdsIn((await storage.getAllEditStates()).flatMap((edit) => edit.stack));
  const known = new Set(useCatalogStore.getState().photos.map((photo) => safeName(layerOwner(photo))));
  return files.flatMap(({ photo, id }) =>
    photo === undefined || !known.has(photo) || named.has(id) || storedHere.has(id) ? [] : [[photo, id] as [string, string]],
  );
}

/** The unnamed files the last look found, and the project it looked in. */
let seen: { storage: CatalogStorage; files: ReadonlySet<string> } | null = null;

/** Removes the pixel files no step names, once two looks in a row find them so:
 *  a layer being added in another window has its file before its step. One a saved
 *  catalogue names stays, and one the project's history leaves out for its size,
 *  as no older version could bring it back.
 *  Resolves with whether another look is due. */
export async function sweepLayerFiles(): Promise<boolean> {
  const storage = catalogStorage();
  const unnamed = await unnamedFiles(storage);
  if (catalogStorage() !== storage) return false;
  const before = seen?.storage === storage ? seen.files : new Set<string>();
  const nameOf = ([owner, id]: readonly [string, string]): string => `${owner}/${id}`;
  const again = unnamed.filter((file) => before.has(nameOf(file)));
  const left = new Set(unnamed.filter((file) => !before.has(nameOf(file))).map(nameOf));
  seen = { storage, files: left };
  const saved = again.length > 0 ? await storage.savedCatalogsNaming?.(new Set(again.map(([, id]) => id))) : undefined;
  for (const [owner, id] of again) {
    if (saved?.has(id)) continue;
    const bytes = await storage.getPhotoBlob?.(owner, fileKey(id));
    if (!bytes || (await historyHooks.leavesOut(bytes.length))) continue;
    await storage.putPhotoBlob?.(owner, fileKey(id), null);
  }
  return left.size > 0;
}

const SWEEP_AFTER_MS = 60_000;
let sweeping: ReturnType<typeof setTimeout> | null = null;

/** Look for pixel files to remove once things have been quiet for a minute. */
export function sweepLayerFilesSoon(): void {
  if (sweeping) clearTimeout(sweeping);
  sweeping = setTimeout(() => {
    sweeping = null;
    sweepLayerFiles().then(
      (again) => again && sweepLayerFilesSoon(),
      (e: unknown) => console.warn(`[layers] couldn't clear unused layer files: ${e instanceof Error ? e.message : String(e)}`),
    );
  }, SWEEP_AFTER_MS);
}
