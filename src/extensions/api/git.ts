// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shapes of api.git: the open project's history, a real git repository in
// its working folder (see docs/dev/api/git.md). Needs Safelight 3.2.10.

import type { DevelopParams } from "@/catalog/develop-params";
import type { ColorLabel, FlagStatus } from "@/catalog/types";

/** A branch, tag, remote branch ("refs/remotes/<remote>/<branch>") or commit
 *  id, whole or short. */
export type GitRef = string;

export interface GitPerson {
  name: string;
  email: string;
}

export interface GitStatus {
  /** False in the browser build and while no project is open. */
  available: boolean;
  /** The project has a history. */
  initialized: boolean;
  /** Why writes are refused: a read-only folder or open, or a pop-out window
   *  (only the main window writes a history). */
  readOnly: false | "read-only-folder" | "read-only-open" | "main-window-only";
  /** Null while HEAD is detached. */
  branch: string | null;
  /** Null before the first commit. */
  head: string | null;
  /** Photos whose record or edit differs from HEAD, added and removed ones
   *  included. A change made and taken back counts until the next commit,
   *  since the time it was made is part of what is kept. */
  changedPhotos: number;
  /** Other parts that differ: "blobs" (extensions' per-photo data), or a
   *  section's path ("sections/<extension id>/<id>.json"). The workspace
   *  never counts: it is the profile's, not the project's. */
  changedOther: string[];
  /** Extension data files larger than Preferences ▸ Previews ▸ Largest
   *  extension data file kept, by history path: never committed, and never
   *  touched by a checkout, switch or merge. */
  leftOut: string[];
  busy: boolean;
  /** Who commits are made as (Preferences ▸ Previews ▸ Your name), or null. */
  author: GitPerson | null;
}

/** Why Safelight made a commit by itself, as its `Safelight-Auto:` trailer
 *  says: the project closed, changes found at an open, before a batch change,
 *  or before a restore, branch switch or merge wrote over the catalogue. */
export type GitAutoReason = "closed" | "caught-up" | "before-batch" | "before-restore" | "before-switch" | "before-merge";

export interface GitCommitInfo {
  oid: string;
  /** The message, without the `Safelight-Auto:` trailer. */
  message: string;
  /** Set on a commit Safelight made by itself: why. */
  auto?: GitAutoReason;
  author: GitPerson & { timestamp: number; timezoneOffset: number };
  parents: string[];
}

export interface GitSettingChange {
  /** "rating", "flag", "colorLabel", "keywords", "rotation", "stack",
   *  "copyName", "inputProfile", "edit" (one side has no edit), "params.<key>"
   *  or "paramBag.<qualified key>". */
  setting: string;
  before: unknown;
  after: unknown;
  /** For a setting holding an object (a curve, the masks): its changes by
   *  path, as history-pack writes them ([path, value], [path], or
   *  [path, at, removed, items] for an array). */
  detail?: ([(string | number)[]] | [(string | number)[], unknown] | [(string | number)[], number, number, unknown[]])[];
}

export interface GitPhotoDiff {
  photoId: string;
  kind: "added" | "removed" | "changed";
  changes: GitSettingChange[];
}

/** A photo as a commit holds it. `edit` is ready for Image Comparison's
 *  compare.reference: the params with every setting filled in, and the
 *  extension values as stored. */
export interface GitPhotoAt {
  photoId: string;
  rating: number;
  flag: FlagStatus;
  colorLabel: ColorLabel;
  keywords: string[];
  rotation: number;
  stack: { id: string; cover: boolean } | null;
  copyOf: string | null;
  copyName: string | null;
  edit: { params: DevelopParams; paramBag: Record<string, unknown> } | null;
}

export interface GitWorkspace {
  /** The layout id showing when the commit was made. */
  active: string;
  /** That saved layout as Safelight stored it, its extension lock included
   *  but never marked accepted; null for Custom or a built-in layout. */
  layout: Record<string, unknown> | null;
}

export interface GitWriteResult {
  /** The commit made first to keep changes not yet committed, if any. */
  savedFirst: string | null;
  /** Photos written back. */
  restored: string[];
  /** In the commit but not in the catalogue: left as they are. */
  notInCatalogue: string[];
  /** In the catalogue but not in the commit: left as they are. */
  notInCommit: string[];
  /** Extension data files left as they are: too large to keep in the history,
   *  or changed since the last commit and not in the one written back. */
  leftOut: string[];
}

