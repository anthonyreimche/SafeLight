// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a hardware check's numbers say: which steps failed, whether its times
// can be compared, and the lines the docs table holds.

/** Preferences ▸ Performance ▸ Integrated graphics, as Safelight sets it. */
export const INTEGRATED_GRAPHICS = {
  developMaxEdge: 2560,
  developDynamicDetail: false,
  gpuSourceCacheBytes: 256 * 1024 * 1024,
  developPrefetchNeighbors: false,
  liveHistogram: false,
};

/** Above this share of the processor taken by other programs, times say more
 *  about them than about the computer. */
export const BUSY_LIMIT_PERCENT = 10;

/** The processor's busy share between two readings of os.cpus(), in percent. */
export function busyPercent(before, after) {
  let idle = 0;
  let total = 0;
  after.forEach((cpu, i) => {
    for (const [kind, ms] of Object.entries(cpu.times)) {
      const spent = ms - before[i].times[kind];
      total += spent;
      if (kind === "idle") idle += spent;
    }
  });
  return total > 0 ? Math.round((1 - idle / total) * 100) : 0;
}

const longEdge = (size) => Math.max(size.width, size.height);

/** Everything that went wrong, in words; an empty list is a passed check. */
export function problemsOf({ photos, edit, zoom, health }) {
  const problems = [];
  for (const p of photos) {
    if (p.openError) problems.push(`${p.name} didn't open from its RAW data: ${p.openError}`);
    if (p.exportError) problems.push(`${p.name} didn't export: ${p.exportError}`);
    const made = p.exported;
    if (!made) continue;
    if (made.failure || made.bytes === 0) problems.push(`${p.name} didn't export: ${made.failure ?? "no file came back"}`);
    else if (made.standIn) problems.push(`${p.name} was exported from a stand-in (${made.standIn})`);
    else if (p.opened && longEdge(made) < longEdge(p.opened)) problems.push(`${p.name} was exported at ${made.width} × ${made.height}, under its full size`);
    if (made.drawnWithout?.length) problems.push(`${p.name} was exported without ${made.drawnWithout.join(", ")}`);
  }
  if (edit?.error) problems.push(`editing failed: ${edit.error}`);
  else if (edit && edit.drawn < edit.asked) problems.push(`${edit.asked - edit.drawn} of ${edit.asked} edits didn't draw`);
  if (zoom?.error) problems.push(`the 100% view failed: ${zoom.error}`);
  else if (zoom && !(zoom.drawn && zoom.shown === "100%")) problems.push(`the 100% view didn't draw (the zoom was ${zoom.shown})`);
  if (health.error) problems.push(`Safelight stopped answering: ${health.error}`);
  for (const crash of health.crashes ?? []) problems.push(`a process ended: ${crash}`);
  for (const error of health.errors ?? []) problems.push(`an error in the window: ${error}`);
  return problems;
}

/** The record as it is written: without its times when they aren't comparable,
 *  so nobody quotes one later. */
export function publishable(record) {
  if (record.timesComparable) return record;
  const { startMs: _start, edit, photos, ...rest } = record;
  const untimed = (step) => {
    if (!step) return step;
    const { ms: _ms, drawAndReadMs: _drawn, ...kept } = step;
    return kept;
  };
  return {
    ...rest,
    photos: photos.map((p) => ({ ...p, opened: untimed(p.opened), exported: untimed(p.exported) })),
    edit: untimed(edit),
  };
}

const gb = (mb) => (mb === null || mb === undefined ? "not read" : `${(mb / 1024).toFixed(1)} GB`);

/** The graphics device's name inside WebGL's renderer text, which ANGLE wraps
 *  with its maker, its number and the interface it draws through. */
function deviceName(renderer) {
  const device = /^ANGLE \([^,]*, (.*), [^,]*\)$/.exec(renderer)?.[1] ?? renderer;
  return device.replace(/^Vulkan [\d.]+ \(/, "").replace(/ \(0x[0-9A-Fa-f]+\).*$/, "");
}

/** The record's row of the table in docs/dev/hardware-check.md. Times are left
 *  out where other programs were taking the processor. */
export function tableRow(record) {
  const { machine, about, memory, photos, edit } = record;
  const graphics = about.graphics ? deviceName(about.graphics.renderer) : "no WebGL2";
  const times = record.timesComparable
    ? [
        photos.map((p) => (p.opened ? `${(p.opened.ms / 1000).toFixed(1)} s` : "—")).join(" / "),
        edit?.drawAndReadMs ? `${edit.drawAndReadMs} ms` : "—",
      ]
    : ["not comparable", "not comparable"];
  const cells = [
    record.date,
    record.commit ? `${about.safelight} at ${record.commit}` : about.safelight,
    `${machine.processor}, ${gb(machine.memoryMB)}`,
    record.backend ? `${graphics} (${record.backend})` : graphics,
    record.settings,
    record.problems.length === 0 ? "passed" : `${record.problems.length} failed`,
    gb(memory?.privateMB),
    memory?.gpuDedicatedMB === null || !memory ? "not read" : gb(memory.gpuDedicatedMB + memory.gpuSharedMB),
    ...times,
  ];
  return `| ${cells.join(" | ")} |`;
}
