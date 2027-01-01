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

/** What is on screen at each tick of `step` seconds, pauses cut down to `idle` ticks. */
function sample(film, from, to, step, idle) {
  const shown = [];
  for (let i = 0; from + i * step < to - 1e-6; i++) {
    const t = from + i * step + 1e-6;
    if (film.cuts.some((c) => t >= c.from && t < c.to)) continue;
    const next = { file: (latest(film.frames, t) ?? film.frames[0]).file, pointer: pointerAt(film.pointer, t), ticks: 1 };
    const before = shown.at(-1);
    if (before && before.file === next.file && JSON.stringify(before.pointer) === JSON.stringify(next.pointer)) before.ticks = Math.min(before.ticks + 1, idle);
    else shown.push(next);
  }
  return shown;
}

/**
 * The pictures of one step of a film: what each one shows and how many ticks it
 * stays up. Times are in seconds. A pause is cut down to `idle`, and the last
 * picture stays for `last`, so the reader sees the result before it starts over.
 * A step that would still run past `longest` plays faster instead.
 */
export function stepTimeline(film, id, { tick, idle, last, longest = Infinity }) {
  const at = film.steps.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`The film has no step called ${id}.`);
  const from = film.steps[at].t;
  const to = film.steps[at + 1]?.t ?? film.end;
  const pause = Math.round(idle / tick);
  const length = (shown) => shown.slice(0, -1).reduce((n, s) => n + s.ticks, 0) * tick;
  let shown = sample(film, from, to, tick, pause);
  const faster = length(shown) / (longest - last);
  if (faster > 1) shown = sample(film, from, to, tick * faster, pause);
  shown.at(-1).ticks = Math.round(last / tick);
  return shown;
}
