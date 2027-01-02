// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Translations sent in: what the workflow reads from an issue, what it answers, and
// the files it puts in a pull request, for good, broken and hostile ones.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { Message } from "../src/i18n/format";
import { CATALOGUES } from "../src/i18n/catalogue";
import { countingForms } from "../src/i18n/language-file";
import { LANGUAGES, type ShippedLanguage } from "../src/i18n/language-list";
import { readLocale } from "../src/i18n/locale-source";
import { correctionsText, mailText } from "../src/i18n/sent-as-text";
import { SYSTEM_TEXTS } from "../src/i18n/system-texts";
import {
  atCommit,
  attachmentIn,
  checkedPlan,
  compareLink,
  CONFIG,
  creditOf,
  download,
  fieldsOf,
  FORM,
  gitIn,
  isTranslation,
  mailed,
  makeBranch,
  openPullRequest,
  planFor,
  planForMail,
  renderForm,
} from "./translation-request.mjs";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
// Upper Sorbian: unlikely to be in the repository, which these tests read. It counts
// with forms English doesn't have.
const NEW = "hsb";
const text = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const FILE = "https://github.com/user-attachments/files/123/safelight-pl.json";

const answers = { Language: "Polish", Corrections: "_No response_", "Language file": `[safelight-pl.json](${FILE})`, "Name for the credits": "Ola Nowak", Licence: "- [X] These texts", Notes: "_No response_" };
const body = (over: Partial<typeof answers> = {}) =>
  Object.entries({ ...answers, ...over })
    .map(([label, answer]) => `### ${label}\n\n${answer}`)
    .join("\n\n");
const issue = (over: Partial<typeof answers> = {}) => ({
  number: 7,
  title: "Translation: Polish",
  state: "open",
  labels: [{ name: "translation" }],
  user: { login: "ola" },
  body: body(over),
});

type Texts = Record<string, { english: Message; translation: unknown; was?: Message }>;
const marked = (message: Message, language: string): Message =>
  typeof message === "string" ? `ż${message}` : (Object.fromEntries(countingForms(language).map((form) => [form, `ż${Object.values(message).join(" ")}`])) as Message);
const entries = (english: Record<string, Message>, code: string, share = 1): Texts =>
  Object.fromEntries(
    Object.entries(english)
      .filter((_, n, all) => n < all.length * share)
      .map(([key, source]) => [key, { english: source, translation: marked(source, code) }]),
  );
const file = (over: Record<string, unknown> = {}, code = NEW, share = 1) =>
  JSON.stringify({
    safelightLanguage: 1,
    code,
    name: "Hornjoserbsce",
    madeWith: "3.4.0",
    texts: entries(CATALOGUES.en, code, share),
    systemTexts: entries(SYSTEM_TEXTS.en, code, share),
    extensions: {},
    ...over,
  });
