// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pixels of a photo's layers (catalog/pixel-layers.ts): 8-bit PNG files in
// .safelight/blobs/, named by their content, under the original's id. An edit
// only names them, so a history step keeps the pixels it was made with. A file
// goes once no step of the original or its copies names it any more.

import { catalogStorage, type CatalogStorage } from "@/catalog/storage";
import { isPixelId, layerOwner, LAYERS_KEY, MAX_LAYER_PIXELS, pixelIdsIn, type LayerPixels } from "@/catalog/pixel-layers";
import type { LayerPicture } from "@/extensions/api/layers";
import { historyHooks } from "@/git/hooks";
import { safeName } from "@/project/fs";
import { useCatalogStore } from "./catalog-store";

const fileKey = (id: string): string => `${LAYERS_KEY}.${id}`;

/** The pixels stored lately, by id, so the first frame that draws them doesn't
 *  wait for the disk. */
const FRESH_MS = 30_000;
const fresh = new Map<string, Blob>();

function sizeWithin(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(MAX_LAYER_PIXELS / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** `picture` as an 8-bit PNG, made smaller when it holds more than MAX_LAYER_PIXELS. */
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
  await storage.putPhotoBlob(owner, fileKey(id), bytes);
  fresh.set(id, blob);
  setTimeout(() => fresh.delete(id), FRESH_MS);
  return { id, width, height };
}

/** The pixels stored as `id`, as they are in the file, or null when it isn't
 *  there or can't be read. */
export async function readPixels(owner: string, id: string): Promise<ImageBitmap | null> {
  const bytes = fresh.has(id) ? null : await catalogStorage().getPhotoBlob?.(owner, fileKey(id));
  const blob = fresh.get(id) ?? (bytes ? new Blob([bytes.slice()], { type: "image/png" }) : null);
  if (!blob) return null;
  return createImageBitmap(blob, { colorSpaceConversion: "none" }).catch(() => null);
}

const FILE = new RegExp(`^(.+)\\.${LAYERS_KEY.replace(".", "\\.")}\\.([0-9a-f]{32})\\.bin$`);

/** Every pixel file of the open project that no step of its photo or that
 *  photo's copies names, as [photo, id]. One whose photo isn't in the catalogue
 *  is left alone. */
async function unnamedFiles(storage: CatalogStorage): Promise<[owner: string, id: string][]> {
  const files = ((await storage.listPhotoBlobFiles?.()) ?? []).flatMap((name) => {
    const [, photo, id] = FILE.exec(name) ?? [];
    return photo !== undefined && isPixelId(id) ? [{ photo, id }] : [];
  });
  if (files.length === 0) return [];
  const wanted = new Set(files.map((f) => f.photo));
  const owners = new Map<string, string>();
  const named = new Map<string, Set<string>>();
  for (const photo of useCatalogStore.getState().photos) {
    const owner = layerOwner(photo);
    const key = safeName(owner);
    if (!wanted.has(key)) continue;
    owners.set(key, owner);
    const ids = named.get(key) ?? new Set();
    for (const id of pixelIdsIn((await storage.getEditState(photo.id))?.stack ?? [])) ids.add(id);
    named.set(key, ids);
  }
  return files.flatMap(({ photo, id }) => {
    const owner = owners.get(photo);
    return owner === undefined || named.get(photo)?.has(id) ? [] : [[owner, id] as [string, string]];
  });
}

/** The unnamed files the last look found, and the project it looked in. */
let seen: { storage: CatalogStorage; files: ReadonlySet<string> } | null = null;

/** Removes the pixel files no step names, once two looks in a row find them so:
 *  a layer being added has its file before its step. One the project's history
 *  leaves out for its size stays, as no older version could bring it back.
 *  Resolves with whether another look is due. */
export async function sweepLayerFiles(): Promise<boolean> {
  const storage = catalogStorage();
  const unnamed = await unnamedFiles(storage);
  if (catalogStorage() !== storage) return false;
  const before = seen?.storage === storage ? seen.files : new Set<string>();
  const left = new Set<string>();
  for (const [owner, id] of unnamed) {
    const file = `${owner}/${id}`;
    if (!before.has(file)) {
      left.add(file);
      continue;
    }
    const bytes = await storage.getPhotoBlob?.(owner, fileKey(id));
    if (!bytes || (await historyHooks.leavesOut(bytes.length))) continue;
    await storage.putPhotoBlob?.(owner, fileKey(id), null);
  }
  seen = { storage, files: left };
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