export interface GitConflict {
  /** Empty for a whole file (an extension data file or section). */
  photoId: string;
  /** A photo's setting, or "file:<history path>" for a whole file, whose
   *  values are left out. */
  setting: string;
  base: unknown;
  ours: unknown;
  theirs: unknown;
  /** The side whose part changed last; ours on a tie or with no times. */
  picked: "ours" | "theirs";
  oursChangedAt: number | null;
  theirsChangedAt: number | null;
}

export interface GitMergeResult extends GitWriteResult {
  kind: "up-to-date" | "fast-forward" | "merged";
  commit: string | null;
  conflicts: GitConflict[];
}

export interface GitConflictPick {
  photoId: string;
  setting: string;
  take: "ours" | "theirs" | "base";
}

export interface GitProgress {
  phase: string;
  loaded: number;
  total: number | null;
}

export interface GitRemoteOptions {
  signal?: AbortSignal;
  onProgress?(progress: GitProgress): void;
}

/** A write-back of the history's state into the catalogue:
 *  - "switch": a branch switch; `ref` is the branch.
 *  - "checkout": api.git.checkout; `ref` is the commit's id, and `photoIds`
 *    are given when the checkout names photos.
 *  - "fast-forward", "merge": api.git.merge or pull; `ref` as given.
 *  - "restore": api.git.resolve; `photoIds` are the photos it writes. */
export interface GitWriteBackEvent {
  kind: "switch" | "checkout" | "merge" | "fast-forward" | "restore";
  ref?: string;
  photoIds?: string[];
}

export interface GitPack {
  bytes: Uint8Array;
  /** The commit the pack ends at. */
  head: string;
  ref: string;
}

/** Why an api.git call failed:
 *  - "unavailable": the browser build, or the `slu` engine.
 *  - "no-project", "not-initialized": no project open, or it has no history.
 *  - "not-open": the history isn't open in this window.
 *  - "read-only-folder", "read-only-open", "main-window-only": it can be read
 *    here but not written.
 *  - "author-needed": Preferences has no name for commits yet.
 *  - "not-found", "name-taken", "bad-name", "bad-path": a ref, a name or a path.
 *  - "moved": the history moved on while the call ran; try again.
 *  - "too-new", "too-large", "damaged": what was read can't be used.
 *  - "auth-required", "remote-refused", "remote-rejected", "remote-unsupported",
 *    "network", "cancelled": a remote.
 *  - "not-yet": not in this build. */
export type GitErrorCode =
  | "unavailable"
  | "no-project"
  | "not-initialized"
  | "not-open"
  | "read-only-folder"
  | "read-only-open"
  | "main-window-only"
  | "author-needed"
  | "not-found"
  | "name-taken"
  | "bad-name"
  | "bad-path"
  | "moved"
  | "too-new"
  | "too-large"
  | "damaged"
  | "auth-required"
  | "remote-refused"
  | "remote-rejected"
  | "remote-unsupported"
  | "network"
  | "cancelled"
  | "not-yet";

/** Why a name can't start a branch: the code branches.create would reject
 *  with, and core's reason in words ("A name can't hold spaces...", "There is a
 *  branch called Warm already."). */
export interface GitNameProblem {
  code: "bad-name" | "name-taken";
  message: string;
}

/** What every api.git call rejects with: an Error whose `code` says why, and
 *  `detail` names what it failed on (a remote's address, a ref). */
export type GitErrorLike = Error & { code: GitErrorCode; detail: string | null };

