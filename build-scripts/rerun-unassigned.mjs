// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Runs a check again when GitHub had no computer for one of its jobs, which it cancels
// after 15 minutes in the queue (mostly macOS). A run in which any job started and
// failed, or was cancelled by a person, is left as it is.
//
//   node build-scripts/rerun-unassigned.mjs [--dry-run]
//
// GITHUB_REPOSITORY, GITHUB_TOKEN and RUN_ID come from rerun-unassigned.yml.

import { pathToFileURL } from "node:url";

/** The job that only reports the others' results: it fails whenever one of them does. */
const SUMMARY_JOB = "build-safelight";
const NEVER_ASSIGNED = "The job was not acquired by Runner";

/** Whether GitHub gave up on finding `job` a computer. `messages` are its annotations'. */
export function neverAssigned(job, messages) {
  return (
    job.conclusion === "cancelled" &&
    !job.runner_name &&
    job.steps.length === 0 &&
    messages.some((message) => message.startsWith(NEVER_ASSIGNED))
  );
}

/** The job to run again, or null when the run stopped for any other reason too. Of
 *  several, the first: the run it starts ends here again, and the next has its turn. */
export function jobToRerun(jobs, messagesOf) {
  const stopped = jobs.filter(
    (job) => job.name !== SUMMARY_JOB && job.conclusion !== "success" && job.conclusion !== "skipped",
  );
  if (!stopped.every((job) => neverAssigned(job, messagesOf(job)))) return null;
  return stopped[0] ?? null;
}

async function main() {
  const { GITHUB_REPOSITORY, GITHUB_TOKEN, RUN_ID } = process.env;
  const api = async (method, path) => {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}${path}`, {
      method,
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };
  const { jobs } = await (await api("GET", `/actions/runs/${RUN_ID}/jobs?filter=latest&per_page=100`)).json();
  const messages = new Map();
  for (const job of jobs.filter((job) => job.conclusion === "cancelled")) {
    const annotations = await (await api("GET", `/check-runs/${job.id}/annotations`)).json();
    messages.set(job.id, annotations.map((annotation) => annotation.message));
  }
  const job = jobToRerun(jobs, (stopped) => messages.get(stopped.id) ?? []);
  if (!job) {
    console.log("Nothing to run again: no job stopped only for want of a computer.");
    return;
  }
  console.log(`Running ${job.name} again: no computer was free for it.`);
  if (!process.argv.includes("--dry-run")) await api("POST", `/actions/jobs/${job.id}/rerun`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
