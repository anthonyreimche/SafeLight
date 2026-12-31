// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.files: save a file the person places. On the desktop the main process
// asks with the OS save dialogue and writes where it was pointed (fs:saveFile,
// privileged, so the extension never names a path); in the browser it is a
// download, which can't report a cancel. Reading part of a file is the
// project's own ranged read.

import { nativeFs } from "@/project/native-fs";

export { readFileSlice as readRange, type FileSlice } from "@/project/native-fs";

const TEXT_TYPE = "text/plain;charset=utf-8";
const BYTES_TYPE = "application/octet-stream";

/** Hand a blob to the browser's download as `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel a download the browser hasn't begun.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Structured cloning sends a view's whole buffer, so a view onto part of one
// is copied out first.
async function ownBytes(data: Blob | Uint8Array): Promise<Uint8Array> {
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice();
}

function asBlob(data: Blob | Uint8Array, mime: string | undefined): Blob {
  if (!(data instanceof Blob)) return new Blob([data.slice()], { type: mime ?? BYTES_TYPE });
  const type = mime ?? (data.type || BYTES_TYPE);
  return type === data.type ? data : data.slice(0, data.size, type);
}

export async function saveBytes(name: string, data: Blob | Uint8Array, mime?: string): Promise<boolean> {
  const save = nativeFs()?.saveFile;
  if (save) return save(name, await ownBytes(data));
  downloadBlob(asBlob(data, mime), name);
  return true;
}

export function saveText(name: string, text: string, mime: string = TEXT_TYPE): Promise<boolean> {
  return saveBytes(name, new TextEncoder().encode(text), mime);
}
