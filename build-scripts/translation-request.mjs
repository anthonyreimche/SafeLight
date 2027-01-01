// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Translations sent in: the issue form people attach their language file to (also
// opened from the website's Translate page), and what becomes of one. A new or
// edited issue runs translations.yml in two jobs, as the file is a stranger's:
//
//   --check <plan>  reads the form and the file, with no token and no right to
//                   change anything: what to answer, or the files of a pull request
//   --send <plan>   answers on the issue and opens or updates the pull request,
//                   after looking the plan over; it never sees the sent file
//
// An edit starts again from main. Merging is the maintainer's. The rules for the
// file are the app's own (site/translation-rules.js, from src/i18n).
//
//   --write-form    writes .github/ISSUE_TEMPLATE from FORM, which a test compares

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import "../site/translation-rules.js";

const rules = globalThis.SafelightTranslationRules;
const ROOT = new URL("../", import.meta.url);
const REPO = "anthonyreimche/SafeLight";
const PAGE = "https://anthonyreimche.github.io/SafeLight/site/translate.html";
const GUIDE = `https://github.com/${REPO}/blob/main/docs/user/user-guide.md#adding-or-correcting-a-language`;
const MARKER = "<!-- safelight-translation -->";
/** Where the pull request's address goes in the answer. */
const PULL_REQUEST = "{pull request}";

// ── The form ─────────────────────────────────────────────────────────────────

export const FORM = {
  file: "translation.yml",
  label: "translation",
  titlePrefix: "Translation: ",
  name: "Send in a translation",
  description: "A new language for Safelight, or corrections to one it has.",
  intro:
    "Attach the language file you saved in Safelight, under **Preferences ▸ Interface ▸ Language**. " +
    `[How to translate](${GUIDE}) says how to fill it in, and [this page](${PAGE}) checks it before you send it.\n\n` +
    "A reply here says within a few minutes what was taken and what can't be used. A maintainer then adds it to Safelight, and it comes with the next release.",
  fields: [
    { id: "language", type: "input", label: "Language", placeholder: "Polish", required: true },
    {
      id: "file",
      type: "upload",
      label: "Language file",
      description: "The .json file, one only. To send a newer one, edit this issue and put it in place of the first.",
      accept: ".json,.txt",
      required: true,
    },
    {
      id: "credit",
      type: "input",
      label: "Name for the credits",
      description: "Shown in Safelight and on its website. Leave it empty to be named by your GitHub account.",
      required: false,
    },
    {
      id: "reader",
      type: "checkboxes",
      label: "Your language",
      option: "I grew up with this language, and have read all of Safelight's texts in it",
      required: false,
    },
    {
      id: "licence",
      type: "checkboxes",
      label: "Licence",
      option: `These texts are mine to share, and may be used under [Safelight's licence](https://github.com/${REPO}/blob/main/LICENSE), the GPL v3`,
      required: true,
    },
    { id: "notes", type: "textarea", label: "Notes", description: "Anything the reader of your texts should know.", required: false },
  ],
};

const q = (s) => JSON.stringify(s);

/** .github/ISSUE_TEMPLATE/translation.yml. */
export function renderForm() {
  const out = [
    "# Written from FORM in build-scripts/translation-request.mjs: change it there, then run",
    "# node build-scripts/translation-request.mjs --write-form",
    `name: ${q(FORM.name)}`,
    `description: ${q(FORM.description)}`,
    `title: ${q(FORM.titlePrefix)}`,
    `labels: [${q(FORM.label)}]`,
    "body:",
    "  - type: markdown",
    "    attributes:",
    `      value: ${q(FORM.intro)}`,
  ];
  for (const field of FORM.fields) {
    out.push(`  - type: ${field.type}`, `    id: ${field.id}`, "    attributes:", `      label: ${q(field.label)}`);
    if (field.description) out.push(`      description: ${q(field.description)}`);
    if (field.placeholder) out.push(`      placeholder: ${q(field.placeholder)}`);
    if (field.type === "checkboxes") out.push("      options:", `        - label: ${q(field.option)}`, `          required: ${field.required}`);
    else {
      out.push("    validations:", `      required: ${field.required}`);
      if (field.accept) out.push(`      accept: ${q(field.accept)}`);
    }
  }
  return `${out.join("\n")}\n`;
}

