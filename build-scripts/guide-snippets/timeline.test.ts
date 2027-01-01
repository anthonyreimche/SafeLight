import { describe, expect, it } from "vitest";
import { pointerAt, stepTimeline } from "./timeline.mjs";

const frame = (t: number) => ({ t, file: `${t}.jpg` });
const pace = { tick: 0.1, idle: 0.5, last: 1 };
const film = (over: object) => ({ end: 10, frames: [frame(0)], cuts: [], pointer: [], steps: [{ id: "one", t: 0 }], ...over });

describe("stepTimeline", () => {
  it("covers a step until the next one begins, whatever is filmed around it", () => {
    const shown = stepTimeline(
      film({ frames: [frame(0), frame(1), frame(1.2), frame(2)], steps: [{ id: "a", t: 0 }, { id: "b", t: 1 }, { id: "c", t: 2 }] }),
      "b",
      pace,
    );
    expect(shown.map((s) => s.file)).toEqual(["1.jpg", "1.2.jpg"]);
  });

  it("runs the last step to the end of the film", () => {
    const shown = stepTimeline(film({ end: 1, frames: [frame(0), frame(0.5)] }), "one", pace);
    expect(shown.map((s) => s.file)).toEqual(["0.jpg", "0.5.jpg"]);
  });

  it("shortens a pause, and holds the result before it starts over", () => {
    const shown = stepTimeline(film({ frames: [frame(0), frame(4)] }), "one", pace);
    expect(shown.map((s) => [s.file, s.ticks])).toEqual([
      ["0.jpg", 5],
      ["4.jpg", 10],
    ]);
  });

  it("plays a long step faster, so it stays short", () => {
    const frames = Array.from({ length: 100 }, (_, i) => frame(i / 10));
    const shown = stepTimeline(film({ frames }), "one", { ...pace, longest: 5 });
    const ticks = shown.reduce((n, s) => n + s.ticks, 0);
    expect(ticks).toBeGreaterThan(45);
    expect(ticks).toBeLessThanOrEqual(50);
    expect(shown.at(-1)?.file).toBe("9.9.jpg");
  });

  it("leaves out what happened off camera", () => {
    const shown = stepTimeline(film({ frames: [frame(0), frame(3), frame(8)], cuts: [{ from: 1, to: 9 }] }), "one", pace);
    expect(shown.map((s) => s.file)).toEqual(["0.jpg", "8.jpg"]);
  });

  it("starts with the first picture even when it arrived after the start", () => {
    expect(stepTimeline(film({ end: 1, frames: [frame(0.4)] }), "one", pace).map((s) => s.file)).toEqual(["0.4.jpg"]);
  });

  it("refuses a step that wasn't filmed", () => {
    expect(() => stepTimeline(film({}), "two", pace)).toThrow(/two/);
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