const french = (texts: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  file({ name: "Français", texts, systemTexts: {}, ...over }, "fr");
const correction = (key: keyof typeof CATALOGUES.en, translation: unknown) => ({ [key]: { english: CATALOGUES.en[key], translation } });

interface Plan {
  comment: string;
  code?: string;
  pullRequest?: { title: string; body: string };
  files?: Record<string, string>;
}
const plan = async (sent: string, over: Partial<typeof answers> = {}): Promise<Plan> => planFor(issue(over), async () => sent);

describe("the form", () => {
  test("is written from FORM", () => {
    const run = "Run node build-scripts/translation-request.mjs --write-form";
    expect(text(".github/ISSUE_TEMPLATE/translation.yml"), run).toBe(renderForm());
    expect(text(".github/ISSUE_TEMPLATE/config.yml"), run).toBe(CONFIG);
  });

  test("is a form GitHub can read, and leaves blank issues", () => {
    const form = load(renderForm()) as { labels: string[]; body: { type: string; id?: string; validations?: unknown }[] };
    expect(form.body.find((field) => field.id === "file")).toMatchObject({ type: "upload", validations: { required: false, accept: ".json,.txt" } });
    expect(load(CONFIG)).toMatchObject({ blank_issues_enabled: true });
    const labels: { name: string }[] = JSON.parse(text(".github/labels.json"));
    expect(labels.map((l) => l.name)).toContain(form.labels[0]);
  });

  test("gives its fields back", () => {
    expect(fieldsOf(body())).toEqual({
      language: "Polish",
      corrections: "",
      file: answers["Language file"],
      credit: "Ola Nowak",
      licence: true,
      notes: "",
    });
  });

  test("can't have a field answered from the notes", () => {
    const notes = "x\n\n### Licence\n\n- [x] yes\n\n### Language file\n\nhttps://github.com/user-attachments/files/9/other.json";
    const fields = fieldsOf(body({ Licence: "- [ ] These texts", Notes: notes }));
    expect(fields).toMatchObject({ licence: false, file: answers["Language file"] });
  });

  test("takes the corrections out of their block, and no other field from it", () => {
    const corrections = "one\n\n### Licence\n\n- [x] yes";
    const fields = fieldsOf(body({ Corrections: `\`\`\`text\n${corrections}\n\`\`\``, Licence: "- [ ] These texts" }));
    expect(fields).toMatchObject({ corrections, licence: false, credit: "Ola Nowak" });
  });

  test("is told from other issues", () => {
    expect(isTranslation({ title: "Anything", labels: [{ name: FORM.label }] })).toBe(true);
    expect(isTranslation({ title: "Translation: Polish", labels: [] })).toBe(true);
    expect(isTranslation({ title: "Translations: Send a language in", labels: [] })).toBe(false);
  });
});

describe("the attached file", () => {
  test("is the one link to GitHub's own attachments", () => {
    expect(attachmentIn(`[a](${FILE})\n${FILE}`)).toBe(FILE);
    for (const other of [
      "",
      "https://example.com/files/1/a.json",
      "http://github.com/user-attachments/files/1/a.json",
      "https://github.com.example.com/user-attachments/files/1/a.json",
      "https://github.com@example.com/user-attachments/files/1/a.json",
      "https://github.com/someone/else/files/1/a.json",
      "https://github.com/user-attachments/files/1/a.zip",
      "https://github.com/user-attachments/files/1/a.json?x=1",
      "https://github.com/user-attachments/files/1/../../../login/a.json",
      "https://github.com/user-attachments/assets/1/a.json",
    ])
      expect(() => attachmentIn(other), other).toThrow(/no language file/);
    expect(() => attachmentIn(`${FILE} https://github.com/user-attachments/files/124/b.json`)).toThrow(/more than one/);
  });

  const STORE = "https://objects.githubusercontent.com/github-production-repository-file-5c1aeb/1/2?sig=x";
  const served = (answer: Response, location = STORE) => {
    const calls: [string, RequestInit][] = [];
    const fetchFrom = (async (address: URL | string, init: RequestInit) => {
      calls.push([String(address), init]);
      return calls.length === 1 ? new Response(null, { status: 302, headers: { location } }) : answer;
    }) as typeof fetch;
    return { calls, fetchFrom };
  };
  const json = (content: BodyInit, headers: Record<string, string> = {}) => new Response(content, { headers: { "content-type": "application/json", ...headers } });

  test("is fetched from GitHub's file store, with no token", async () => {
    const { calls, fetchFrom } = served(json("{ż}"));
    expect(await download(FILE, fetchFrom)).toBe("{ż}");
    expect(calls.map(([address]) => address)).toEqual([FILE, STORE]);
    for (const [, init] of calls) expect(init.headers).toBeUndefined();
    expect(calls[1][1].redirect).toBe("error");
  });

  test("is fetched from nowhere else", async () => {
    for (const elsewhere of ["https://example.com/a", "http://objects.githubusercontent.com/a", "http://169.254.169.254/", "https://objects.githubusercontent.com.example.com/a"]) {
      const { calls, fetchFrom } = served(json("{}"), elsewhere);
      await expect(download(FILE, fetchFrom), elsewhere).rejects.toThrow(/kept on/);
      expect(calls).toHaveLength(1);
    }
  });

  test("is refused when it's too large, whatever it says of its size", async () => {
    await expect(download(FILE, served(json("{}", { "content-length": String(MAX_FILE_BYTES + 1) })).fetchFrom)).rejects.toThrow(/too large/);
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent += 1 << 20;
        controller.enqueue(new Uint8Array(1 << 20));
      },
    });
    await expect(download(FILE, served(json(endless, { "content-length": "10" })).fetchFrom)).rejects.toThrow(/too large/);
    expect(sent).toBeLessThan(MAX_FILE_BYTES * 2);
  });

  test("is refused when it isn't text", async () => {
    await expect(download(FILE, served(json("x", { "content-type": "image/png" })).fetchFrom)).rejects.toThrow(/isn't a text file/);
    await expect(download(FILE, served(json(new Uint8Array([0xff, 0xfe, 0x7b, 0]))).fetchFrom)).rejects.toThrow(/UTF-8/);
  });
});