export interface GitAPI {
  /** The whole status, `branch` included. It compares the catalogue with
   *  HEAD, which takes a while the first time on a big catalogue: for HEAD
   *  alone, use head(). */
  status(): Promise<GitStatus>;
  /** Whether the project has a history, and the branch and commit HEAD is
   *  on, without comparing the catalogue: one quick call, fit for start-up
   *  (Studio Collab checks the branch before starting its sync). `branch` is
   *  null while HEAD is detached. Needs Safelight 3.2.10. */
  head(): Promise<{ initialized: boolean; branch: string | null; head: string | null }>;
  /** React hook: the status, worked out again a second or so after the
   *  catalogue or the history changes, while a component uses it. */
  useStatus(): GitStatus;
  /** Start the project's history with a commit of everything. Rejects with
   *  `author-needed` until Preferences has a name. */
  init(): Promise<GitCommitInfo>;
  /** Commit the catalogue as it is now; null when nothing changed. */
  commit(message?: string): Promise<GitCommitInfo | null>;
  log(options?: { ref?: GitRef; photoId?: string; limit?: number }): Promise<GitCommitInfo[]>;
  /** Per photo and setting, from `from` to `to` (left out: the catalogue now). */
  diff(options: { from: GitRef; to?: GitRef; photoIds?: string[] }): Promise<GitPhotoDiff[]>;
  /** Ids of the photos that differ between `ref` and the catalogue now. */
  changedSince(ref: GitRef): Promise<string[]>;
  readPhoto(ref: GitRef, photoId: string): Promise<GitPhotoAt | null>;
  readWorkspace(ref: GitRef): Promise<GitWorkspace | null>;
  /** Write `ref`'s state back as ordinary edits, for every photo or
   *  `photoIds`, committing changes not yet committed first. HEAD stays. A
   *  whole checkout also asks the workspace lock for the extension versions
   *  that commit's workspace recorded. */
  checkout(options: { ref: GitRef; photoIds?: string[] }): Promise<GitWriteResult>;
  branches: {
    list(): Promise<{ name: string; head: string; current: boolean }[]>;
    create(name: string, from?: GitRef): Promise<void>;
    /** Why create would refuse `name`, or null when it would take it: git's
     *  and the file system's rules, and a branch already named so, case
     *  aside. Asks before anything is made, so an extension can refuse a name
     *  before it commits or switches. Needs Safelight 3.2.10. */
    nameProblem(name: string): Promise<GitNameProblem | null>;
    /** Commit first if needed, move HEAD, write the branch's state back. */
    switch(name: string): Promise<GitWriteResult>;
    rename(from: string, to: string): Promise<void>;
    remove(name: string): Promise<void>;
  };
  /** Merge `ref` into the current branch, setting by setting. */
  merge(ref: GitRef, options?: { message?: string }): Promise<GitMergeResult>;
  /** Take other sides of the last merge's conflicts, and commit them. */
  resolve(picks: GitConflictPick[], options?: { message?: string }): Promise<GitWriteResult>;
  tags: {
    list(): Promise<{ name: string; target: string; message: string | null }[]>;
    create(name: string, options?: { ref?: GitRef; message?: string }): Promise<void>;
    remove(name: string): Promise<void>;
  };
  /** https remotes. Safelight asks the person, naming your extension and the
   *  host, before your extension first uses each remote of each project, and
   *  asks for a user name and password or token itself when the host wants
   *  one: your extension never sees them. */
  remotes: {
    list(): Promise<{ name: string; url: string; usable: boolean }[]>;
    add(name: string, url: string): Promise<void>;
    remove(name: string): Promise<void>;
    fetch(name: string, options?: GitRemoteOptions): Promise<void>;
    push(name: string, options?: GitRemoteOptions & { branch?: string }): Promise<void>;
    /** Fetch, then merge the current branch's counterpart there. */
    pull(name: string, options?: GitRemoteOptions): Promise<GitMergeResult>;
  };
  /** Carry commits without a remote, as Studio Collab does. */
  objects: {
    /** `ref`'s commits and all they need, without what `have` reaches. */
    pack(options: { ref: GitRef; have?: string[] }): Promise<GitPack>;
    /** Take a pack in, check it holds only a Safelight history, and point
     *  refs/remotes/<as> ("<who>/<branch>") at its head. */
    unpack(pack: GitPack, options: { as: string }): Promise<{ ref: string; head: string }>;
  };
  /** Called after any change to the history from any window. */
  onChange(cb: () => void): () => void;
  /** Called before a branch switch, checkout, merge, fast-forward or restore
   *  writes the history's state into the catalogue, in this window, before
   *  anything is written. Each listener is awaited, up to 5 seconds; one that
   *  throws or takes longer never stops the write-back. Pause anything that
   *  would send the catalogue's changes elsewhere here (Studio Collab's sync).
   *  Returns the call that removes it. Needs Safelight 3.2.10. */
  onWillWriteBack(cb: (e: GitWriteBackEvent) => void | Promise<void>): () => void;
  /** Called once that write-back has ended, `ok` false when it failed partway
   *  (the catalogue may then hold part of it). After a switch or fast-forward
   *  HEAD has moved by now. Needs Safelight 3.2.10. */
  onDidWriteBack(cb: (e: GitWriteBackEvent & { ok: boolean }) => void | Promise<void>): () => void;
}
