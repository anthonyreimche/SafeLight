// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Core hands an extension a photo to work on while it renders it: a stage's
// computeUniforms, an export processor. A render that call begins of the same
// photo must not call the extension again, or it would never end, while any
// other render of the photo at that moment (an export beside a grid preview, a
// second export) must. The two differ only in who began them, so the work is
// kept by extension and photo, and an extension's api says whose it is.

/** A render's options as core takes them. `startedBy` is the extension whose
 *  api began it; one core began itself has none. */
export interface StartedBy {
  startedBy?: string;
}

/** The photos each extension is at work on, in any number of calls at once. */
export class PhotoWork {
  private readonly calls = new Map<string, number>();

  private key(extensionId: string, photoId: string): string {
    return `${extensionId}\n${photoId}`;
  }

  /** Notes a call into `extensionId` for `photoId`; the function returned ends it. */
  begin(extensionId: string, photoId: string): () => void {
    const key = this.key(extensionId, photoId);
    this.calls.set(key, (this.calls.get(key) ?? 0) + 1);
    return () => {
      const left = (this.calls.get(key) ?? 1) - 1;
      if (left > 0) this.calls.set(key, left);
      else this.calls.delete(key);
    };
  }

  /** Whether a render of `photoId` begun by `startedBy` is part of its own work on the photo. */
  includes(startedBy: string | undefined, photoId: string): boolean {
    return startedBy !== undefined && this.calls.has(this.key(startedBy, photoId));
  }
}
