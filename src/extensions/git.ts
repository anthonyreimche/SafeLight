// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.git for one extension: the project history (src/git/history.ts), handed
// only to an extension whose manifest declares `permissions.git`. The remotes
// are asked for in the extension's own name: the main process asks the person
// before it first uses each one, and asks for credentials itself.

import { useEffect } from "react";
import type { GitAPI, GitPhotoAt } from "./api/git";
import type { DevelopParams } from "@/catalog/develop-params";
import { normalizeParams } from "@/catalog/types";
import { history, refreshHistoryStatus, useHistoryStatus, watchHistoryStatus } from "@/git/history";
import { gitBridge } from "@/git/git-bridge";
import type { MirrorPhoto } from "@/git/mirror-format";

function photoAt(photo: MirrorPhoto | null): GitPhotoAt | null {
  if (!photo) return null;
  return {
    photoId: photo.id,
    rating: photo.rating,
    flag: photo.flag,
    colorLabel: photo.colorLabel,
    keywords: [...photo.keywords],
    rotation: photo.rotation,
    stack: photo.stack ? { id: photo.stack.id, cover: !!photo.stack.cover } : null,
    copyOf: photo.copyOf ?? null,
    copyName: photo.copyName ?? null,
    // Normalized: a commit holds the params as stored, maybe from an older build
    // or another machine, and a reader (compare.reference) wants every setting.
    edit: photo.edit ? { params: normalizeParams(photo.edit.params as Partial<DevelopParams>), paramBag: photo.edit.paramBag } : null,
  };
}

/** After a call that changed the history: the status follows. */
function changed<T>(run: Promise<T>): Promise<T> {
  return run.finally(refreshHistoryStatus);
}

export function gitAPI(extensionId: string): GitAPI {
  return {
    status: () => history.status(),
    head: () => history.head(),
    useStatus: () => {
      useEffect(() => watchHistoryStatus(), []);
      return useHistoryStatus();
    },
    init: () => changed(history.init()),
    commit: (message) => changed(history.commit(message)),
    log: (options) => history.log(options),
    diff: (options) => history.diff(options),
    changedSince: (ref) => history.changedSince(ref),
    readPhoto: async (ref, photoId) => photoAt(await history.readPhoto(ref, photoId)),
    readWorkspace: (ref) => history.readWorkspace(ref),
    checkout: (options) => changed(history.checkout(options)),
    branches: {
      list: () => history.branches(),
      create: (name, from) => changed(history.createBranch(name, from)),
      nameProblem: (name) => history.branchNameProblem(String(name)),
      switch: (name) => changed(history.switchBranch(name)),
      rename: (from, to) => changed(history.renameBranch(from, to)),
      remove: (name) => changed(history.removeBranch(name)),
    },
    merge: (ref, options) => changed(history.merge(ref, options)),
    resolve: (picks, options) => changed(history.resolve(picks, options)),
    tags: {
      list: () => history.tags(),
      create: (name, options) => changed(history.createTag(name, options)),
      remove: (name) => changed(history.removeTag(name)),
    },
    remotes: {
      list: () => history.remotes(),
      add: (name, url) => changed(history.addRemote(extensionId, String(name), String(url))),
      remove: (name) => changed(history.removeRemote(name)),
      fetch: (name, options) => changed(history.fetch(extensionId, String(name), options)),
      push: (name, options) => history.push(extensionId, String(name), options),
      pull: (name, options) => changed(history.pull(extensionId, String(name), options)),
    },
    objects: {
      pack: (options) => history.pack(options),
      unpack: (pack, options) => changed(history.unpack(pack, options)),
    },
    onChange: (cb) => gitBridge()?.onChanged(() => cb()) ?? (() => {}),
    onWillWriteBack: (cb) => history.onWillWriteBack(cb),
    onDidWriteBack: (cb) => history.onDidWriteBack(cb),
  };
}
