// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the processes of one Safelight hold, sampled while the check runs. The
// reader of an operating system's numbers is separate from their sums, which
// the unit suite pins.

import { spawn } from "node:child_process";
import fs from "node:fs";

const EVERY_MS = 2_000;
const MB = 1024 * 1024;

// One PowerShell stays up for the whole run: starting one per sample would
// itself load a slow computer. The class names, unlike Get-Counter's paths,
// are the same in every language of Windows.
const WINDOWS_LOOP = (root) => `
$ErrorActionPreference = 'SilentlyContinue'
while (Get-Process -Id ${root}) {
  $ids = @(${root}) + @(Get-CimInstance Win32_Process -Filter "ParentProcessId=${root}" | ForEach-Object ProcessId)
  $private = 0; $working = 0
  foreach ($p in Get-Process -Id $ids) { $private += $p.PrivateMemorySize64; $working += $p.WorkingSet64 }
  $dedicated = 0; $shared = 0
  foreach ($g in Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUProcessMemory) {
    if ($g.Name -match '^pid_(\\d+)_' -and $ids -contains [int]$Matches[1]) { $dedicated += $g.DedicatedUsage; $shared += $g.SharedUsage }
  }
  [Console]::WriteLine("$private $working $dedicated $shared")
  Start-Sleep -Milliseconds ${EVERY_MS}
}`;

/** One line of the Windows loop as MB, or null for a line that isn't a sample. */
export function parseWindowsSample(line) {
  const values = line.trim().split(/\s+/).map(Number);
  if (values.length !== 4 || values.some((v) => !Number.isFinite(v)) || values[0] === 0) return null;
  const [privateMB, workingMB, gpuDedicatedMB, gpuSharedMB] = values.map((v) => Math.round(v / MB));
  return { privateMB, workingMB, gpuDedicatedMB, gpuSharedMB };
}

/** `root` and every process under it, from a list of { pid, ppid }. */
export function processTree(root, processes) {
  const found = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const { pid, ppid } of processes) {
      if (!found.has(ppid) || found.has(pid)) continue;
      found.add(pid);
      grew = true;
    }
  }
  return [...found];
}

function linuxProcesses() {
  const list = [];
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      // The command is in parentheses and may hold spaces: read past its last one.
      const stat = fs.readFileSync(`/proc/${entry}/stat`, "utf8");
      list.push({ pid: Number(entry), ppid: Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]) });
    } catch {
      // It ended between the listing and the read.
    }
  }
  return list;
}

/** smaps_rollup's text as kB: what the process alone holds, and all it has in memory. */
export function parseSmapsRollup(text) {
  const kb = (key) => Number(new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(text)?.[1] ?? 0);
  return { privateKB: kb("Private_Clean") + kb("Private_Dirty") + kb("Swap"), workingKB: kb("Rss") };
}

function linuxSample(root) {
  let privateKB = 0;
  let workingKB = 0;
  for (const pid of processTree(root, linuxProcesses())) {
    try {
      const read = parseSmapsRollup(fs.readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"));
      privateKB += read.privateKB;
      workingKB += read.workingKB;
    } catch {
      // Ended, or a sandboxed process this user can't read.
    }
  }
  if (!workingKB) return null;
  return { privateMB: Math.round(privateKB / 1024), workingMB: Math.round(workingKB / 1024), gpuDedicatedMB: null, gpuSharedMB: null };
}

/** The largest of each figure, and the largest private and graphics memory held at the same moment. */
export function peakOf(samples) {
  if (samples.length === 0) return null;
  const most = (key) => {
    const values = samples.map((s) => s[key]).filter((v) => v !== null);
    return values.length ? Math.max(...values) : null;
  };
  const together = samples
    .filter((s) => s.gpuDedicatedMB !== null)
    .map((s) => s.privateMB + s.gpuDedicatedMB + s.gpuSharedMB);
  return {
    privateMB: most("privateMB"),
    workingMB: most("workingMB"),
    gpuDedicatedMB: most("gpuDedicatedMB"),
    gpuSharedMB: most("gpuSharedMB"),
    withGraphicsMB: together.length ? Math.max(...together) : null,
  };
}

/** Samples `root`'s processes until `stop`. `since(from)` is the samples from the `from`-th on. */
export function watchMemory(root, platform = process.platform) {
  const samples = [];
  const keep = (sample) => sample && samples.push(sample);
  let stop = () => undefined;
  if (platform === "win32") {
    const loop = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_LOOP(root)], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    let rest = "";
    loop.stdout.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop() ?? "";
      lines.forEach((line) => keep(parseWindowsSample(line)));
    });
    stop = () => loop.kill();
  } else if (platform === "linux") {
    const timer = setInterval(() => keep(linuxSample(root)), EVERY_MS);
    stop = () => clearInterval(timer);
  }
  return { count: () => samples.length, since: (from) => samples.slice(from), stop };
}
