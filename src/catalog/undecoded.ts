// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photos no decoder read this session, told to the person once per cause with a
// way out (ui/components/UndecodedNotice.tsx): the decoder that reads them is turned
// off, or every one that runs has failed on them.

import { create } from "zustand";
import { decoderKeyName, isOfficialDecoder, officialDecoder, type OfficialDecoderId } from "./official-decoders";
import { formatOf, type CoreDecoderId, type DecoderFormat } from "./image-decoders";

/** "off": the format's own decoder isn't running. "failed": the decoders that run
 *  can't read the file. */
export type UndecodedCause = "off" | "failed";

/** Photos of the formats one built-in decoder holds, by what kept them from being
 *  read. */
export interface UndecodedPhotos {
  decoder: CoreDecoderId | OfficialDecoderId;
  cause: UndecodedCause;
  /** What to call them: "RAW", or the format's own name. */
  label: string;
  /** The formats among them, by id. */
  formats: readonly string[];
  files: ReadonlySet<string>;
}

interface UndecodedState {
  photos: readonly UndecodedPhotos[];
  /** Why the photo open in Develop shows no pixels of its own, or null. */
  open: { filename: string; cause: UndecodedCause } | null;
  dismissed: readonly string[];
}

const DISMISSED_KEY = "sl_undecoded_dismissed";

function savedDismissals(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export const useUndecoded = create<UndecodedState>(() => ({ photos: [], open: null, dismissed: savedDismissals() }));

/** What a dismissal is kept under: a failure by the decoder's version, so a version
 *  that may read more is told of again. */
const dismissalOf = ({ decoder, cause }: Pick<UndecodedPhotos, "decoder" | "cause">): string =>
  cause === "off" ? `${decoder}:off` : `${decoderKeyName(decoder)}:failed`;

/** The decoder to tell of: the format's own, or the DNG Decoder where it is the one
 *  that isn't running. */
export const undecodedBy = ({ core }: DecoderFormat, cause: UndecodedCause): UndecodedPhotos["decoder"] =>
  cause === "off" && isOfficialDecoder(core) && officialDecoder(core) ? "dng" : core;

export function noteUndecoded(filename: string, cause: UndecodedCause): void {
  const format = formatOf(filename);
  if (!format) return;
  const { photos } = useUndecoded.getState();
  const decoder = undecodedBy(format, cause);
  const known = photos.find((p) => p.decoder === decoder && p.cause === cause);
  if (known?.files.has(filename)) return;
  const next: UndecodedPhotos = {
    decoder,
    cause,
    label: format.raw ? "RAW" : format.label,
    formats: [...new Set([...(known?.formats ?? []), format.id])],
    files: new Set([...(known?.files ?? []), filename]),
  };
  useUndecoded.setState({ photos: [...photos.filter((p) => p !== known), next] });
}

/** Say why the photo open in Develop settled on a preview; null once it hasn't. */
export function noteOpenUndecoded(open: UndecodedState["open"]): void {
  if (open !== useUndecoded.getState().open) useUndecoded.setState({ open });
}

/** The causes still to be told of: not dismissed, and still so. */
export const untold = ({ photos, dismissed }: UndecodedState): UndecodedPhotos[] =>
  photos.filter((p) => !dismissed.includes(dismissalOf(p)) && (p.cause === "failed" || stillOff(p.decoder)));

const stillOff = (decoder: UndecodedPhotos["decoder"]): boolean => isOfficialDecoder(decoder) && officialDecoder(decoder) === null;

/** Say no more of it: for good for a failure, until the next launch for a decoder
 *  that is turned off. */
export function dismissUndecoded(told: Pick<UndecodedPhotos, "decoder" | "cause">): void {
  const dismissed = [...useUndecoded.getState().dismissed, dismissalOf(told)];
  useUndecoded.setState({ dismissed });
  if (told.cause === "off") return;
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed.filter((d) => !d.endsWith(":off"))));
  } catch {}
}
