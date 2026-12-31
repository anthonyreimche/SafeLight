// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How ProjectStorage.open reads a project and whether it takes the writer lock.
// The app and `slu` never write one catalogue at once: whoever saves last would
// replace the other's whole catalog.json.

import type { CatalogPhoto } from "@/catalog/types";
import { MessageError } from "@/i18n/message-error";

export type LockOwner = "safelight" | "slu";
/** Who holds a writer lock. `machine` is the system it was taken on, absent from
 *  locks written before 3.2.10. */
export interface LockInfo { app: LockOwner; pid: number; host: string; machine?: string; since: number; refreshedAt: number }
/** Where a lock's holder runs: this system, another system that answers this
 *  computer's host name (Windows and a Linux system running on it do), another
 *  computer, or unknown when the lock names no host. */
export type LockHolderPlace = "this-system" | "other-system" | "other-computer" | "unknown";

export interface StorageOpenOptions {
  /** Read catalog.json only; skip the folder walk and import. */
  recordsOnly?: boolean;
  /** Never create folders or write anything; put* and flush throw. Implies no lock. */
  readOnly?: boolean;
  /** Default when omitted: { owner: "safelight", whenHeld: "wait-then-take", waitMs: 3000 }.
   *  `verifyBeforeWrite` proves the lock is still this storage's before each
   *  catalog.json write: once another writer has taken it over, nothing more is
   *  written, the walk stops, and the open or the next flush rejects with LockLostError.
   *  With "wait-then-take", a lock the same owner holds on this system (its own
   *  earlier copy) is taken at once, and one it holds on another system or computer
   *  stops the open with ProjectHeldElsewhereError unless `takeFromElsewhere`. */
  lock?:
    | {
        owner: LockOwner;
        whenHeld: "wait-then-take" | "fail";
        waitMs: number;
        verifyBeforeWrite?: boolean;
        takeFromElsewhere?: boolean;
      }
    | false;
  /** Import only the new files named here, by path from the project root (folders
   *  with their own files, or every file under them when `recursive`; "" is the
   *  root). Other new files stay new. A named file removed from the catalogue is
   *  taken back. Moved photos are followed and gone ones dropped as in any open. */
  importOnly?: { files: string[]; folders: { relPath: string; recursive: boolean }[] };
  /** Told once, before any new file is imported, of the saved photos whose files the
   *  scan found, as the storage then holds them: with their handles. */
  onFilesFound?: (photos: CatalogPhoto[]) => void;
  /** Keep the catalogue as opened as catalog.bak.json at the first save. Default:
   *  only in the main window. */
  keepBackup?: boolean;
}

/** The writer lock an open takes, as StorageOpenOptions.lock says. */
export type StorageLock = Exclude<StorageOpenOptions["lock"], false | undefined>;

/** The app's lock when an open names none: `slu` holds it only while a command
 *  writes, so the app waits a few seconds for it, then takes it. */
export const APP_LOCK: StorageLock = { owner: "safelight", whenHeld: "wait-then-take", waitMs: 3000 };

/** A photo record the open walk put on the path its file was found at. */
export interface MovedPhoto { id: string; from: string; to: string }
/** A photo record the open walk kept, with its edit history, and marked missing,
 *  because it didn't find its file. */
export interface MissingPhoto { id: string; relPath: string }

/** Another writer took the writer lock over from a storage opened with
 *  `verifyBeforeWrite`, so it stopped writing. */
export class LockLostError extends MessageError {
  constructor() {
    super("reason.lockLost");
    this.name = "LockLostError";
  }
}

export class ProjectLockedError extends MessageError {
  readonly heldBy: LockInfo;
  constructor(heldBy: LockInfo) {
    super("reason.heldBy", { app: heldBy.app });
    this.heldBy = heldBy;
  }
}

/** The same owner holds the catalogue's writer lock on another system or computer,
 *  and has refreshed it lately: it is open there. `externalPath` is the separate
 *  catalogue it holds, or null for the folder's own. */
export class ProjectHeldElsewhereError extends ProjectLockedError {
  readonly holder: "other-system" | "other-computer";
  readonly externalPath: string | null;
  constructor(heldBy: LockInfo, holder: "other-system" | "other-computer", externalPath: string | null) {
    super(heldBy);
    this.holder = holder;
    this.externalPath = externalPath;
  }
}
