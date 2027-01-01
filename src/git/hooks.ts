// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where the catalogue tells the project history (history.ts) about a project
// opened or left and a batch about to change many photos. A leaf, so the
// project store and Paste Settings reach the history without importing it;
// history.ts fills these in as the app starts, and until then they do nothing.

import type { CatalogStorage } from "@/catalog/storage";
import type { EditState } from "@/catalog/types";
import type { ChangeStamp } from "@/project/change-stamps";

/** An edit an extension is about to store, with the photo's edit as it stood. */
export interface EditWriteNote {
  photoId: string;
  /** The extension whose step it is. */
  source: string;
  before: EditState | undefined;
  beforeStamp: ChangeStamp | undefined;
}

export interface HistoryHooks {
  opened(): void;
  /** The project whose storage this was has been left. Without `snapshot` the
   *  history takes none of it, and is only closed. */
  leaving(storage: CatalogStorage, options: { snapshot: boolean }): Promise<void>;
  beforeBatch(label: string, ids: readonly string[]): Promise<void>;
  /** Edits an extension's steps are about to be stored: the history may take
   *  its snapshot first. A promise holds the write until it resolves. */
  editWrites(writes: readonly EditWriteNote[]): Promise<void> | undefined;
  /** Whether the open project keeps a history that leaves a photo data file of
   *  `bytes` out, so removing the file would lose it for the steps in there. */
  leavesOut(bytes: number): Promise<boolean>;
}

export const historyHooks: HistoryHooks = {
  opened: () => {},
  leaving: async () => {},
  beforeBatch: async () => {},
  editWrites: () => undefined,
  leavesOut: async () => false,
};

export function setHistoryHooks(hooks: HistoryHooks): void {
  Object.assign(historyHooks, hooks);
}
