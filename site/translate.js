// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Translate page: checks a language file here in the browser, by the rules the
// app and the translations workflow use (translation-rules.js), against the texts
// Safelight has in its repository now. The file itself goes nowhere. Its words are
// a stranger's, so they are only ever put on the page as text.

(function (root) {
  "use strict";

  const rules = root.SafelightTranslationRules;
  const REPO = "anthonyreimche/SafeLight";
  const SOURCES = `https://raw.githubusercontent.com/${REPO}/main/`;
  const MAX_LISTED = 300;

  const count = (n, one, other = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : other}`;

  /** The language's name in English. */
  function englishName(code) {
    try {
      return new Intl.DisplayNames(["en-CA"], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  }

  /** The form on GitHub with the language filled in. A link can't carry the file. */
  function formLink(code) {
    const name = englishName(code);
    const fields = { template: "translation.yml", title: `Translation: ${name}`, language: name === code ? code : `${name} (${code})` };
    return `https://github.com/${REPO}/issues/new?${new URLSearchParams(fields)}`;
  }

  /** What the page says of a judged file, in the order it is read. */
  function report(file, sent) {
    const { review, language, texts, needed } = sent;
    const name = englishName(file.code);
    const own = review.refused.filter((text) => text.extension === null);
    const notes = [];
    if (review.changed > 0)
      notes.push(`${count(review.changed, "text")} came from English that has changed since, and can't go in like that. Save the texts again in the newest Safelight: it puts those first, for you to check.`);
    if (!language && needed === 0 && review.done < review.total) notes.push("The rest shows in English until someone translates it.");
    const others = Object.keys(file.extensions).length;
    if (others > 0) notes.push(`The texts for ${count(others, "extension")} in it stay in your own Safelight for now.`);

    let verdict;
    if (!language) {
      verdict = `${review.done.toLocaleString("en-CA")} of ${count(review.total, "text")}. `;
      verdict += needed > 0 ? `With ${needed.toLocaleString("en-CA")} more it can come with Safelight. Until then you can use it in your own.` : "That's enough to come with Safelight.";
    } else verdict = texts.length > 0 ? `${count(texts.length, "text")} to change or add. Ready to send in.` : "Nothing in it differs from what Safelight says now.";

    return {
      code: file.code,
      title: file.name === name ? name : `${file.name} (${name})`,
      verdict,
      share: language ? null : review.done / review.total,
      ready: needed === 0 && texts.length > 0,
      notes,
      refused: own.map(({ key, problem }) => ({ key, reason: rules.problemText(problem), english: englishOf(review.own, key) })),
    };
  }

  function englishOf(own, key) {
    const english = own.find((text) => text.key === key)?.english ?? "";
    return typeof english === "string" ? english : english.other;
  }

  /** What the list says beside a language. */
  function standing({ code, community, needsReader, translators }) {
    if (code === rules.SOURCE_LANGUAGE) return "What the others are translated from";
    const names = translators && new Intl.ListFormat("en-CA").format(translators);
    return [
      names && `${community ? "Translated by the community:" : "Corrected by"} ${names}`,
      needsReader && "Not read by a native speaker yet",
    ]
      .filter(Boolean)
      .join(". ");
  }

  /** A file of the repository, or null when there is none. */
  async function source(path) {
    const answer = await root.fetch(SOURCES + path);
    if (answer.status === 404) return null;
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.text();
  }

  async function ownTexts(code) {
    const read = async (path) => {
      const text = await source(path);
      if (text === null && code === rules.SOURCE_LANGUAGE) throw new Error(`${path} is missing`);
      return rules.readLocale(text ?? "{}");
    };
    const [systemTexts, ...areas] = await Promise.all([
      read(`electron/locales/${code}.json`),
      ...rules.AREAS.map((area) => read(`src/i18n/locales/${area}/${code}.ts`)),
    ]);
    return { texts: Object.assign({}, ...areas), systemTexts };
  }

  const languages = async () => rules.readLocale((await source("src/i18n/language-list.ts")) ?? "[]");

  async function judge(text) {
    const file = rules.parseLanguageFile(text);
    const known = (await languages()).find((language) => language.code === file.code);
    const [english, texts] = await Promise.all([ownTexts(rules.SOURCE_LANGUAGE), known && ownTexts(file.code)]);
    return report(file, rules.judgeSent(file, english, known && { language: known, texts }));
  }

  root.SafelightTranslate = { formLink, judge, report, standing };
  if (!root.document) return;

  const document = root.document;
  const byId = (id) => document.getElementById(id);
  const drop = byId("drop");
  const input = byId("file");
  const found = byId("found");
  const send = byId("send");
  const sendSays = byId("send-says");
  const form = { href: send.href, says: sendSays.textContent };

  function put(parent, tag, text, attributes = {}) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    parent.append(element);
    return element;
  }

  function show(title, paragraph) {
    found.replaceChildren();
    put(found, "h2", title, { dir: "auto" });
    put(found, "p", paragraph);
    found.hidden = false;
    send.href = form.href;
    sendSays.textContent = form.says;
  }

  function showReport({ code, title, verdict, share, ready, notes, refused }) {
    show(title, verdict);
    if (share !== null) {
      const bar = put(found, "div", undefined, { class: "bar", "aria-hidden": "true" });
      put(bar, "i").style.width = `${share * 100}%`;
      const from = `${rules.SHIPS_FROM * 100}%`;
      put(bar, "b").style.left = from;
      put(bar, "span", from).style.left = from;
    }
    for (const note of notes) put(found, "p", note);
    if (ready) {
      send.href = formLink(code);
      sendSays.textContent = "The form opens with the language filled in. Attach this same file there: a link can't carry it.";
      put(found, "a", send.textContent, { class: "cta send", href: send.href, target: "_blank", rel: "noopener" });
      put(found, "p", sendSays.textContent, { class: "spec send" });
    }
    if (refused.length === 0) return;
    put(found, "h3", `${count(refused.length, "text")} can't be used`);
    const list = put(found, "ul", undefined, { class: "refused", tabindex: "0" });
    for (const { key, reason, english } of refused.slice(0, MAX_LISTED)) {
      const item = put(list, "li");
      put(item, "b", key);
      item.append(` ${reason}`);
      put(item, "span", english);
    }
    if (refused.length > MAX_LISTED) put(list, "li", `and ${count(refused.length - MAX_LISTED, "more", "more")}`);
  }

  const UNUSABLE = "This file can't be used";

  function decoded(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
  }

  let latest = 0;
  async function check(picked) {
    if (!picked) return;
    const turn = ++latest;
    show("Checking your file", picked.name);
    let shown;
    try {
      if (picked.size > rules.MAX_FILE_BYTES) throw new rules.LanguageFileError("languageFile.tooLarge");
      const bytes = await picked.arrayBuffer();
      const text = decoded(bytes);
      const judged = text === null ? null : await judge(text);
      shown = () => (judged ? showReport(judged) : show(UNUSABLE, "It isn't saved as UTF-8. Save it again with that encoding; most text editors have it under Save as."));
    } catch (e) {
      const unusable = e instanceof rules.LanguageFileError;
      if (!unusable) root.console.warn(e);
      shown = () =>
        unusable
          ? show(UNUSABLE, e.message)
          : show("The check didn't work", "Safelight's texts couldn't be loaded from GitHub. Look at your connection and choose the file again.");
    }
    if (turn !== latest) return;
    shown();
    found.scrollIntoView({ block: "nearest" });
  }

  input.addEventListener("change", () => {
    check(input.files[0]);
    // So the same file can be chosen again once it is corrected.
    input.value = "";
  });
  // A file dropped beside the box would open in place of the page.
  for (const type of ["dragover", "drop"])
    root.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.toggle("over", type === "dragover");
      if (type === "drop") check(event.dataTransfer.files[0]);
    });
  root.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) drop.classList.remove("over");
  });

  languages()
    .then((list) => {
      if (list.length === 0) return;
      const items = byId("languages");
      items.replaceChildren();
      for (const language of list) {
        const item = put(items, "li");
        put(item, "b", language.name, { lang: language.code, dir: "auto" });
        put(item, "span", standing(language));
      }
    })
    // The list the page comes with stays.
    .catch(() => {});
})(typeof window === "undefined" ? globalThis : window);
