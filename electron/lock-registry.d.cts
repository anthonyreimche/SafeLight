export interface LockRegistry {
  track(id: number, file: string, token: string): void;
  untrack(id: number, file: string, token: string): void;
  releaseAllFor(id: number): void;
  releaseAllSync(): void;
}

export function createLockRegistry(): LockRegistry;
