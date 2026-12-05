// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension's notices: bars in the bottom stack that it can update in
// place (a run's progress), that go by themselves once they only report, and
// that stay while they warn or a run is under way.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_DISMISS_MS, dropNotifications, notify, notifyCore, runNoticeAction, useNotifications } from "./notification-store";
import { setExtensionName } from "@/extensions/param-registry";

const notices = () => useNotifications.getState().notices;

beforeEach(() => {
  vi.useFakeTimers();
  useNotifications.setState({ notices: [] });
  setExtensionName("acme.stack", "Stacking Tools");
});

afterEach(() => vi.useRealTimers());

describe("notify", () => {
  it("shows a message under the extension's name", () => {
    notify("acme.stack", "Merged 3 photos.");
    expect(notices()).toEqual([
      expect.objectContaining({ owner: "acme.stack", source: "Stacking Tools", message: "Merged 3 photos.", tone: "info", progress: null }),
    ]);
  });

  it("lets an info or success notice go by itself", () => {
    notify("acme.stack", { message: "Saved.", tone: "success" });
    vi.advanceTimersByTime(AUTO_DISMISS_MS - 1);
    expect(notices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(notices()).toHaveLength(0);
  });

  it("keeps a warning or an error until it is dismissed", () => {
    notify("acme.stack", { message: "Saved without alignment.", tone: "warning" });
    notify("acme.stack", { message: "Merge failed.", tone: "error" });
    vi.advanceTimersByTime(AUTO_DISMISS_MS * 10);
    expect(notices().map((n) => n.tone)).toEqual(["warning", "error"]);
  });

  it("keeps a notice with progress, and lets it go once the run is done", () => {
    const run = notify("acme.stack", { message: "Aligning…", progress: 0.2 });
    vi.advanceTimersByTime(AUTO_DISMISS_MS * 2);
    run.update({ message: "Blending…", progress: 0.6 });
    expect(notices()[0]).toMatchObject({ message: "Blending…", progress: 0.6 });
    run.update({ message: "Merged.", tone: "success", progress: null });
    vi.advanceTimersByTime(AUTO_DISMISS_MS);
    expect(notices()).toHaveLength(0);
  });

  it("holds the value of progress to 0..1", () => {
    notify("acme.stack", { message: "Working", progress: 1.4 });
    expect(notices()[0].progress).toBe(1);
  });

  it("starts the wait again when a passing notice is updated", () => {
    const n = notify("acme.stack", "Exporting 1 of 3");
    vi.advanceTimersByTime(AUTO_DISMISS_MS - 10);
    n.update({ message: "Exporting 2 of 3" });
    vi.advanceTimersByTime(AUTO_DISMISS_MS - 10);
    expect(notices()).toHaveLength(1);
  });

  it("closes, and ignores updates once closed", () => {
    const n = notify("acme.stack", { message: "Working", tone: "warning" });
    n.close();
    n.update({ message: "Again" });
    expect(notices()).toEqual([]);
  });

  it("drops an extension's notices when it stops, and only its own", () => {
    notify("acme.stack", { message: "Mine", tone: "error" });
    notify("acme.other", { message: "Theirs", tone: "error" });
    dropNotifications("acme.stack");
    expect(notices().map((n) => n.message)).toEqual(["Theirs"]);
  });
});

describe("a notice's action", () => {
  it("is kept with its label", () => {
    notify("acme.stack", { message: "No importer for .cube.", action: { label: "Browse importers", run: () => {} } });
    expect(notices()[0].action?.label).toBe("Browse importers");
  });

  it("keeps an info or success notice up until it is used or dismissed", () => {
    notify("acme.stack", { message: "Merged 3 photos.", tone: "success", action: { label: "Show", run: () => {} } });
    vi.advanceTimersByTime(AUTO_DISMISS_MS * 10);
    expect(notices()).toHaveLength(1);
  });

  it("runs once and takes the notice down", () => {
    const run = vi.fn();
    notify("acme.stack", { message: "No importer.", tone: "warning", action: { label: "Browse", run } });
    runNoticeAction(notices()[0].id);
    runNoticeAction(notices()[0]?.id ?? -1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(notices()).toEqual([]);
  });

  it("is added, replaced and removed by update", () => {
    const first = vi.fn();
    const second = vi.fn();
    const n = notify("acme.stack", "Merging…");
    n.update({ action: { label: "Undo", run: first } });
    n.update({ action: { label: "Open", run: second } });
    expect(notices()[0].action?.label).toBe("Open");
    n.update({ action: null });
    expect(notices()[0].action).toBeNull();
    vi.advanceTimersByTime(AUTO_DISMISS_MS);
    expect(notices()).toHaveLength(0);
  });

  it("leaves the action as it was when an update doesn't name it", () => {
    const n = notify("acme.stack", { message: "Merged.", action: { label: "Open", run: () => {} } });
    n.update({ message: "Merged 3 photos." });
    expect(notices()[0].action?.label).toBe("Open");
  });

  it("is ignored without a label", () => {
    notify("acme.stack", { message: "Merged.", action: { label: "  ", run: () => {} } });
    expect(notices()[0].action).toBeNull();
    vi.advanceTimersByTime(AUTO_DISMISS_MS);
    expect(notices()).toHaveLength(0);
  });

  it("is ignored with a label that isn't text, as a plain-JS extension might pass", () => {
    const action = { label: 3, run: () => {} } as unknown as { label: string; run(): void };
    expect(() => notify("acme.stack", { message: "Merged.", action })).not.toThrow();
    expect(notices()[0].action).toBeNull();
  });

  it("reports an action that throws or rejects, under the extension's id", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    notify("acme.stack", { message: "A", tone: "error", action: { label: "Retry", run: () => { throw new Error("boom"); } } });
    notify("acme.stack", { message: "B", tone: "error", action: { label: "Retry", run: () => Promise.reject(new Error("late")) } });
    runNoticeAction(notices()[0].id);
    runNoticeAction(notices()[0].id);
    await vi.runAllTimersAsync();
    expect(notices()).toEqual([]);
    expect(error).toHaveBeenCalledTimes(2);
    expect(String(error.mock.calls[0][0])).toContain("acme.stack");
    expect(String(error.mock.calls[1][0])).toContain("acme.stack");
    error.mockRestore();
  });
});

describe("notifyCore", () => {
  it("shows Safelight's own notice under no extension's name", () => {
    notifyCore("undo", "Undid rating");
    expect(notices()).toEqual([expect.objectContaining({ source: "", message: "Undid rating", tone: "info" })]);
  });

  it("replaces its notice under the same key in place, and starts its time again", () => {
    notifyCore("undo", "Undid rating");
    vi.advanceTimersByTime(AUTO_DISMISS_MS - 10);
    notifyCore("undo", "Undid flag");
    expect(notices().map((n) => n.message)).toEqual(["Undid flag"]);
    vi.advanceTimersByTime(AUTO_DISMISS_MS - 10);
    expect(notices()).toHaveLength(1);
    vi.advanceTimersByTime(10);
    expect(notices()).toHaveLength(0);
  });

  it("is never taken down with an extension's notices", () => {
    notifyCore("undo", "Undid rating");
    dropNotifications("undo");
    expect(notices()).toHaveLength(1);
  });
});

describe("notices about the open project", () => {
  it("are taken down when the project is left, others staying", async () => {
    const { notify: show, dropProjectNotices, useNotifications: notices } = await import("./notification-store");
    show("git-history", { message: "Merged into “main”.", tone: "warning", project: true });
    show("git-history", { message: "Not about the project.", tone: "warning" });
    dropProjectNotices();
    expect(notices.getState().notices.map((n) => n.message)).toEqual(["Not about the project."]);
  });
});
