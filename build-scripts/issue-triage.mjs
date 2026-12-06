// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Triage for a new issue: its labels, the release it belongs to, and where it
// sits on the project board (Status, Priority, Size). Pure, so the rules are
// tested here and the workflow (.github/workflows/triage.yml) only applies them.
//
// Bugs and anything urgent go to Ready in the next release; requests wait in the
// Backlog with no release. The next release is the one after the release being
// worked on (the lowest open version milestone not yet shipped), so issues
// opened while 3.2.10 is being finished land in 3.2.11.

/** Board Priority options, most urgent first, with the label each comes from. */
const PRIORITIES = [
  { label: "priority: critical", board: "Expedite" },
  { label: "priority: urgent", board: "Urgent" },
  { label: "priority: high", board: "High" },
  { label: "priority: medium", board: "Medium" },
  { label: "priority: low", board: "Low" },
];

const READY_FROM = "High";

/** The milestones the old triage sorted issues into, which carry no release. */
const BUCKET_MILESTONES = ["🚀 Next Release", "📋 Backlog", "💤 Someday"];

const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;

// In-app reports carry a diagnostics block full of words such as "error";
// classify only what the reporter wrote.
export const stripDiagnostics = (s) =>
  s
    .replace(/<!--\s*safelight:diagnostics\s*-->[\s\S]*?(?:<!--\s*\/safelight:diagnostics\s*-->|$)/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

const escape = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matcher(text) {
  return (...words) => words.some((w) => new RegExp(`\\b${escape(w)}\\b`, "i").test(text));
}

const EXPEDITE = ["data loss", "lost my", "lose my", "corrupt", "corrupted", "deleted my", "security", "won't open", "wont open", "can't open", "cannot open", "won't start", "won't launch", "doesn't start", "does not start", "crash on start", "crashes on start", "crash on startup", "crashes on startup"];
const URGENT = ["crash", "crashes", "crashed", "freeze", "freezes", "frozen", "hang", "hangs", "regression", "broken", "not working", "doesn't work", "does not work", "stopped working", "black screen", "blank screen", "unusable"];
const BUG = ["bug", "error", "fails", "failed", "fail", "incorrect", "wrong", "glitch", "comes back", "turns itself", "turned itself", "reverts", "resets", "keeps", "stuck", "disappear", "disappears", "missing", "instead of", "unexpected", "shouldn't", "should not", "won't", "doesn't", "can't", "isn't", "leak"];
const LOW = ["minor", "nice to have", "someday", "low priority", "cosmetic", "typo", "eventually", "would be nice"];
const PERFORMANCE = ["slow", "slowly", "lag", "laggy", "performance", "fps", "stutter", "takes too long", "memory leak"];
const BUILD = ["installer", "electron-builder", "nsis", "dmg", "appimage", ".deb", "flatpak", "code signing", "ci"];
const DOCS = ["readme", "docs", "documentation", "typo", "wording"];
const FEATURE = ["feature", "add support", "would like", "request", "please add", "ability to", "support for", "a way to", "option to"];
const VERSION_SIZED = ["overhaul", "redesign", "rewrite", "architecture", "language support", "localisation", "localization", "translation", "translations", "new module", "migrate"];
const AREAS = [
  ["area: raw", ["raw", "nef", "cr2", "cr3", "crw", "arw", "dng", "orf", "raf", "rw2", "libraw", "demosaic", "white balance", "tiff"]],
  ["area: ui", ["ui", "panel", "layout", "button", "theme", "dark mode", "slider", "menu bar", "thumbnail", "cursor"]],
  ["area: electron", ["electron", "window", "native", "filesystem", "tray", "shortcut", "ipc"]],
];

const EXTENSION_TITLE = /^\s*#?\s*extension\s*:/i;

/** What an issue is, from its title and body. */
export function classify({ title, body }) {
  const text = `${title}\n${stripDiagnostics(body ?? "")}`;
  const has = matcher(text);

  const types = [];
  const bug = has(...EXPEDITE, ...URGENT, ...BUG);
  if (bug) types.push("type: bug");
  if (has(...PERFORMANCE)) types.push("type: performance");
  if (has(...BUILD)) types.push("type: build");
  if (has(...DOCS)) types.push("type: docs");
  if (has(...FEATURE)) types.push("type: feature");
  if (types.length === 0) types.push("type: enhancement");

  let priority = "medium";
  if (has(...EXPEDITE)) priority = "critical";
  else if (has(...URGENT)) priority = "urgent";
  else if (has(...LOW)) priority = "low";
  else if (bug) priority = "high";

  const extension = EXTENSION_TITLE.test(title) || has("new extension");
  const fix = bug || types.includes("type: performance") || types.includes("type: docs") || types.includes("type: build");
  const size = extension ? "Extension" : has(...VERSION_SIZED) ? "Version" : fix ? "Patch" : "Revision";

  const areas = AREAS.filter(([, words]) => has(...words)).map(([label]) => label);
  const status = rank(boardPriority(priority)) <= rank(READY_FROM) ? "Ready" : "Backlog";
  return { types, areas, priority, size, extension, status };
}

const boardPriority = (word) => PRIORITIES.find((p) => p.label === `priority: ${word}`).board;
const rank = (board) => {
  const i = PRIORITIES.findIndex((p) => p.board === board);
  return i < 0 ? PRIORITIES.length : i;
};

const parseVersion = (title) => {
  const m = VERSION.exec(title ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The release after the one being worked on: the lowest open version milestone
 *  not yet shipped, or the latest release when none is open. */
export function nextRelease({ milestones, latestRelease }) {
  const shipped = parseVersion(latestRelease) ?? [0, 0, 0];
  const open = milestones
    .map((m) => parseVersion(m.title))
    .filter((v) => v && compare(v, shipped) > 0)
    .sort(compare);
  const working = open[0] ?? shipped;
  return `v${working[0]}.${working[1]}.${working[2] + 1}`;
}

/** What to do to an issue: labels to add and remove, its milestone (`{ set }`,
 *  `{ clear: true }` or null to leave it), and its board fields. A priority
 *  label or a release milestone someone already chose is kept. */
export function plan({ issue, milestones, latestRelease }) {
  const c = classify(issue);
  const current = issue.labels ?? [];
  const chosen = current.find((l) => l.startsWith("priority: "));
  const priorityLabel = chosen ?? `priority: ${c.priority}`;
  const board = PRIORITIES.find((p) => p.label === priorityLabel)?.board ?? "Medium";
  const status = rank(board) <= rank(READY_FROM) ? "Ready" : "Backlog";

  const wanted = [...c.types, ...c.areas, priorityLabel];
  if (c.extension) wanted.push("extension");
  const add = wanted.filter((l) => !current.includes(l));

  const onRelease = parseVersion(issue.milestone) !== null;
  const onBucket = BUCKET_MILESTONES.includes(issue.milestone);
  let milestone = null;
  if (!onRelease) {
    if (status === "Ready") milestone = { set: nextRelease({ milestones, latestRelease }) };
    else if (onBucket) milestone = { clear: true };
  }

  return { labels: { add, remove: [] }, milestone, board: { status, priority: board, size: c.size } };
}

/** The Ready item a new one goes after, so the column stays in order of urgency:
 *  the last item in `status` at least as urgent, or null for the top. */
export function placeAfter(items, status, priority) {
  let after = null;
  for (const item of items) {
    if (item.status !== status) continue;
    if (rank(item.priority) <= rank(priority)) after = item.id;
  }
  return after;
}