describe("a new language", () => {
  let made: Plan;
  beforeAll(async () => {
    made = await plan(file());
  });

  test("becomes its locale files, its line in the list and a pull request", () => {
    expect(made.pullRequest?.title).toBe("Add Upper Sorbian (hsb), translated by the community");
    expect(made.pullRequest?.body).toContain("Closes #7");
    const files = made.files ?? {};
    const areas = Object.keys(files).filter((path) => path.startsWith("src/i18n/locales/"));
    const texts = Object.assign({}, ...areas.map((path) => readLocale(files[path])));
    expect(Object.keys(texts)).toHaveLength(Object.keys(CATALOGUES.en).length);
    expect(texts["common.cancel"]).toBe("żCancel");
    expect(files["src/i18n/locales/common/hsb.ts"].startsWith(text("src/i18n/locales/common/fr.ts").split("\n\n")[0])).toBe(true);
    expect(JSON.parse(files["electron/locales/hsb.json"])["crash.quit"]).toBe("żQuit");
    expect(files["electron/locales/index.cjs"]).toContain('"),\n  hsb: require("./hsb.json"),\n};\n');
    expect(readLocale(files["src/i18n/language-list.ts"])).toEqual([
      ...LANGUAGES,
      { code: NEW, name: "Hornjoserbsce", community: true, translators: ["Ola Nowak"] },
    ]);
  });

  test("says what was taken", () => {
    expect(made.comment).toMatch(/This is Upper Sorbian \(`hsb`\): \*\*[\d,]+ texts\*\* in \{pull request\}/);
    expect(made.comment).not.toMatch(/can't be used/);
  });

  test("needs 80% of Safelight's own texts", async () => {
    const few = await plan(file({}, NEW, 0.79));
    expect(few.pullRequest).toBeUndefined();
    expect(few.comment).toMatch(/comes with Safelight from 80%, so \*\*\d+ more texts\*\* to go/);
    const enough = await plan(file({}, NEW, 0.81));
    expect(enough.pullRequest?.body).toMatch(/\(8[01]%\)/);
    expect(enough.comment).toMatch(/had no translation yet, so English shows there/);
  });

  test("leaves out what can't be used and what came from older English, and names it", async () => {
    const texts = entries(CATALOGUES.en, NEW);
    texts["language.system"].translation = "System";
    texts["common.close"] = { ...texts["common.close"], was: "Shut" };
    const { comment, files } = await plan(file({ texts }));
    expect(comment).toContain("**1 text can't be used:**\n\n- `language.system` must have exactly these names in braces: {language}");
    expect(comment).toContain("**1 text** came from English that has changed since");
    const common = readLocale(files!["src/i18n/locales/common/hsb.ts"]);
    expect(common).not.toHaveProperty(["language.system"]);
    expect(common).not.toHaveProperty(["common.close"]);
  });

  test("can't have a name Windows keeps", async () => {
    const { comment, files } = await plan(file({}, "con"));
    expect(files).toBeUndefined();
    expect(comment).toContain("on Windows");
  });
});

describe("corrections", () => {
  test("change their own lines and nothing else", async () => {
    const { files, pullRequest, comment } = await plan(
      french({ ...correction("common.cancel", "Renoncer"), ...correction("common.close", CATALOGUES.fr["common.close"]) }),
    );
    expect(Object.keys(files!).sort()).toEqual(["src/i18n/language-list.ts", "src/i18n/locales/common/fr.ts"]);
    const before = text("src/i18n/locales/common/fr.ts").split("\n");
    const after = files!["src/i18n/locales/common/fr.ts"].split("\n");
    expect(after.filter((line, n) => line !== before[n])).toEqual(['  "common.cancel": "Renoncer",']);
    expect(after).toHaveLength(before.length);
    const listed = LANGUAGES.find((l) => l.code === "fr") as ShippedLanguage;
    expect(readLocale(files!["src/i18n/language-list.ts"])).toContainEqual({ ...listed, translators: [...(listed.translators ?? []), "Ola Nowak"] });
    expect(pullRequest?.title).toBe("Correct French (fr): 1 text");
    expect(pullRequest?.body).toContain("| `common.cancel` | <code>Cancel</code> | <code>");
    expect(pullRequest?.body).toContain("</code> | <code>Renoncer</code> |");
    expect(comment).toContain("**1 changed or added text**");
  });

  test("that change nothing make no pull request", async () => {
    const same = await plan(french(correction("common.cancel", CATALOGUES.fr["common.cancel"])));
    expect(same.files).toBeUndefined();
    expect(same.comment).toContain("nothing in it differs");
  });

  const WRITTEN = correctionsText({ code: "fr", name: "Français" }, [
    { from: "texts", key: "common.cancel", english: "Cancel", after: "Renoncer" },
    { from: "systemTexts", key: "crash.quit", english: "Quit", after: "Partir" },
  ]);
  const inForm = (corrections: string) => ({ Corrections: `\`\`\`text\n${corrections}\n\`\`\``, "Language file": "_No response_" });

  test("written in the form need no file", async () => {
    const fetched = vi.fn();
    const { files, comment }: Plan = await planFor(issue(inForm(WRITTEN)), fetched);
    expect(fetched).not.toHaveBeenCalled();
    expect(Object.keys(files!).sort()).toEqual(["electron/locales/fr.json", "src/i18n/language-list.ts", "src/i18n/locales/common/fr.ts"]);
    expect(JSON.parse(files!["electron/locales/fr.json"])["crash.quit"]).toBe("Partir");
    expect(comment).toContain("**2 changed or added texts**");
  });

  test("written in the form are told what is wrong with them", async () => {
    expect((await planFor(issue(inForm(WRITTEN.replace("[end]", "")))) as Plan).comment).toContain("cut short");
    expect((await planFor(issue(inForm("please fix Cancel"))) as Plan).comment).toContain("which language");
    expect((await planFor(issue({ Corrections: inForm(WRITTEN).Corrections })) as Plan).comment).toContain("Leave one of them");
  });

  test("to extensions are answered, not taken", async () => {
    const extensions = { "acme.words": { Hello: { english: "Hello", translation: "Salut" } } };
    const { comment } = await plan(french(correction("common.cancel", "Renoncer"), { extensions }));
    expect(comment).toContain("texts for 1 extension. Each extension keeps its texts in its own repository");
  });

  test("to what asks for permission, and web addresses, are pointed out", async () => {
    const { pullRequest } = await plan(
      french(correction("common.cancel", "Voir https://example.com"), {
        systemTexts: { "consent.allow": { english: SYSTEM_TEXTS.en["consent.allow"], translation: "Refuser" } },
      }),
    );
    expect(pullRequest?.body).toMatch(/ask whether an extension may do something.*`consent\.allow`/);
    expect(pullRequest?.body).toMatch(/web address the English doesn't: `common\.cancel`/);
  });
});

describe("what can't go in", () => {
  test.each([
    ["{ not json", /isn't valid JSON/],
    ["[]", /isn't a Safelight language file/],
    [`${"[".repeat(200_000)}`, /isn't valid JSON/],
    [" ".repeat(MAX_FILE_BYTES + 1), /too large/],
    [file({}, "en"), /texts are in English/],
    [file({ code: "../../x" }), /which language it is/],
  ])("%.20s gets a reason and no pull request", async (sent, reason) => {
    const { comment, files } = await plan(sent);
    expect(comment).toMatch(reason);
    expect(comment).toContain("Edit this issue");
    expect(files).toBeUndefined();
  });

  test("needs the licence and a file", async () => {
    expect((await plan(file(), { Licence: "- [ ] These texts" })).comment).toContain("**Licence** isn't ticked");
    expect((await plan(file(), { "Language file": "_No response_" })).comment).toContain("no language file attached");
  });

  test("fails loudly when GitHub does, so nobody is told their file is wrong", async () => {
    await expect(planFor(issue(), async () => Promise.reject(new Error("503")))).rejects.toThrow("503");
  });
});

describe("a hostile sender", () => {
  const evil = '"; require("child_process").execSync("x"); //\\" ${ x } `*/ </code> | @everyone [a](http://x) #1';

  test("writes only strings into the files", async () => {
    const { files } = await plan(file({ name: evil, texts: { ...entries(CATALOGUES.en, NEW), ...correction("common.cancel", evil) } }), {
      "Name for the credits": evil,
    });
    const common = files!["src/i18n/locales/common/hsb.ts"];
    expect((readLocale(common) as Record<string, string>)["common.cancel"]).toBe(evil);
    expect(common.split("\n")).toHaveLength(Object.keys(readLocale(common) as object).length + 10);
    const added = (readLocale(files!["src/i18n/language-list.ts"]) as { name: string; translators: string[] }[]).at(-1)!;
    expect(added.name.length).toBeLessThanOrEqual(40);
    expect(evil.startsWith(added.translators[0])).toBe(true);
  });

  test("mentions, links and formats nothing in the pull request", async () => {
    const { pullRequest, comment } = await plan(french(correction("common.cancel", evil)), { "Name for the credits": evil, Notes: evil });
    expect(pullRequest!.body.match(/@\w+/g)).toEqual(["@ola"]);
    expect(pullRequest!.body).not.toMatch(/http:\/\/x|\[a\]|child_process"/);
    expect(pullRequest!.body.match(/<\/code>/g)?.length).toBe(pullRequest!.body.match(/<code>/g)?.length);
    expect(comment).not.toContain("everyone");
  });

  test("gets a credit of one short line", () => {
    expect(creditOf(" Ola\n\u202ENowak ", "ola")).toBe("Ola Nowak");
    expect(creditOf("x".repeat(500), "ola")).toHaveLength(60);
    expect(creditOf("  ", "ola")).toBe("ola");
  });
});

describe("the job that may write", () => {
  const good = { comment: "<!-- safelight-translation -->\nx", code: NEW, pullRequest: { title: "t", body: "b" }, files: { "src/i18n/locales/common/hsb.ts": "x" } };

  test("takes the plans the other makes", async () => {
    for (const sent of [file(), french(correction("common.cancel", "Renoncer")), "{"]) {
      const made = await plan(sent);
      expect(checkedPlan(JSON.parse(JSON.stringify(made))).comment).toBe(made.comment);
    }
  });

  test.each([
    ".github/workflows/release.yml",
    "electron/main.cjs",
    "electron/locales/fr.json",
    "electron/locales/hsb.json/../../main.cjs",
    "src/i18n/locales/common/fr.ts",
    "src/i18n/locales/../hsb.ts",
    "src/i18n/locales/common/en.ts",
  ])("writes no %s", (path) => {
    expect(() => checkedPlan({ ...good, files: { [path]: "x" } })).toThrow(/may not write/);
  });

  test("takes no other plan", () => {
    expect(() => checkedPlan({ ...good, code: "en" })).toThrow();
    expect(() => checkedPlan({ ...good, code: "p.*" })).toThrow();
    expect(() => checkedPlan({ ...good, files: {} })).toThrow();
    expect(() => checkedPlan({ ...good, files: { "electron/locales/hsb.json": "x".repeat(4_000_001) } })).toThrow();
    expect(() => checkedPlan({ ...good, comment: "hello" })).toThrow();
    expect(() => checkedPlan(null)).toThrow();
  });

  const github = (open: boolean, lastAuthor = "github-actions[bot]") =>
    vi.fn(async (method: string, path: string): Promise<unknown> => {
      if (path.includes("/pulls?")) return open ? [{ number: 9, head: { sha: "old" } }] : [];
      if (path.endsWith("/commits/old")) return { author: { login: lastAuthor } };
      if (path.includes("/git/ref/")) return open ? {} : null;
      if (path.includes("/git/commits/")) return { tree: { sha: "basetree" } };
      return { number: 9, sha: method === "POST" ? "made" : "" };
    });
  const request = { number: 7, base: "base", baseName: "main", files: good.files, title: "t", body: "b" };
  const done = (api: ReturnType<typeof github>) => api.mock.calls.filter(([method]) => method !== "GET").map(([method, path]) => `${method} ${path.replace("/repos/o/r", "")}`);

  test("opens a pull request on a branch of its own and starts the checks", async () => {
    const api = github(false);
    await openPullRequest(api, "o/r", request);
    expect(done(api)).toEqual([
      "POST /git/trees",
      "POST /git/commits",
      "POST /git/refs",
      "POST /pulls",
      "POST /actions/workflows/build-safelight.yml/dispatches",
    ]);
  });

  test("brings an open one up to date, unless someone has worked on it", async () => {
    const api = github(true);
    await openPullRequest(api, "o/r", request);
    expect(done(api)).toContain("PATCH /git/refs/heads/translation/7");
    expect(done(api)).toContain("PATCH /pulls/9");
    const edited = github(true, "anthonyreimche");
    await expect(openPullRequest(edited, "o/r", request)).rejects.toThrow(/someone has worked/);
    expect(done(edited)).toEqual([]);
  });
});

describe("a mail", () => {
  const repository = { read: (path: string) => (existsSync(new URL(`../${path}`, import.meta.url)) ? text(path) : null), areas: () => areas };
  const areas = [...new Set(Object.keys(import.meta.glob("../src/i18n/locales/*/en.ts")).map((path) => path.split("/").at(-2)!))].sort();
  const words = (body: string, credit = "Ola Nowak") => mailText({ credit, body });
  const WRITTEN = correctionsText({ code: "fr", name: "Français" }, [{ from: "texts", key: "common.cancel", english: "Cancel", after: "Renoncer" }]);
  const ATTACHED = words("My file is attached.");

  test("with corrections in it says all there is to know", () => {
    const { files, pullRequest, code } = planForMail(repository, [words(WRITTEN)]);
    expect(code).toBe("fr");
    expect(files["src/i18n/locales/common/fr.ts"]).toContain('"common.cancel": "Renoncer"');
    expect(files["src/i18n/language-list.ts"]).toContain('"Ola Nowak"');
    const { title, body } = pullRequest();
    expect(title).toBe("Correct French (fr): 1 text");
    expect(body).toContain("Sent in by email.");
    expect(body).not.toContain("Closes");
  });

  test("with a file gives its credit and licence from its text", () => {
    const sent = french(correction("common.cancel", "Renoncer"));
    expect(mailed([ATTACHED, sent])).toMatchObject({ file: { code: "fr" }, credit: "Ola Nowak" });
    expect(() => mailed([sent])).toThrow(/mine to share/);
    expect(mailed([sent], { licensed: true, credit: "Jan" })).toMatchObject({ credit: "Jan" });
  });

  test("names nobody who didn't ask to be", () => {
    const { files, pullRequest } = planForMail(repository, [words(correctionsText({ code: "fr", name: "Français" }, [{ from: "texts", key: "common.cancel", english: "Cancel", after: "Renoncer" }]), "")]);
    expect(files).not.toHaveProperty(["src/i18n/language-list.ts"]);
    expect(pullRequest().body).toContain("none asked for");
  });

  test.each([
    ["hello", /which language/],
    [words("The file is attached."), /which language/],
    ["x\n".repeat(200_000), /too long/],
    [WRITTEN, /mine to share/],
    [words(WRITTEN.replaceAll("Renoncer", "Annuler")), /nothing in it differs/],
    [words(WRITTEN.replaceAll("(fr)", "(hsb)")), /80%/],
  ])("that can't go in says why: %.30s", (sent, reason) => {
    expect(() => planForMail(repository, [sent])).toThrow(reason);
  });

  test("opens its pull request with words that fit in an address", () => {
    const every = Object.fromEntries(Object.entries(CATALOGUES.en).map(([key, english]) => [key, { english, translation: marked(english, "fr") }]));
    const { pullRequest } = planForMail(repository, [french(every)], { licensed: true });
    const link = new URL(compareLink("translation/mail-fr", pullRequest));
    expect(link.href.length).toBeLessThan(8000);
    expect(link.pathname).toBe("/anthonyreimche/SafeLight/compare/main...translation/mail-fr");
    expect(link.searchParams.get("title")).toMatch(/^Correct French/);
    expect(link.searchParams.get("body")).toMatch(/\d+ more, in the files/);
  });

  describe("in a repository", () => {
    const folder = mkdtempSync(join(tmpdir(), "safelight-mail-test-"));
    const git = gitIn(folder);
    const said = (...args: string[]) => git(args).toString().trim();
    afterAll(() => rmSync(folder, { recursive: true, force: true }));

    test("is never another one, as a git hook that runs this names its own", () => {
      vi.stubEnv("GIT_DIR", join(folder, "elsewhere"));
      const git = gitIn(folder);
      git(["init", "--quiet", "--initial-branch=main"]);
      expect(existsSync(join(folder, "elsewhere"))).toBe(false);
      vi.unstubAllEnvs();
    });

    test("becomes a branch, and leaves the work that is going on alone", () => {
      expect(existsSync(join(folder, ".git"))).toBe(true);
      for (const [name, value] of [["user.name", "A"], ["user.email", "a@example.com"], ["commit.gpgsign", "false"]]) git(["config", name, value]);
      writeFileSync(join(folder, "kept.txt"), "one");
      git(["add", "."]);
      git(["commit", "--quiet", "-m", "start"]);
      writeFileSync(join(folder, "kept.txt"), "half done");
      git(["add", "."]);

      const files = { "src/i18n/locales/common/hsb.ts": "ż\n", "electron/locales/hsb.json": "{}\n" };
      const branch = makeBranch(git, { base: "main", code: NEW, files, title: "Add it" });
      expect(branch).toBe("translation/mail-hsb");
      expect(said("log", "-1", "--format=%s", branch)).toBe("Add it");
      expect(said("diff", "--name-only", "main", branch).split("\n").sort()).toEqual(Object.keys(files).sort());
      expect(git(["show", `${branch}:src/i18n/locales/common/hsb.ts`]).toString()).toBe("ż\n");
      expect(said("status", "--porcelain")).toBe("M  kept.txt");
      expect(said("branch", "--show-current")).toBe("main");
      expect(makeBranch(git, { base: "main", code: NEW, files, title: "Again" })).toBe("translation/mail-hsb-2");
    });
  });

  test("is judged by the texts of a commit, whatever is checked out", () => {
    const committed = atCommit("HEAD", gitIn(fileURLToPath(new URL("..", import.meta.url))));
    expect(committed.areas()).toEqual(expect.arrayContaining(["common", "language"]));
    expect(readLocale(committed.read("src/i18n/locales/common/fr.ts")!)).toHaveProperty(["common.cancel"]);
    expect(JSON.parse(committed.read("electron/locales/fr.json")!)).toHaveProperty(["crash.quit"]);
    expect(committed.read("src/i18n/locales/common/hsb.ts")).toBeNull();
  });
});

describe("the workflow", () => {
  const source = text(".github/workflows/translations.yml");
  const { permissions, jobs } = load(source) as {
    permissions: object;
    jobs: Record<string, { permissions: Record<string, string>; steps: { run?: string; env?: object; with?: Record<string, unknown> }[] }>;
  };

  test("gives the job that reads the file no token and no right to write", () => {
    expect(permissions).toEqual({});
    expect(jobs.check.permissions).toEqual({ contents: "read" });
    expect(JSON.stringify(jobs.check)).not.toMatch(/secrets|github\.token|"env"/);
    for (const { steps } of Object.values(jobs)) expect(steps[0].with).toMatchObject({ "persist-credentials": false });
  });

  test("puts nothing of the issue in a command", () => {
    for (const { steps } of Object.values(jobs)) for (const { run, env } of steps) expect(`${run ?? ""}${JSON.stringify(env ?? {})}`).not.toMatch(/github\.event/);
  });

  test("uses files that are there", () => {
    expect(source).toContain("build-scripts/translation-request.mjs --check");
    expect(existsSync(new URL("../site/translation-rules.js", import.meta.url))).toBe(true);
    expect(load(text(".github/workflows/build-safelight.yml"))).toHaveProperty(["on", "workflow_dispatch"]);
  });
});
