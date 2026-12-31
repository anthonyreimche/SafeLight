// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a failed file write means, worded for the user. The desktop bridge hands
// a Node error on with its own prefix and keeps the errno only in the message;
// the browser's file API names its failures instead.

import { shownMessage, t } from "@/i18n";
import { saidBy } from "@/i18n/message-error";
import { failureReason } from "./catalog-errors";

const LOCKED = new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
  "NotAllowedError",
  "NotReadableError",
  "NoModificationAllowedError",
]);

const DISCONNECTED = new Set([
  "ENODEV",
  "ENXIO",
  "EIO",
  "ENOTCONN",
  "ESTALE",
  "ETIMEDOUT",
  "ECONNRESET",
  "EHOSTDOWN",
  "EHOSTUNREACH",
  "ENETDOWN",
  "ENETUNREACH",
]);

/** What the failed operation was, where the errno alone reads two ways: a read
 *  refused isn't a file "not writable", and one missing file isn't a folder gone. */
export interface FsErrorContext {
  op?: "read" | "write";
  target?: "file" | "folder";
}

/** A reason without its full stop, to go inside another sentence. */
export const unended = (reason: string): string => reason.replace(/[.。]$/, "");

/** Why a file operation failed, worded for the user, in their language. A write to a folder unless
 *  `context` says otherwise. */
export function fsErrorText(error: unknown, context: FsErrorContext = {}): string {
  if (saidBy(error)) return shownMessage(error);
  const reason = failureReason(error);
  if (LOCKED.has(reason)) return t(context.op === "read" ? "reason.locked.read" : "reason.locked.write");
  if (reason === "ENOSPC" || reason === "QuotaExceededError") return t("reason.diskFull");
  if (reason === "EROFS") return t("reason.readOnly");
  if (reason === "ENOENT" || reason === "NotFoundError")
    return t(context.target === "file" ? "reason.fileGone" : "reason.folderGone");
  if (DISCONNECTED.has(reason)) return t("reason.disconnected");
  if (reason === "EMFILE" || reason === "ENFILE") return t("reason.tooManyOpen");
  if (reason === "ENAMETOOLONG") return t("reason.nameTooLong");
  if (reason === "EEXIST" || reason === "ENOTEMPTY") return t("reason.nameTaken");
  if (reason === "ENOTDIR" || reason === "EISDIR" || reason === "TypeMismatchError") return t("reason.notThatKind");
  const message = error instanceof Error ? error.message : String(error);
  const plain = message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "");
  const code = /^(E[A-Z\d]{2,}|UNKNOWN):/.exec(plain)?.[1];
  return code ? t("reason.system", { code }) : plain;
}

/** True for a failure that the next write to the same place will meet too: a full
 *  disk, a read-only folder, a drive that went away. A busy file is one file's
 *  trouble, not this kind. */
export function failsEveryWrite(error: unknown): boolean {
  if (error === undefined) return false;
  const reason = failureReason(error);
  return (
    reason === "ENOSPC" ||
    reason === "EROFS" ||
    reason === "QuotaExceededError" ||
    reason === "ENODEV" ||
    reason === "EIO" ||
    reason === "ENOTCONN" ||
    reason === "ESTALE"
  );
}

/** True for a refusal that may be the whole folder's (unwritable, a grant the user
 *  withdrew, a drive pulled out) or just one file's, which an antivirus scan or a
 *  viewer holds open on Windows, or a file that vanished. Only a second in a row
 *  says which. */
export function mayFailEveryWrite(error: unknown): boolean {
  if (error === undefined) return false;
  const reason = failureReason(error);
  return (
    reason === "EACCES" || reason === "EPERM" || reason === "NotAllowedError" || reason === "ENOENT"
  );
}
