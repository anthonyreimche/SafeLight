// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ICC profiles a test needs that buildIccProfile, which writes the export
// spaces', doesn't give.

/** A greyscale profile whose one tone curve is the power `gamma`. */
export function grayIccProfile(gamma: number): Uint8Array<ArrayBuffer> {
  const TAG_AT = 144;
  const bytes = new Uint8Array(TAG_AT + 16);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
  view.setUint32(0, bytes.length);
  view.setUint32(8, 0x02100000);
  text(12, "mntrGRAYXYZ ");
  text(36, "acsp");
  view.setUint32(128, 1);
  text(132, "kTRC");
  view.setUint32(136, TAG_AT);
  view.setUint32(140, 14);
  text(TAG_AT, "curv");
  view.setUint32(TAG_AT + 8, 1);
  view.setUint16(TAG_AT + 12, Math.round(gamma * 256));
  return bytes;
}
