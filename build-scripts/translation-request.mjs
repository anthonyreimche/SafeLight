// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Translations sent in: the issue form the website's Translate page fills in, or
// people attach their language file to, and what becomes of one. A new or edited
// issue runs translations.yml in two jobs, as the texts are a stranger's:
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
//
// One that came by email is for the maintainer to run, with the same checks:
//
//   --mail <file>…  the mail's text, its language file, or both: makes a branch of
//                   main for a pull request, and touches nothing else. --credit
//                   "Name" and --licence stand in for what a mail's text says

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
    `Write your translation on [the Translate page](${PAGE}), and it fills in this form for you. ` +
    `A language file you saved in Safelight works too: [how to translate](${GUIDE}).\n\n` +
    "A reply here says within a few minutes what was taken and what can't be used. A maintainer then adds it to Safelight, and it comes with the next release.",
  fields: [
    { id: "language", type: "input", label: "Language", placeholder: "Polish", required: true },
    {
      id: "corrections",
      type: "textarea",
      label: "Corrections",
      description: "A few texts, as the Translate page writes them. Leave it empty when you attach a file.",
      render: "text",
      required: false,
    },
    {
      id: "file",
      type: "upload",
      label: "Language file",
      description: "For a whole language: the .json file, one only. To send a newer one, edit this issue and put it in place of the first.",
      accept: ".json,.txt",
      required: false,
    },
    {
      id: "credit",
      type: "input",
      label: "Name for the credits",
      description: "Shown in Safelight and on its website. Leave it empty to be named by your GitHub account.",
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
    if (field.render) out.push(`      render: ${field.render}`);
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

const CODE_BLOCK = /^```text\n([\s\S]*?)\n```$/m;

/** The form's fields by id. GitHub writes each as a "### <label>" heading and its
 *  answer, the corrections as a block of code. The first of a heading counts, so a
 *  note can't answer for another field. */
export function fieldsOf(body) {
  const answers = new Map();
  let block = "";
  const plain = String(body ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(CODE_BLOCK, (_, code) => {
      block = code;
      return "";
    });
  const parts = plain.split(/^### +(.+?) *$/m);
  for (let i = 1; i < parts.length; i += 2) if (!answers.has(parts[i])) answers.set(parts[i], parts[i + 1].trim());
  return Object.fromEntries(
    FORM.fields.map(({ id, type, label, render }) => {
      const answer = (render && block) || (answers.get(label) ?? "");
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
    throw new Unusable("There is no language file attached. Drop the .json file into the box under **Language file**.");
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
  return decoded(Buffer.concat(parts));
}

function decoded(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Unusable("The file isn't saved as UTF-8. Save it again with that encoding; most text editors have it under **Save as**.");
  }
}

/** The language file in `text`: the corrections of a form or a mail. */
function correctionsIn(text) {
  let sent;
  try {
    sent = rules.readSentText(text);
  } catch (e) {
    throw e instanceof rules.LanguageFileError ? e : new Unusable(e.message);
  }
  if (!sent.corrections) throw new Unusable("The corrections don't say which language they are for. Let the Translate page write them, and change nothing but the texts after “New”.");
  return sent.corrections;
}

// ── What is in the repository ────────────────────────────────────────────────

const LANGUAGE_LIST = "src/i18n/language-list.ts";
const SYSTEM_LIST = "electron/locales/index.cjs";
const areaFile = (area, code) => `src/i18n/locales/${area}/${code}.ts`;
const systemFile = (code) => `electron/locales/${code}.json`;

/** The repository as it is checked out here. */
const CHECKOUT = {
  read: (path) => (existsSync(new URL(path, ROOT)) ? readFileSync(new URL(path, ROOT), "utf8").replace(/\r\n/g, "\n") : null),
  areas: () => readdirSync(new URL("src/i18n/locales/", ROOT)).sort(),
};

/** The repository as it is in `commit`, whatever is checked out. */
export function atCommit(commit, git) {
  const paths = git(["ls-tree", "-r", "--name-only", commit, "--", "src/i18n/locales", LANGUAGE_LIST, "electron/locales"]).toString().trim().split("\n");
  const all = git(["cat-file", "--batch"], paths.map((path) => `${commit}:${path}\n`).join(""));
  const files = new Map();
  let at = 0;
  for (const path of paths) {
    const start = all.indexOf(10, at) + 1;
    const end = start + Number(all.toString("utf8", at, start).trim().split(" ").at(-1));
    files.set(path, all.toString("utf8", start, end));
    at = end + 1;
  }
  return {
    read: (path) => files.get(path) ?? null,
    areas: () => [...new Set(paths.flatMap((path) => /^src\/i18n\/locales\/([^/]+)\//.exec(path)?.[1] ?? []))].sort(),
  };
}

const ownTexts = (repository, code) => ({
  texts: Object.assign({}, ...repository.areas().map((area) => rules.readLocale(repository.read(areaFile(area, code)) ?? "{}"))),
  systemTexts: rules.readLocale(repository.read(systemFile(code)) ?? "{}"),
});

const languages = (repository) => rules.readLocale(repository.read(LANGUAGE_LIST));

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
function listed(file, has, credit) {
  const { code, name, community, translators = [] } = has ?? { code: file.code, name: file.name, community: true };
  const named = [...new Set([...translators, credit])].filter(Boolean).slice(0, MAX_CREDITS);
  return { code, name, community, translators: named.length > 0 ? named : undefined };
}

/** The files a pull request changes, by path. */
function filesFor(repository, file, sent, language) {
  const { code } = file;
  const from = (name) => new Map(sent.texts.filter((text) => text.from === name).map((text) => [text.key, text.after]));
  const files = {};
  const texts = from("texts");
  for (const area of repository.areas()) {
    const source = repository.read(areaFile(area, rules.SOURCE_LANGUAGE));
    const order = Object.keys(rules.readLocale(source));
    const mine = new Map(order.filter((key) => texts.has(key)).map((key) => [key, texts.get(key)]));
    if (mine.size === 0) continue;
    const path = areaFile(area, code);
    const current = repository.read(path);
    files[path] = current === null ? rules.newLocale(source.split("\n\n", 1)[0], mine) : rules.withTexts(current, mine, order);
  }
  const system = from("systemTexts");
  const order = Object.keys(rules.readLocale(repository.read(systemFile(rules.SOURCE_LANGUAGE))));
  const current = repository.read(systemFile(code));
  if (current === null) {
    files[systemFile(code)] = `${JSON.stringify(Object.fromEntries(order.filter((key) => system.has(key)).map((key) => [key, system.get(key)])), null, 2)}\n`;
    const key = /^[a-z]+$/.test(code) ? code : q(code);
    files[SYSTEM_LIST] = repository.read(SYSTEM_LIST).replace(/\n\};\n$/, `\n  ${key}: require("./${code}.json"),\n};\n`);
  } else if (system.size > 0) files[systemFile(code)] = rules.withTexts(current, system, order);
  const list = repository.read(LANGUAGE_LIST);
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

/** The pull request's words. `from` says who sent it, `issue` is the one it closes,
 *  and the table of texts takes `room` characters. */
function pullRequest(file, sent, language, { from, credit, notes, issue }, room = 30_000) {
  const { review, texts } = sent;
  const name = `${englishName(file.code)} (${file.code})`;
  const asks = texts.filter((text) => text.key.startsWith("consent."));
  const addresses = texts.filter((text) => ADDRESS.test(inForms(text.after)) && !ADDRESS.test(inForms(text.english)));
  const keys = (list) => fitted(list.map((text) => `\`${text.key}\``), 4000, (n) => `${n} more`).join(", ");
  const body = [
    from,
    "",
    `- Language: ${name}, which calls itself ${shown(language.name)}`,
    `- Credit: ${credit ? shown(credit) : "none asked for"}`,
    sent.language
      ? `- Texts: ${count(texts.length, "changed or added text")}`
      : `- Texts: ${count(texts.length, "text")}; ${review.done.toLocaleString("en-CA")} of ${review.total.toLocaleString("en-CA")} are complete (${Math.floor((review.done / review.total) * 100)}%)`,
  ];
  if (sent.sameAsEnglish > 0) body.push(`- Say just what the English says: ${sent.sameAsEnglish}`);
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
        room,
        (n) => `| ${n} more, in the files | | | |`,
      ),
    );
  body.push(
    "",
    "Before merging:",
    "- [ ] The texts are translations: no advertising, no insults, nothing that misleads",
    "- [ ] If someone else speaks the language, they agree (a 👍 is enough; not required)",
  );
  if (issue) body.push("", `Closes #${issue}`);
  return {
    title: sent.language ? `Correct ${name}: ${count(texts.length, "text")}` : `Add ${name}, translated by the community`,
    body: body.join("\n"),
  };
}

const again = ["", `Edit this issue to put it right, and it is checked again. [This page](${PAGE}) checks a file before you send it.`];

/** What `file` comes to in `repository`: what to say of it, and when it can go in,
 *  the files that change and the pull request's words. */
function judged(repository, file, { credit, ...sender }) {
  const has = languages(repository).find((l) => l.code === file.code);
  if (RESERVED.includes(file.code)) throw new Unusable(`Safelight can't keep a file named \`${file.code}\` on Windows. A maintainer will look at this one.`);
  const sent = rules.judgeSent(file, ownTexts(repository, rules.SOURCE_LANGUAGE), has && { language: has, texts: ownTexts(repository, file.code) });
  const name = `${englishName(file.code)} (\`${file.code}\`)`;
  if (sent.needed > 0)
    return {
      says: [
        `This is ${name}, with ${sent.review.done.toLocaleString("en-CA")} of Safelight's own ${sent.review.total.toLocaleString("en-CA")} texts. A new language comes with Safelight from ${Math.round(rules.SHIPS_FROM * 100)}%, so **${count(sent.needed, "more text")}** to go. Until then, anyone can add the file to their own Safelight.`,
        ...leftOut(sent),
      ],
    };
  const extensions = Object.keys(file.extensions).length;
  const others =
    extensions > 0
      ? ["", `The file also has texts for ${count(extensions, "extension")}. Each extension keeps its texts in its own repository, so they aren't taken from here yet. They go on working in your own Safelight.`]
      : [];
  if (sent.texts.length === 0)
    return { says: [`This is ${name}, and nothing in it differs from what Safelight says now.`, ...leftOut(sent), ...others] };
  const language = listed(file, has, credit);
  return {
    taken: `This is ${name}: **${count(sent.texts.length, has ? "changed or added text" : "text")}**`,
    says: [...leftOut(sent), ...others],
    files: filesFor(repository, file, sent, language),
    pullRequest: (room) => pullRequest(file, sent, language, { credit, ...sender }, room),
  };
}

const LICENCE_MISSING = "Safelight can only take texts it may share under its licence.";

/** What to do about `issue`: the answer, and a pull request when its texts can go in. */
export async function planFor(issue, fetchText = download) {
  const answer = (...lines) => ({ comment: [MARKER, ...lines].join("\n") });
  try {
    const { corrections, file: attached, credit, licence, notes } = fieldsOf(issue.body);
    if (corrections && attached) throw new Unusable("There are corrections and a file. Leave one of them: **Corrections** or **Language file**.");
    const address = corrections ? null : attachmentIn(attached);
    if (!licence) throw new Unusable(`The box under **Licence** isn't ticked. ${LICENCE_MISSING}`);
    const file = address === null ? correctionsIn(corrections) : rules.parseLanguageFile(await fetchText(address));
    const { taken, says, files, pullRequest } = judged(CHECKOUT, file, {
      credit: creditOf(credit, issue.user.login),
      notes,
      from: `Sent in by @${issue.user.login} in #${issue.number}.`,
      issue: issue.number,
    });
    if (!files) return answer(`Thank you. ${says[0]}`, ...says.slice(1), ...again);
    return {
      ...answer(
        `Thank you. ${taken} in ${PULL_REQUEST}. Once a maintainer merges it, it comes with the next release, and this issue closes.`,
        ...says,
        "",
        "To send a newer translation, edit this issue. The pull request follows.",
      ),
      code: file.code,
      pullRequest: pullRequest(),
      files,
    };
  } catch (e) {
    if (e instanceof Unusable || e instanceof rules.LanguageFileError) return answer(`This translation can't go in yet: ${e.message}`, ...again);
    throw e;
  }
}

// ── A mail ───────────────────────────────────────────────────────────────────

/** What a mail holds. Each of `texts` is its text or the file it came with. */
export function mailed(texts, { credit = "", licensed = false } = {}) {
  const isFile = (text) => /^\uFEFF?\s*\{/.test(text);
  const files = texts.filter(isFile);
  const mails = texts.filter((text) => !isFile(text));
  if (files.length > 1 || mails.length > 1) throw new Unusable("One mail at a time: its text, its language file, or both.");
  const said = mails[0] === undefined ? { credit: "", licensed: false } : rules.readSentText(mails[0]);
  const file = files[0] === undefined ? correctionsIn(mails[0]) : rules.parseLanguageFile(files[0]);
  if (!licensed && !said.licensed)
    throw new Unusable(`${LICENCE_MISSING} The mail has to say: “${rules.LICENCE_SENTENCE}” Give its text too, or add --licence when it does.`);
  return { file, credit: creditOf(credit || said.credit, "") };
}

/** What becomes of a mail in `repository`, checked as the workflow's plans are. */
export function planForMail(repository, texts, options) {
  const { file, credit } = mailed(texts, options);
  const { taken, says, files, pullRequest } = judged(repository, file, { credit, from: "Sent in by email." });
  if (!files) throw new Unusable(says.join("\n"));
  checkedPlan({ comment: MARKER, code: file.code, files, pullRequest: pullRequest() });
  return { code: file.code, says: [taken, ...says].join("\n"), files, pullRequest };
}

/** The most GitHub takes of an address. */
const MAX_ADDRESS = 7500;

/** The page that opens a pull request for `branch` with its words filled in, and as
 *  much of the table as fits. */
export function compareLink(branch, pullRequest) {
  const link = (words) => `https://github.com/${REPO}/compare/main...${branch}?${new URLSearchParams({ expand: "1", ...words })}`;
  const links = [30_000, 4000, 2000, 1000, 0].map((room) => link(pullRequest(room)));
  return links.find((address) => address.length <= MAX_ADDRESS) ?? link({ title: pullRequest(0).title });
}

/** One commit of `files` on `base`, on a new branch. It is made in an index of its
 *  own, so what is checked out, staged or changed stays as it is. */
export function makeBranch(git, { base, code, files, title }) {
  const taken = git(["for-each-ref", "--format=%(refname)", "refs/heads/translation", "refs/remotes/origin/translation"]).toString();
  const name = (n) => `translation/mail-${code}${n > 1 ? `-${n}` : ""}`;
  let n = 1;
  while (taken.split("\n").some((ref) => ref.endsWith(`/${name(n)}`))) n++;
  const folder = mkdtempSync(join(tmpdir(), "safelight-translation-"));
  try {
    const index = { GIT_INDEX_FILE: join(folder, "index") };
    git(["read-tree", base], "", index);
    for (const [path, content] of Object.entries(files)) {
      const blob = git(["hash-object", "-w", "--stdin"], content).toString().trim();
      git(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`], "", index);
    }
    const tree = git(["write-tree"], "", index).toString().trim();
    const commit = git(["commit-tree", tree, "-p", base, "-F", "-"], `${title}\n`).toString().trim();
    git(["update-ref", `refs/heads/${name(n)}`, commit, ""]);
    return name(n);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** git in the repository at `folder`: no shell, so nothing in an argument is run. A
 *  git hook names its own repository in the environment, which would come before the
 *  folder, so none of git's variables are handed on. */
export function gitIn(folder) {
  const ours = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  return (args, input = "", env = {}) =>
    execFileSync("git", args, { cwd: folder, input, env: { ...ours, ...env }, maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "inherit"] });
}

function readSent(path) {
  if (statSync(path).size > rules.MAX_FILE_BYTES) throw new Unusable(TOO_LARGE);
  return decoded(readFileSync(path));
}

function mail(args) {
  const options = {};
  const paths = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--licence") options.licensed = true;
    else if (args[i] === "--credit") options.credit = args[++i];
    else paths.push(args[i]);
  }
  if (paths.length === 0) throw new Error("--mail <the mail's text or its file>…");
  const git = gitIn(ROOT);
  try {
    const texts = paths.map(readSent);
    git(["fetch", "--quiet", "origin", "main"]);
    const base = git(["rev-parse", "FETCH_HEAD"]).toString().trim();
    const plan = planForMail(atCommit(base, git), texts, options);
    const { title } = plan.pullRequest(0);
    const branch = makeBranch(git, { base, code: plan.code, files: plan.files, title });
    console.log(
      `${plan.says}\n\nThe branch ${branch} is ready. Read it, push it, and open its pull request:\n\n  git diff origin/main...${branch}\n  git push origin ${branch}\n  ${compareLink(branch, plan.pullRequest)}`,
    );
  } catch (e) {
    if (!(e instanceof Unusable || e instanceof rules.LanguageFileError)) throw e;
    console.error(`This translation can't go in yet: ${e.message}`);
    process.exitCode = 1;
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
  const [mode, path, ...more] = process.argv.slice(2);
  if (mode === "--check") await check(path);
  else if (mode === "--send") await send(path);
  else if (mode === "--mail") mail([path, ...more].filter((arg) => arg !== undefined));
  else if (mode === "--write-form") writeForm();
  else throw new Error("--check <plan>, --send <plan>, --mail <file>… or --write-form");
}
