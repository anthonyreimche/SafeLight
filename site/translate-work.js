// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the Translate page (translate.js) works with: Safelight's texts, as they are
// in its repository now, someone's own translations of them, and the two ways to send
// those in. A translation is kept in the shape of a language file, and every text is
// judged by the rules the app and the translations workflow use (translation-rules.js).

(function (root) {
  "use strict";

  const rules = root.SafelightTranslationRules;
  const REPO = "anthonyreimche/SafeLight";
  const SOURCES = `https://raw.githubusercontent.com/${REPO}/main/`;
  const MAIL_ADDRESS = "anthonyreimche@gmail.com";

  /** The parts of Safelight, in the order someone meets them. The names before the
   *  last are the folders of src/i18n/locales. */
  const PARTS = [
    ["welcome", "Welcome screen"],
    ["common", "Common words"],
    ["shell", "Main window"],
    ["photos", "Photos and Library"],
    ["develop", "Develop"],
    ["controls", "Editing controls"],
    ["dock", "Panels"],
    ["export", "Export"],
    ["naming", "File names"],
    ["project", "Projects and folders"],
    ["workspace", "Workspaces"],
    ["actions", "Commands"],
    ["palette", "Command palette"],
    ["shortcuts", "Shortcuts"],
    ["preferences", "Preferences"],
    ["prefs-interface", "Preferences: Interface"],
    ["settings", "Preferences: Look"],
    ["prefs-library", "Preferences: Library"],
    ["prefs-more", "Preferences: More"],
    ["language", "Languages"],
    ["store", "Extensions window"],
    ["extensions", "Extensions: messages"],
    ["kit", "Extensions: controls"],
    ["dialogs", "Questions and reports"],
    ["notices", "Notices"],
    ["system", "System windows"],
  ];

  const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
  const isText = (message) => typeof message === "string";
  /** A half of a character pair, which no address can hold, as the sign for it. */
  const wellFormed = (text) => text.replace(/[\uD800-\uDFFF]/gu, "\uFFFD");
  /** `text` for searching: no capitals, no accents. */
  const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  // ── Languages ──────────────────────────────────────────────────────────────

  const namesIn = (code, fallback) => new Intl.DisplayNames([code], { type: "language", fallback });
  /** The language's name in English. */
  function englishName(code) {
    try {
      return namesIn("en-CA", "code").of(code) ?? code;
    } catch {
      return code;
    }
  }

  const languageOf = (code) => ({ code, name: rules.ownName(code), english: englishName(code) });
  const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
  let everyCode = null;

  /** The languages to pick from: those Safelight has, then others by name. */
  function pickable(shipped) {
    const has = shipped
      .filter(({ code }) => code !== rules.SOURCE_LANGUAGE)
      .map((language) => ({ ...languageOf(language.code), name: language.name, by: translatedBy(language) }));
    const others = rules.OTHER_LANGUAGES.filter((code) => !has.some((language) => language.code === code)).map(languageOf);
    return { has, others: others.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  /** Who translated a language Safelight comes with. */
  function translatedBy({ community, translators = [] }) {
    if (translators.length === 0) return "";
    return `${community ? "Translated by the community:" : "Corrected by"} ${new Intl.ListFormat("en-CA").format(translators)}`;
  }

  const matches = (query) => {
    const wanted = fold(query.trim());
    return ({ code, name, english }) => fold(name).includes(wanted) || fold(english).includes(wanted) || code.toLowerCase() === wanted;
  };

  /** Languages outside the list: every one the browser knows, or `query` as a code. */
  function rarer(query, { has, others }) {
    const names = namesIn("en", "none");
    everyCode ??= LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)])).flatMap((code) => {
      const english = names.of(code);
      return english ? [{ code, english }] : [];
    });
    const listed = new Set([rules.SOURCE_LANGUAGE, ...[...has, ...others].map(({ code }) => code)]);
    const wanted = fold(query.trim());
    const found = everyCode
      .filter(({ code, english }) => fold(english).includes(wanted) || code === wanted)
      .map(({ code }) => rules.canonicalTag(code))
      .filter((code) => code && !listed.has(code));
    const code = rules.canonicalTag(query.trim());
    if (found.length === 0 && code && !listed.has(code)) found.push(code);
    return [...new Set([...found.filter((one) => one === code), ...found])].slice(0, 30).map(languageOf);
  }

  // ── Safelight's texts ──────────────────────────────────────────────────────

  /** A file of the repository, or null when there is none. */
  async function source(path) {
    const answer = await root.fetch(SOURCES + path);
    if (answer.status === 404) return null;
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.text();
  }

  const shippedLanguages = async () => rules.readLocale((await source("src/i18n/language-list.ts")) ?? "[]");

  /** Safelight's texts in `code`, by part. */
  async function partsIn(code) {
    const paths = [...rules.AREAS.map((area) => [area, `src/i18n/locales/${area}/${code}.ts`]), ["system", `electron/locales/${code}.json`]];
    return Object.fromEntries(
      await Promise.all(
        paths.map(async ([part, path]) => {
          const text = await source(path);
          if (text === null && code === rules.SOURCE_LANGUAGE) throw new Error(`${path} is missing`);
          return [part, rules.readLocale(text ?? "{}")];
        }),
      ),
    );
  }

  const ownTexts = ({ system, ...areas }) => ({ texts: Object.assign({}, ...Object.values(areas)), systemTexts: system });

  /** Everything there is to translate into `code`, in the order of PARTS. Texts that
   *  are only a space between two sentences are counted, not shown. */
  async function load(code) {
    const language = (await shippedLanguages()).find((shipped) => shipped.code === code);
    const [english, has, app] = await Promise.all([partsIn(rules.SOURCE_LANGUAGE), language ? partsIn(code) : {}, source("package.json")]);
    const all = PARTS.flatMap(([part]) =>
      Object.entries(english[part] ?? {}).map(([key, message]) => ({
        key,
        part,
        from: part === "system" ? "systemTexts" : "texts",
        english: message,
        shipped: own(has[part] ?? {}, key),
      })),
    );
    return {
      code,
      language,
      texts: all.filter(({ english }) => !isText(english) || english.trim() !== ""),
      total: all.length,
      version: JSON.parse(app).version,
      english: ownTexts(english),
      has: language && { language, texts: ownTexts(has) },
    };
  }

  // ── Someone's work ─────────────────────────────────────────────────────────

  const newWork = (code, name) => ({ code, name: name ?? rules.ownName(code), madeWith: null, credit: "", texts: {}, systemTexts: {}, extensions: {} });

  const entryOf = (text, work) => own(work[text.from], text.key);

  const FORM = /^(?:zero|one|two|few|many|other|=\d{1,6})$/;
  /** What of `translation` the page has boxes for, or null. */
  function filledIn(translation) {
    if (isText(translation)) return translation.trim() === "" ? null : wellFormed(translation);
    if (typeof translation !== "object" || translation === null) return null;
    const forms = Object.entries(translation).filter(([form, text]) => FORM.test(form) && isText(text) && text.trim() !== "");
    return forms.length === 0 || forms.length > 12 ? null : Object.fromEntries(forms.map(([form, text]) => [form, wellFormed(text)]));
  }

  /** The boxes for a text, one for each form the language counts with, or the only
   *  one, whose form is null. */
  function boxesOf(text, work) {
    const now = entryOf(text, work)?.translation ?? text.shipped;
    const template = rules.languageTemplate(text.english, work.code);
    if (isText(now) || (now === undefined && isText(template))) return [{ form: null, value: now ?? "" }];
    const forms = new Set([...(isText(template) ? [] : Object.keys(template)), ...Object.keys(now ?? {})]);
    return [...forms].map((form) => ({ form, value: own(now ?? {}, form) ?? "" }));
  }

  /** Put what stands in a text's boxes in `work`. What says nothing new isn't kept. */
  function write(text, work, boxes) {
    const translation = filledIn(boxes[0].form === null ? boxes[0].value : Object.fromEntries(boxes.map(({ form, value }) => [form, value])));
    if (translation === null || (text.shipped !== undefined && rules.sameMessage(translation, text.shipped))) delete work[text.from][text.key];
    else work[text.from][text.key] = { english: text.english, translation };
  }

  /** How a text stands: done, missing, changed (its English has) or refused. */
  function stateOf(text, work) {
    const entry = entryOf(text, work);
    if (!entry) return { state: text.shipped === undefined ? "missing" : "done" };
    const reviewed = rules.reviewText(text.english, entry, work.code);
    return text.from === "systemTexts" && typeof reviewed.message === "object" ? { state: "refused", problem: { kind: "shape" } } : reviewed;
  }

  /** Say that a text translated from earlier English still fits today's. */
  function confirm(text, work) {
    const { translation } = entryOf(text, work);
    work[text.from][text.key] = { english: text.english, translation };
  }

  /** Put a language file's texts in `work`, over those it has. Gives how many were
   *  taken, and how many hold nothing a box can show. */
  function takeIn(file, work, texts) {
    const counts = { taken: 0, lost: 0 };
    for (const text of texts) {
      const entry = own(file[text.from], text.key);
      if (!entry) continue;
      const translation = filledIn(entry.translation);
      if (translation === null) {
        if (rules.reviewText(text.english, entry, file.code).state === "refused") counts.lost++;
      } else if (text.shipped === undefined || !rules.sameMessage(translation, text.shipped)) {
        work[text.from][text.key] = { ...entry, translation };
        counts.taken++;
      }
    }
    if (Object.keys(file.extensions).length > 0) work.extensions = { ...work.extensions, ...file.extensions };
    return counts;
  }

  /** The language file of `work`: of a new language with every text, so the empty ones
   *  can be filled in elsewhere too; of corrections, only those. */
  function fileOf(work, { language, english, version }) {
    const sources = (from) =>
      Object.entries(english[from]).flatMap(([key, message]) => {
        const entry = own(work[from], key);
        return language && !entry ? [] : [{ key, english: message, ...(entry && { entry }) }];
      });
    return {
      name: `safelight-${work.code}.json`,
      text: rules.languageFileText({
        code: work.code,
        name: work.name,
        about: rules.ABOUT,
        madeWith: version,
        texts: sources("texts"),
        systemTexts: sources("systemTexts"),
        extensions: Object.fromEntries(
          Object.entries(work.extensions).map(([id, entries]) => [id, Object.entries(entries).map(([key, entry]) => ({ key, english: entry.english, entry }))]),
        ),
        explain: rules.problemText,
      }),
    };
  }

  // ── Placeholders and plural forms ──────────────────────────────────────────

  /** `text` in pieces: words, names in braces, and the space at either end. */
  const piecesOf = (text) =>
    text
      .split(/(\{\{[^{}]*\}\}|\{\w+\}|^ | $)/)
      .filter((piece) => piece !== "")
      .map((piece) => ({ text: piece, kept: /^\{|^ $/.test(piece) }));

  const COUNTED_TO = 200;
  const SHOWN = 4;
  const labels = new Map();
  /** Which numbers a plural form is for, such as "For 2, 3, 4, 22…". */
  function formLabel(form, code) {
    if (form.startsWith("=")) return `For ${form.slice(1)}`;
    const id = `${code} ${form}`;
    if (!labels.has(id)) {
      const plural = new Intl.PluralRules([code, rules.SOURCE_LANGUAGE]);
      const numbers = [];
      for (let n = 0; n <= COUNTED_TO && numbers.length <= SHOWN; n++) if (plural.select(n) === form) numbers.push(n);
      labels.set(id, numbers.length === 0 ? "For any other number" : `For ${numbers.slice(0, SHOWN).join(", ")}${numbers.length > SHOWN ? "…" : ""}`);
    }
    return labels.get(id);
  }

  /** Why a text can't be used, as a sentence. */
  function problemSentence(problem, code) {
    if (problem.kind === "other") return `Fill in “${formLabel("other", code)}” too.`;
    return `It ${rules.problemText(problem)}.`;
  }

  // ── Sending ────────────────────────────────────────────────────────────────

  // GitHub takes about 8,000 characters, and signing in on the way writes the address
  // inside another one. Mail programs on Windows take 2,000.
  const ROOM = { form: 4000, mail: 1900 };
  /** More than this is easier to attach than to paste. */
  const MAX_PASTED = 20_000;

  function formAddress({ code, credit }, corrections) {
    const name = englishName(code);
    const fields = { template: "translation.yml", title: `Translation: ${name}`, language: name === code ? code : `${name} (${code})` };
    if (credit) fields.credit = credit;
    if (corrections) fields.corrections = corrections;
    return `https://github.com/${REPO}/issues/new?${new URLSearchParams(fields)}`;
  }

  const mailto = ({ name }, text) =>
    `mailto:${MAIL_ADDRESS}?subject=${encodeURIComponent(`Translation: ${name}`)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`;

  /** The two ways to send `sent` in. Each says how the texts go along: "written" in
   *  the address, "pasted" by the sender, or in a "file" to attach. */
  function waysToSend(work, sent) {
    const inMail = (body) => rules.mailText({ credit: work.credit, body });
    const corrections = sent.language ? rules.correctionsText(work, sent.texts) : "";
    if (!corrections || corrections.length > MAX_PASTED) {
      const text = inMail(`My translation of Safelight is attached: safelight-${work.code}.json, ${work.name} (${work.code}).`);
      return { corrections: null, mailText: text, form: { how: "file", href: formAddress(work) }, mail: { how: "file", href: mailto(work, text) } };
    }
    const text = inMail(corrections);
    const way = (room, written, pasted) => (written.length <= room ? { how: "written", href: written } : { how: "pasted", href: pasted });
    return {
      corrections,
      mailText: text,
      form: way(ROOM.form, formAddress(work, corrections), formAddress(work)),
      mail: way(ROOM.mail, mailto(work, text), mailto(work, inMail("(Paste your corrections here.)"))),
    };
  }

  root.SafelightTranslate = {
    MAIL_ADDRESS,
    PARTS,
    boxesOf,
    confirm,
    englishName,
    entryOf,
    fileOf,
    fold,
    formLabel,
    judge: (work, { english, has }) => rules.judgeSent(work, english, has),
    load,
    matches,
    newWork,
    pickable,
    piecesOf,
    problemSentence,
    rarer,
    shippedLanguages,
    stateOf,
    takeIn,
    translatedBy,
    waysToSend,
    write,
  };
})(typeof window === "undefined" ? globalThis : window);
