// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Repo metadata and README text for the Extensions detail view. Runs in the
// main process to bypass the renderer CSP, and returns a normalized subset so
// the raw GitHub payload (or its many embedded URLs) never reaches the renderer.

const fs = require("node:fs");
const path = require("node:path");
const { validRepo } = require("../window-policy.cjs");
const { readTextWithin } = require("../registry-entry.cjs");

const MAX_README_BYTES = 1024 * 1024;
const META_TTL_MS = 24 * 60 * 60 * 1000;
const META_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * @param {{
 *   net: { fetch: typeof fetch },
 *   userData: () => string,
 *   fileWriter: { write(file: string, data: string): Promise<void> },
 *   fetchOgImage: (repo: string) => Promise<string>,
 *   now?: () => number,
 * }} deps
 */
function createRepoInfo({ net, userData, fileWriter, fetchOgImage, now = Date.now }) {
  // A repo's metadata moves slowly, so each is kept on disk for a day: opening
  // a detail page costs at most one GitHub request per repo per day, and an
  // expired copy still answers when GitHub can't.
  const metaFile = () => path.join(userData(), "repo-meta.json");
  let entries = null;
  const cached = () => {
    if (entries) return entries;
    entries = {};
    try {
      const raw = JSON.parse(fs.readFileSync(metaFile(), "utf8"));
      for (const [k, e] of Object.entries(raw))
        if (e && typeof e.at === "number" && e.meta && typeof e.meta === "object") entries[k] = e;
    } catch {}
    return entries;
  };

  async function fetchRepoMeta(repo) {
    if (!validRepo(repo)) throw new Error("Bad repository");
    const key = repo.toLowerCase();
    const hit = cached()[key];
    if (hit && now() - hit.at < META_TTL_MS) return hit.meta;
    try {
      const meta = await fetchRepoMetaLive(repo);
      const map = cached();
      map[key] = { at: now(), meta };
      for (const [k, e] of Object.entries(map)) if (now() - e.at >= META_MAX_AGE_MS) delete map[k];
      fileWriter.write(metaFile(), JSON.stringify(map)).catch(() => {});
      return meta;
    } catch (e) {
      if (hit) return hit.meta;
      throw e;
    }
  }

  async function fetchRepoMetaLive(repo) {
    const res = await net.fetch(`https://api.github.com/repos/${repo}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Safelight" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`GitHub API error: ${res.status}`);
    const r = await res.json();
    return {
      fullName: r.full_name,
      description: r.description ?? null,
      stars: r.stargazers_count || 0,
      openIssues: r.open_issues_count || 0,
      updatedAt: r.pushed_at || r.updated_at || "",
      license: r.license && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : null,
      topics: Array.isArray(r.topics) ? r.topics : [],
      homepage: r.homepage || null,
      htmlUrl: r.html_url,
      defaultBranch: r.default_branch || "HEAD",
      ownerLogin: r.owner ? r.owner.login : "",
      ownerAvatarUrl: r.owner ? r.owner.avatar_url : null,
      hasIssues: !!r.has_issues,
      hasDiscussions: !!r.has_discussions,
      ogImageUrl: await fetchOgImage(r.full_name),
    };
  }

  // Raw README text. Returns null when the repo has no README (404) so the UI
  // can fall back to the manifest description.
  async function fetchReadme(repo, ref) {
    if (!validRepo(repo)) throw new Error("Bad repository");
    const branch = encodeURIComponent(String(ref || "HEAD"));
    for (const name of ["README.md", "readme.md", "README.markdown", "README"]) {
      const res = await net.fetch(
        `https://raw.githubusercontent.com/${repo}/${branch}/${name}`,
        { headers: { "User-Agent": "Safelight" }, signal: AbortSignal.timeout(10000) }
      );
      if (res.ok) return readTextWithin(res, MAX_README_BYTES);
      if (res.status !== 404) throw new Error(`GitHub error: ${res.status}`);
    }
    return null;
  }

  return { fetchRepoMeta, fetchReadme };
}

module.exports = { createRepoInfo };
