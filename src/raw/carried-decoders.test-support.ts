// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The TIFF and Netpbm decoders that come with Safelight, for core's own tests: the
// extensions' real files, their Worker's code run on this thread.

import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { dropImageDecoders, registerImageDecoder } from "@/catalog/image-decoders";
import type { ImageDecodeRequest, ImageDecoderContribution } from "@/extensions/api/library";
import type { CodesFrom, DecodedCodes } from "./file-codes";

type Carried = "tiff" | "netpbm";

interface Answer {
  ok: boolean;
  reason?: string;
  outOfMemory?: boolean;
  image?: object;
}

interface Scope {
  onmessage: ((e: { data: object }) => void) | null;
  postMessage(answer: Answer): void;
}

const folderOf = (id: Carried): string => path.resolve(__dirname, `../../public/bundled-extensions/safelight.${id}/dist`);

const load = (file: string): Promise<Record<string, unknown>> => import(/* @vite-ignore */ pathToFileURL(file).href + `?${Math.random()}`);

/** The Worker's answer to one job. */
async function runWorker(id: Carried): Promise<(job: object) => Answer> {
  const folder = folderOf(id);
  const file = readdirSync(folder).find((name) => /^worker-.*\.js$/.test(name));
  if (!file) throw new Error(`no Worker in ${folder}`);
  let last: Answer = { ok: false };
  const scope: Scope = { onmessage: null, postMessage: (answer) => void (last = answer) };
  const before = Object.getOwnPropertyDescriptor(globalThis, "self");
  Object.defineProperty(globalThis, "self", { value: scope, configurable: true, writable: true });
  try {
    await load(path.join(folder, file));
  } finally {
    if (before) Object.defineProperty(globalThis, "self", before);
    else Reflect.deleteProperty(globalThis, "self");
  }
  return (job) => {
    scope.onmessage?.({ data: job });
    return last;
  };
}

async function contribution(id: Carried): Promise<ImageDecoderContribution> {
  const answer = await runWorker(id);
  const module = await load(path.join(folderOf(id), "index.js"));
  const make = module[`${id}Decoder`] as (workers: object, most: number) => ImageDecoderContribution;
  const key = id === "tiff" ? "request" : "eightBit";
  const decode = async (bytes: ArrayBuffer, asked: unknown) => {
    const { ok, image, reason, outOfMemory } = answer({ bytes, [key]: asked });
    if (ok) return image;
    throw Object.assign(new Error(reason), outOfMemory ? { transient: true, outOfMemory } : {});
  };
  return make({ decode, dispose() {} }, 2);
}

const made = new Map<Carried, Promise<ImageDecoderContribution>>();
const decoderOf = (id: Carried): Promise<ImageDecoderContribution> => {
  const held = made.get(id) ?? contribution(id);
  made.set(id, held);
  return held;
};

/** Run the decoders as the carried extensions do, until stopCarriedDecoders. */
export async function startCarriedDecoders(): Promise<void> {
  for (const id of ["tiff", "netpbm"] as const) registerImageDecoder(`safelight.${id}`, await decoderOf(id));
}

export function stopCarriedDecoders(): void {
  for (const id of ["tiff", "netpbm"]) dropImageDecoders(`safelight.${id}`);
}

/** What the decoder answers for `file`, or null where it can't read it. */
export async function decodedCodes(
  file: Blob,
  id: Carried,
  asked: Pick<ImageDecodeRequest, "eightBit" | "targetEdge"> = {},
): Promise<DecodedCodes | null> {
  const decoder = await decoderOf(id);
  const request = { name: `a.${id}`, read: () => file.arrayBuffer(), signal: new AbortController().signal, ...asked };
  try {
    return (await decoder.decode(file, request as ImageDecodeRequest)) as DecodedCodes;
  } catch (e) {
    if ((e as { outOfMemory?: boolean }).outOfMemory) throw e;
    return null;
  }
}

/** Where a test's file is read from: its decoder's answer, or itself for the browser's. */
export async function codesFrom(file: Blob, decoder: Carried | "browser", asked?: Parameters<typeof decodedCodes>[2]): Promise<CodesFrom | null> {
  if (decoder === "browser") return { file };
  const codes = await decodedCodes(file, decoder, asked);
  return codes && { codes };
}