/** With a form in the repository GitHub asks which to use. Everything else stays a
 *  blank issue, which Report an issue in the app fills in too. */
export const CONFIG = `blank_issues_enabled: true
contact_links:
  - name: Ask or suggest something
    url: https://github.com/${REPO}/discussions
    about: Questions, ideas and setups.
  - name: Report a security problem
    url: https://github.com/${REPO}/security/policy
    about: How to tell the maintainer in private.
`;

// ── Reading an issue ─────────────────────────────────────────────────────────

/** Whether an issue came from the form: its label, else its title. */
export const isTranslation = (issue) =>
  (issue.labels ?? []).some((l) => (l?.name ?? l) === FORM.label) || String(issue.title ?? "").startsWith(FORM.titlePrefix.trim());

/** The form's fields by id. GitHub writes each as a "### <label>" heading and its
 *  answer. The first of a heading counts, so a note can't answer for another field. */
export function fieldsOf(body) {
  const answers = new Map();
  const parts = String(body ?? "").replace(/\r\n?/g, "\n").split(/^### +(.+?) *$/m);
  for (let i = 1; i < parts.length; i += 2) if (!answers.has(parts[i])) answers.set(parts[i], parts[i + 1].trim());
  return Object.fromEntries(
    FORM.fields.map(({ id, type, label }) => {
      const answer = answers.get(label) ?? "";
      if (type === "checkboxes") return [id, /^- \[[xX]\]/m.test(answer)];
      return [id, answer === "_No response_" ? "" : answer];
    }),
  );
}

/** Something for the sender to put right. */
class Unusable extends Error {}

const ATTACHMENT = new RegExp(`^/(?:user-attachments|${REPO})/files/\\d+/[^/]+\\.(?:json|txt)$`, "i");

/** The address of the one file attached in `answer`. */
export function attachmentIn(answer) {
  const links = [...new Set(answer.match(/https:\/\/github\.com\/[^\s()<>"']+/g) ?? [])];
  const files = links.filter((link) => {
    const { pathname, search, hash } = new URL(link);
    return ATTACHMENT.test(pathname) && !search && !hash;
  });
  if (files.length > 1) throw new Unusable("There is more than one file. Leave only the newest one under **Language file**.");
  if (files.length === 0)
    throw new Unusable("There is no language file attached. Drop the .json file Safelight saved into the box under **Language file**.");
  return files[0];
}

const TYPES = ["application/json", "text/plain", "application/octet-stream"];
const TOO_LARGE = "The file is too large for a language file.";

/** The text of an attachment. GitHub sends one on to its own file store, and it is
 *  fetched from nowhere else. */
export async function download(address, fetchFrom = fetch) {
  const signal = AbortSignal.timeout(30_000);
  const first = await fetchFrom(address, { redirect: "manual", signal });
  const target = first.headers.get("location");
  if (first.status !== 302 || !target) throw new Error(`the attachment answered ${first.status}`);
  const store = new URL(target);
  if (store.protocol !== "https:" || store.host !== "objects.githubusercontent.com") throw new Error(`the attachment is kept on ${store.host}`);
  const answer = await fetchFrom(store, { redirect: "error", signal });
  if (!answer.ok || !answer.body) throw new Error(`the file store answered ${answer.status}`);
  const type = (answer.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!TYPES.includes(type)) throw new Unusable("The attached file isn't a text file.");
  if (Number(answer.headers.get("content-length")) > rules.MAX_FILE_BYTES) throw new Unusable(TOO_LARGE);
  const parts = [];
  let size = 0;
  for await (const part of answer.body) {
    size += part.length;
    if (size > rules.MAX_FILE_BYTES) throw new Unusable(TOO_LARGE);
    parts.push(part);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
  } catch {
    throw new Unusable("The file isn't saved as UTF-8. Save it again with that encoding; most text editors have it under **Save as**.");
  }
}

// ── What is in the repository ────────────────────────────────────────────────

const LANGUAGE_LIST = "src/i18n/language-list.ts";
const SYSTEM_LIST = "electron/locales/index.cjs";
const areaFile = (area, code) => `src/i18n/locales/${area}/${code}.ts`;
const systemFile = (code) => `electron/locales/${code}.json`;

const read = (path) => readFileSync(new URL(path, ROOT), "utf8").replace(/\r\n/g, "\n");
const readIf = (path) => (existsSync(new URL(path, ROOT)) ? read(path) : null);
const areas = () => readdirSync(new URL("src/i18n/locales/", ROOT)).sort();

const ownTexts = (code) => ({
  texts: Object.assign({}, ...areas().map((area) => rules.readLocale(readIf(areaFile(area, code)) ?? "{}"))),
  systemTexts: rules.readLocale(readIf(systemFile(code)) ?? "{}"),
});

const languages = () => rules.readLocale(read(LANGUAGE_LIST));

// ── What a file becomes ──────────────────────────────────────────────────────

// Names Windows keeps for itself, which no file can have there.
const RESERVED = ["con", "prn", "aux", "nul"];
const HIDDEN = /[\p{C}\u2028\u2029]/gu;
const MAX_CREDIT = 60;
const MAX_CREDITS = 20;

/** The name to credit, as one short line. */
export const creditOf = (answer, login) =>
  [...String(answer).replace(/\s+/g, " ").replace(HIDDEN, "").trim()].slice(0, MAX_CREDIT).join("").trim() || login;

const englishName = (code) => new Intl.DisplayNames(["en-CA"], { type: "language" }).of(code) ?? code;

/** The language's line in the list, with what this file changes of it. */
function listed(file, has, { credit, reader }) {
  const { code, name, community, needsReader, translators = [] } = has ?? { code: file.code, name: file.name, community: true, needsReader: true };
  return {
    code,
    name,
    community,
    needsReader: reader ? undefined : needsReader,
    translators: [...new Set([...translators, credit])].slice(0, MAX_CREDITS),
  };
}

/** The files a pull request changes, by path. */
function filesFor(file, sent, language) {
  const { code } = file;
  const from = (name) => new Map(sent.texts.filter((text) => text.from === name).map((text) => [text.key, text.after]));
  const files = {};
  const texts = from("texts");
  for (const area of areas()) {
    const source = read(areaFile(area, rules.SOURCE_LANGUAGE));
    const order = Object.keys(rules.readLocale(source));
    const mine = new Map(order.filter((key) => texts.has(key)).map((key) => [key, texts.get(key)]));
    if (mine.size === 0) continue;
    const path = areaFile(area, code);
    const current = readIf(path);
    files[path] = current === null ? rules.newLocale(source.split("\n\n", 1)[0], mine) : rules.withTexts(current, mine, order);
  }
  const system = from("systemTexts");
  const order = Object.keys(rules.readLocale(read(systemFile(rules.SOURCE_LANGUAGE))));
  const current = readIf(systemFile(code));
  if (current === null) {
    files[systemFile(code)] = `${JSON.stringify(Object.fromEntries(order.filter((key) => system.has(key)).map((key) => [key, system.get(key)])), null, 2)}\n`;
    const key = /^[a-z]+$/.test(code) ? code : q(code);
    files[SYSTEM_LIST] = read(SYSTEM_LIST).replace(/\n\};\n$/, `\n  ${key}: require("./${code}.json"),\n};\n`);
  } else if (system.size > 0) files[systemFile(code)] = rules.withTexts(current, system, order);
  const list = read(LANGUAGE_LIST);
  const updated = rules.withLanguage(list, language);
  if (updated !== list) files[LANGUAGE_LIST] = updated;
  return files;
}

// Inside <code>, GitHub makes no links or mentions; with every sign as a number,
// nothing in the text can end it.
const shown = (text) =>
  `<code>${text.replace(/\n/g, "↵").replace(/[^\p{L}\p{N}\p{M} ]/gu, (c) => `&#${c.codePointAt(0)};`)}</code>`;
const shownMessage = (message) =>
  typeof message === "string" ? shown(message) : Object.entries(message).map(([form, text]) => `${shown(form)} ${shown(text)}`).join("<br>");

const count = (n, one, other = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : other}`;

/** `lines`, as many as fit in `room` characters, and how many were left out. */
function fitted(lines, room, more) {
  const kept = [];
  for (const line of lines) {
    if (room < line.length) break;
    room -= line.length + 1;
    kept.push(line);
  }
  return lines.length > kept.length ? [...kept, more(lines.length - kept.length)] : kept;
}

/** What was left out of a file, for its sender. */
function leftOut(sent) {
  const { changed, refused, missing } = sent.review;
  const own = refused.filter((text) => text.extension === null);
  const lines = [];
  if (own.length > 0)
    lines.push(
      "",
      `**${count(own.length, "text")} can't be used:**`,
      "",
      ...fitted(own.map(({ key, problem }) => `- \`${key}\` ${rules.problemText(problem)}`), 20_000, (n) => `- and ${n} more`),
    );
  if (changed > 0)
    lines.push("", `**${count(changed, "text")}** came from English that has changed since. Save the texts again in the newest Safelight, which puts those first, and check them.`);
  if (!sent.language && missing > 0) lines.push("", `**${count(missing, "text")}** had no translation yet, so English shows there.`);
  return lines;
}

const ADDRESS = /https?:|www\./i;
const inForms = (message) => (typeof message === "string" ? message : Object.values(message).join(" "));

function pullRequest(file, sent, language, { number, login, notes, reader }) {
  const { review, texts } = sent;
  const name = `${englishName(file.code)} (${file.code})`;
  const asks = texts.filter((text) => text.key.startsWith("consent."));
  const addresses = texts.filter((text) => ADDRESS.test(inForms(text.after)) && !ADDRESS.test(inForms(text.english)));
  const keys = (list) => fitted(list.map((text) => `\`${text.key}\``), 4000, (n) => `${n} more`).join(", ");
  const body = [
    `Sent in by @${login} in #${number}.`,
    "",
    `- Language: ${name}, which calls itself ${shown(language.name)}`,
    `- Credit: ${shown(language.translators.at(-1))}`,
    sent.language
      ? `- Texts: ${count(texts.length, "changed or added text")}`
      : `- Texts: ${count(texts.length, "text")}; ${review.done.toLocaleString("en-CA")} of ${review.total.toLocaleString("en-CA")} are complete (${Math.floor((review.done / review.total) * 100)}%)`,
  ];
  if (sent.sameAsEnglish > 0) body.push(`- Say just what the English says: ${sent.sameAsEnglish}`);
  if (reader) body.push("- The sender grew up with the language and has read all of it, so it no longer asks for a reader.");
  if (asks.length > 0) body.push("", "> [!IMPORTANT]", `> These ask whether an extension may do something, and wrong words could trick someone: ${keys(asks)}`);
  if (addresses.length > 0) body.push("", "> [!WARNING]", `> These have a web address the English doesn't: ${keys(addresses)}`);
  if (notes) body.push("", "<details><summary>Notes from the sender</summary>", "", shown(notes.slice(0, 4000)), "", "</details>");
  if (sent.language)
    body.push(
      "",
      "| Text | English | Now | New |",
      "| --- | --- | --- | --- |",
      ...fitted(
        texts.map(({ key, english, before, after }) => `| \`${key}\` | ${shownMessage(english)} | ${before === undefined ? "" : shownMessage(before)} | ${shownMessage(after)} |`),
        30_000,
        (n) => `| ${n} more, in the files | | | |`,
      ),
    );
  body.push(
    "",
    "Before merging:",
    "- [ ] The texts are translations: no advertising, no insults, nothing that misleads",
    "- [ ] If someone else speaks the language, they agree (a 👍 is enough; not required)",
    "",
    `Closes #${number}`,
  );
  return {
    title: sent.language ? `Correct ${name}: ${count(texts.length, "text")}` : `Add ${name}, translated by the community`,
    body: body.join("\n"),
  };
}

const again = ["", `Edit this issue to put it right, and it is checked again. [This page](${PAGE}) checks a file before you send it.`];

/** What to do about `issue`: the answer, and a pull request when its file can go in. */
export async function planFor(issue, fetchText = download) {
  const answer = (...lines) => ({ comment: [MARKER, ...lines].join("\n") });
  try {
    const { file: attached, credit, reader, licence, notes } = fieldsOf(issue.body);
    const address = attachmentIn(attached);
    if (!licence) throw new Unusable("The box under **Licence** isn't ticked. Safelight can only take texts it may share under its licence.");
    const file = rules.parseLanguageFile(await fetchText(address));
    const has = languages().find((l) => l.code === file.code);
    if (RESERVED.includes(file.code)) throw new Unusable(`Safelight can't keep a file named \`${file.code}\` on Windows. A maintainer will look at this one.`);
    const sent = rules.judgeSent(file, ownTexts(rules.SOURCE_LANGUAGE), has && { language: has, texts: ownTexts(file.code) });
    const name = `${englishName(file.code)} (\`${file.code}\`)`;
    const extensions = Object.keys(file.extensions).length;
    const others =
      extensions > 0
        ? ["", `The file also has texts for ${count(extensions, "extension")}. Each extension keeps its texts in its own repository, so they aren't taken from here yet. They go on working in your own Safelight.`]
        : [];
    if (sent.needed > 0)
      return answer(
        `Thank you. This is ${name}, with ${sent.review.done.toLocaleString("en-CA")} of Safelight's own ${sent.review.total.toLocaleString("en-CA")} texts. A new language comes with Safelight from ${Math.round(rules.SHIPS_FROM * 100)}%, so **${count(sent.needed, "more text")}** to go. Until then, anyone can add your file to their own Safelight.`,
        ...leftOut(sent),
        ...again,
      );
    if (sent.texts.length === 0)
      return answer(`This is ${name}, and nothing in it differs from what Safelight says now.`, ...leftOut(sent), ...others, ...again);
    const language = listed(file, has, { credit: creditOf(credit, issue.user.login), reader });
    const files = filesFor(file, sent, language);
    return {
      ...answer(
        `Thank you. This is ${name}: **${count(sent.texts.length, has ? "changed or added text" : "text")}** in ${PULL_REQUEST}. Once a maintainer merges it, it comes with the next release, and this issue closes.`,
        ...leftOut(sent),
        ...others,
        "",
        "To send a newer file, edit this issue and put it in place of the first. The pull request follows.",
      ),
      code: file.code,
      pullRequest: pullRequest(file, sent, language, { number: issue.number, login: issue.user.login, notes, reader }),
      files,
    };
  } catch (e) {
    if (e instanceof Unusable || e instanceof rules.LanguageFileError) return answer(`This translation can't go in yet: ${e.message}`, ...again);
    throw e;
  }
}

// ── GitHub ───────────────────────────────────────────────────────────────────

const MAX_FILES = 60;
const MAX_TEXT = 4_000_000;

/** `plan` as the job that may write takes it: only the files of one language, and
 *  text of a sane size. Throws for anything else. */
export function checkedPlan(plan) {
  const text = (value, max) => {
    if (typeof value !== "string" || value.length === 0 || value.length > max) throw new Error("the plan isn't one");
    return value;
  };
  const comment = text(plan?.comment, 65_000);
  if (!comment.startsWith(MARKER)) throw new Error("the plan isn't one");
  if (plan.pullRequest === undefined) return { comment };
  const code = rules.canonicalTag(plan.code);
  if (!code || code !== plan.code || code === rules.SOURCE_LANGUAGE) throw new Error("the plan has no language");
  const allowed = new RegExp(`^(?:src/i18n/language-list\\.ts|electron/locales/index\\.cjs|electron/locales/${code}\\.json|src/i18n/locales/[a-z-]+/${code}\\.ts)$`);
  const files = Object.entries(plan.files ?? {});
  if (files.length === 0 || files.length > MAX_FILES) throw new Error(`the plan has ${files.length} files`);
  for (const [path] of files) if (!allowed.test(path)) throw new Error(`the plan may not write ${path}`);
  if (files.reduce((sum, [, content]) => sum + text(content, MAX_TEXT).length, 0) > MAX_TEXT) throw new Error("the plan is too large");
  return {
    comment,
    pullRequest: { title: text(plan.pullRequest.title, 200), body: text(plan.pullRequest.body, 65_000) },
    files: Object.fromEntries(files),
  };
}

function gitHub(token) {
  if (!token) throw new Error("No GitHub token.");
  return async (method, path, body) => {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "safelight-translations",
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error(`${method} ${path}: ${res.status} ${await res.text()}`), { status: res.status });
    return res.status === 204 ? {} : res.json();
  };
}

async function reply(api, repo, number, body) {
  const comments = (await api("GET", `/repos/${repo}/issues/${number}/comments?per_page=100`)) ?? [];
  const mine = comments.find((c) => c.body?.startsWith(MARKER) && c.user?.type === "Bot");
  if (mine) await api("PATCH", `/repos/${repo}/issues/comments/${mine.id}`, { body });
  else await api("POST", `/repos/${repo}/issues/${number}/comments`, { body });
}

const BOT = "github-actions[bot]";

/** Put `files` on the issue's branch as one commit on `base`, and open its pull
 *  request or bring it up to date. */
export async function openPullRequest(api, repo, { number, base, baseName, files, title, body }) {
  const [owner] = repo.split("/");
  const branch = `translation/${number}`;
  const open = ((await api("GET", `/repos/${repo}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`)) ?? [])[0];
  if (open) {
    const last = await api("GET", `/repos/${repo}/commits/${open.head.sha}`);
    if (last?.author?.login !== BOT) throw new Error(`someone has worked on ${branch}, and a new file would undo that`);
  }
  const { tree: baseTree } = await api("GET", `/repos/${repo}/git/commits/${base}`);
  const tree = await api("POST", `/repos/${repo}/git/trees`, {
    base_tree: baseTree.sha,
    tree: Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })),
  });
  const commit = await api("POST", `/repos/${repo}/git/commits`, { message: `${title} (#${number})`, tree: tree.sha, parents: [base] });
  const exists = await api("GET", `/repos/${repo}/git/ref/heads/${branch}`);
  if (exists) await api("PATCH", `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit.sha, force: true });
  else await api("POST", `/repos/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pr = open
    ? await api("PATCH", `/repos/${repo}/pulls/${open.number}`, { title, body })
    : await api("POST", `/repos/${repo}/pulls`, { title, body, head: branch, base: baseName });
  // What the Actions bot pushes starts no workflow, so the checks are started here.
  await api("POST", `/repos/${repo}/actions/workflows/build-safelight.yml/dispatches`, { ref: branch }).catch((e) =>
    console.error(`checks: ${e.message}`),
  );
  return pr;
}

