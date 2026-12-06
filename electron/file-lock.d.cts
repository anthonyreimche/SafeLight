export type LockOwner = "safelight" | "slu";

export interface LockInfo {
  app: LockOwner;
  pid: number;
  host: string;
  /** The system it was taken on (file-lock.cjs thisMachine); absent from locks
   *  written before it was recorded. */
  machine?: string;
  since: number;
  refreshedAt: number;
}

/** Where a lock's holder runs, as holderPlace tells it. */
export type LockHolderPlace = "this-system" | "other-system" | "other-computer" | "unknown";

export type LockResult =
  | { ok: true; token: string; tookOverStale?: LockInfo }
  | { ok: false; heldBy: LockInfo; holder: LockHolderPlace };

export const STALE_MS: number;
export const REFRESH_MS: number;

export function acquireLock(
  file: string,
  owner: LockOwner,
  options?: { staleMs?: number; now?: () => number },
): Promise<LockResult>;
export function refreshLock(file: string, token: string): Promise<boolean>;
export function releaseLock(file: string, token: string): Promise<boolean>;
export function releaseLockSync(file: string, token: string): boolean;
export function readLock(file: string): Promise<LockInfo | null>;
export function holderPlace(heldBy: LockInfo): LockHolderPlace;
export function holderGone(heldBy: LockInfo): boolean;
export function withLock<T>(
  file: string,
  owner: LockOwner,
  fn: () => Promise<T>,
  options?: { waitMs?: number; pollMs?: number; staleMs?: number; refreshMs?: number },
): Promise<T>;
