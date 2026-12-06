// Types for git.cjs, for the renderer's end-to-end test of a project's history.

export interface GitChannel {
  channel: string;
  privileged: boolean;
  handler: (event: unknown, ...args: unknown[]) => Promise<unknown>;
}

export function gitChannels(deps: {
  BrowserWindow: unknown;
  dialog: unknown;
  net: unknown;
  safeStorage: unknown;
  userData: () => string;
  fileWriter: { write: (p: string, bytes: Uint8Array) => Promise<void> };
  listPlugins: () => Promise<{ id: string; name?: string }[]>;
  devFolderFile: () => string;
  onUninstalled?: (forget: (id: string) => Promise<void>) => void;
  onShutdown?: (stop: () => void | Promise<void>) => void;
}): GitChannel[];