/** The answer when a file could go in and its pull request couldn't be opened. */
export function stuckComment(error, repo, number) {
  const [maintainer] = repo.split("/");
  return [
    MARKER,
    `Thank you. The file is fine, but its pull request couldn't be opened or updated. There is nothing to fix on your side: @${maintainer} will see to it.`,
    "",
    `If the branch is there, this opens it by hand: https://github.com/${repo}/compare/main...translation/${number}?expand=1`,
    "",
    "<details><summary>What failed</summary>",
    "",
    shown(String(error?.message ?? error).slice(0, 400)),
    "",
    "</details>",
  ].join("\n");
}

const eventIssue = () => {
  const { issue } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  return issue && !issue.pull_request && issue.state === "open" && isTranslation(issue) ? issue : null;
};

async function check(out) {
  const issue = eventIssue();
  if (issue) writeFileSync(out, JSON.stringify(await planFor(issue)));
}

async function send(from) {
  const issue = eventIssue();
  if (!issue) return;
  const plan = checkedPlan(JSON.parse(readFileSync(from, "utf8")));
  const repo = process.env.GITHUB_REPOSITORY;
  const api = gitHub(process.env.GITHUB_TOKEN);
  const { number } = issue;
  if (!plan.pullRequest) return reply(api, repo, number, plan.comment);
  try {
    const pr = await openPullRequest(api, repo, {
      number,
      base: process.env.GITHUB_SHA,
      baseName: process.env.GITHUB_REF_NAME,
      files: plan.files,
      ...plan.pullRequest,
    });
    await reply(api, repo, number, plan.comment.replace(PULL_REQUEST, () => `#${pr.number}`));
  } catch (e) {
    await reply(api, repo, number, stuckComment(e, repo, number));
    throw e;
  }
}

function writeForm() {
  const folder = new URL(".github/ISSUE_TEMPLATE/", ROOT);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL(FORM.file, folder), renderForm());
  writeFileSync(new URL("config.yml", folder), CONFIG);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, path] = process.argv.slice(2);
  if (mode === "--check") await check(path);
  else if (mode === "--send") await send(path);
  else if (mode === "--write-form") writeForm();
  else throw new Error("--check <plan>, --send <plan> or --write-form");
}
