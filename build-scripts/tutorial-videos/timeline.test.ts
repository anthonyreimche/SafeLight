import { describe, expect, it } from "vitest";
import { buildTimeline, pointerAt, readingTime } from "./timeline.mjs";

const frame = (t: number, file = `${t}.jpg`) => ({ t, file });

describe("buildTimeline", () => {
  it("shows the newest frame at each step and merges the ones that look the same", () => {
    const shown = buildTimeline({ start: 0, end: 1, frames: [frame(0), frame(0.5)], cuts: [], captions: [], pointer: [] }, 10);
    expect(shown.map((s) => [s.file, s.ticks])).toEqual([
      ["0.jpg", 5],
      ["0.5.jpg", 5],
    ]);
  });

  it("leaves out what happened off camera", () => {
    const shown = buildTimeline(
      { start: 0, end: 10, frames: [frame(0), frame(3), frame(8)], cuts: [{ from: 1, to: 9 }], captions: [], pointer: [] },
      10,
    );
    expect(shown.map((s) => [s.file, s.ticks])).toEqual([
      ["0.jpg", 10],
      ["8.jpg", 10],
    ]);
  });

  it("carries the caption in force", () => {
    const shown = buildTimeline(
      { start: 0, end: 2, frames: [frame(0)], cuts: [], captions: [{ t: 0, text: "One" }, { t: 1, text: "Two" }], pointer: [] },
      10,
    );
    expect(shown.map((s) => [s.caption, s.ticks])).toEqual([
      ["One", 10],
      ["Two", 10],
    ]);
  });

  it("never holds one picture for longer than a second, so a player can seek", () => {
    const shown = buildTimeline({ start: 0, end: 3, frames: [frame(0)], cuts: [], captions: [], pointer: [] }, 10);
    expect(shown.map((s) => s.ticks)).toEqual([10, 10, 10]);
  });

  it("starts with the first picture even when it arrived after the start", () => {
    const shown = buildTimeline({ start: 0, end: 1, frames: [frame(0.4)], cuts: [], captions: [], pointer: [] }, 10);
    expect(shown.map((s) => s.file)).toEqual(["0.4.jpg"]);
  });

  it("refuses a recording without pictures", () => {
    expect(() => buildTimeline({ start: 0, end: 1, frames: [], cuts: [], captions: [], pointer: [] }, 10)).toThrow(/no pictures/);
  });
});

describe("pointerAt", () => {
  const track = [
    { t: 1, x: 0, y: 0, down: false },
    { t: 2, x: 100, y: 50, down: true },
  ];

  it("moves between two recorded points", () => {
    expect(pointerAt(track, 1.5)).toEqual({ x: 50, y: 25, down: false });
  });

  it("stays on the last point", () => {
    expect(pointerAt(track, 9)).toEqual({ x: 100, y: 50, down: true });
  });

  it("isn't there before the first point", () => {
    expect(pointerAt(track, 0.5)).toBeNull();
  });
});

describe("readingTime", () => {
  it("gives a longer caption more time, and a short one at least two and a half seconds", () => {
    expect(readingTime("Export")).toBe(2500);
    expect(readingTime("Pick the folder that holds your photos and Safelight reads it from there")).toBeGreaterThan(4000);
  });
});
