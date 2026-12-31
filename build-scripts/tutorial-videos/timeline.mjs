const MIN_READING_MS = 2500;
const MS_PER_WORD = 330;

/** How long a caption stays up before the next one may replace it. */
export function readingTime(text) {
  return Math.max(MIN_READING_MS, 900 + text.trim().split(/\s+/).length * MS_PER_WORD);
}

/** The newest entry at or before `t`, or undefined. */
function latest(list, t) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return list[lo - 1];
}

/** Where the pointer is at `t`, between the two recorded points around it. */
export function pointerAt(track, t) {
  const from = latest(track, t);
  if (!from) return null;
  const to = track[track.indexOf(from) + 1];
  if (!to) return { x: from.x, y: from.y, down: from.down };
  const k = (t - from.t) / (to.t - from.t);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, down: from.down };
}

/**
 * The pictures of the finished video: what each one shows and how many ticks of
 * the frame rate it stays up. Times are in seconds; `cuts` are left out.
 */
export function buildTimeline({ start, end, frames, cuts, captions, pointer }, fps) {
  if (frames.length === 0) throw new Error("The recording has no pictures.");
  const shown = [];
  const steps = Math.round((end - start) * fps);
  for (let i = 0; i < steps; i++) {
    const t = start + i / fps;
    if (cuts.some((c) => t >= c.from && t < c.to)) continue;
    const next = {
      file: (latest(frames, t) ?? frames[0]).file,
      caption: latest(captions, t)?.text ?? "",
      pointer: pointerAt(pointer, t),
      ticks: 1,
    };
    const last = shown.at(-1);
    const same =
      last && last.ticks < fps && last.file === next.file && last.caption === next.caption && JSON.stringify(last.pointer) === JSON.stringify(next.pointer);
    if (same) last.ticks++;
    else shown.push(next);
  }
  return shown;
}
