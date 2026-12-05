import { describe, expect, it } from "vitest";
import { applyWorkspaceLock, connectGitHistory, releaseWorkspaceLock, workspaceLockProvider } from "./lock-api";
import { workspaceLock } from "@/git/lock-api";

describe("lock-api", () => {
  it("hands git history the same two entry points", () => {
    expect(workspaceLockProvider).toEqual({ applyWorkspaceLock, releaseWorkspaceLock });
  });

  it("is what a checkout of a whole commit calls once connected", () => {
    connectGitHistory();
    expect(workspaceLock().applyWorkspaceLock).toBe(applyWorkspaceLock);
    expect(workspaceLock().releaseWorkspaceLock).toBe(releaseWorkspaceLock);
  });
});
