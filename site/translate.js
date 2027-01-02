// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Translate page: pick a language, write its texts, send them in. What it works
// with is in translate-work.js. The page sends nothing: a translation stays in this
// browser until its writer sends the form or the mail. Texts from a file or from an
// earlier visit may be a stranger's, so they are only ever put on the page as text.

(function (root) {
  "use strict";

  const rules = root.SafelightTranslationRules;
  const translate = root.SafelightTranslate;
  const { document, location } = root;
  const byId = (id) => document.getElementById(id);

  const number = (n) => n.toLocaleString("en-CA");
  const count = (n, one, other = `${one}s`) => `${number(n)} ${n === 1 ? one : other}`;

  function make(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(name, value);
    element.append(...children);
    return element;
  }

  function button(text, press, attributes = {}) {
    const element = make("button", { type: "button", class: "link", ...attributes }, text);
    element.addEventListener("click", press);
    return element;
  }

  const inTongue = (code) => ({ lang: code, dir: "auto" });

  // ── What is kept in this browser ───────────────────────────────────────────

  const answer = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

  let database = null;
  /** One record for each language: its work as a language file, and the name to credit. */
  async function records(mode) {
    database ??= new Promise((resolve, reject) => {
      const opening = root.indexedDB.open("safelight-translations", 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore("work", { keyPath: "code" });
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    return (await database).transaction("work", mode).objectStore("work");
  }

  const SECTIONS = ["texts", "systemTexts"];
  const hasWork = (work) => [...SECTIONS, "extensions"].some((section) => Object.keys(work[section]).length > 0);

  /** A record as work, read the way a stranger's file is, or null. */
  function workOf(record) {
    try {
      const file = rules.languageFileOf(JSON.parse(JSON.stringify({ ...record.file, safelightLanguage: 1 })));
      return { ...file, credit: typeof record.credit === "string" ? record.credit : "" };
    } catch {
      return null;
    }
  }

  const keptWork = async (code) => {
    const record = await answer((await records("readonly")).get(code));
    return record ? workOf(record) : null;
  };
  const everyWork = async () => (await answer((await records("readonly")).getAll())).map(workOf).filter((work) => work && hasWork(work));

  const keep = {
    /** What has changed since the last time: "<section> <key>", or everything. */
    changed: new Set(),
    everything: false,
    timer: 0,
    works: true,
  };

  /** Write what changed. Another tab may have the same language open, so only that is
   *  put over the record there is. */
  async function keepNow() {
    clearTimeout(keep.timer);
    const { work } = now;
    if (!work || (!keep.everything && keep.changed.size === 0)) return;
    const { everything } = keep;
    const changed = [...keep.changed];
    keep.changed.clear();
    keep.everything = false;
    try {
      const store = await records("readwrite");
      const record = everything ? null : await answer(store.get(work.code));
      const { credit, ...file } = (record && workOf(record)) ?? work;
      for (const id of changed) {
        const [section, key] = id.split(" ");
        if (Object.hasOwn(work[section], key)) file[section][key] = work[section][key];
        else delete file[section][key];
      }
      const next = { code: work.code, credit: work.credit, file: { ...file, name: work.name } };
      await answer(hasWork(file) ? store.put(next) : store.delete(work.code));
      keep.works = true;
    } catch (e) {
      root.console.warn(e);
      keep.works = false;
    }
    showKept();
  }

  function keepSoon(text) {
    if (text) keep.changed.add(`${text.from} ${text.key}`);
    else keep.everything = true;
    clearTimeout(keep.timer);
    keep.timer = setTimeout(keepNow, 250);
  }

  // ── The page's state ───────────────────────────────────────────────────────

  /** The language that is open: its texts, the work on it, and what is shown of it. */
  const now = { texts: null, work: null, part: null, partLeft: null, show: "all", found: [], shown: 0 };
  /** Those the page comes with, until Safelight's own list is here. */
  let languages = translate.pickable(
    [...byId("shipped").querySelectorAll("a")].map((link) => ({ code: link.hash.slice(1), name: link.firstElementChild.textContent })),
  );

  const search = byId("search");
  const list = byId("texts");

  const SAID_FAILED = "Safelight's texts couldn't be loaded from GitHub. Look at your connection and load this page again.";

  function say(text, ...actions) {
    byId("says").replaceChildren(...(text ? [make("span", {}, text), ...actions] : []));
  }

  // ── Picking a language ─────────────────────────────────────────────────────

  function tongue({ code, name, english, by }) {
    const named = [make("b", inTongue(code), name)];
    if (by) named.push(make("span", {}, by));
    else if (english !== name) named.push(make("span", {}, english));
    return make("li", {}, make("a", { href: `#${code}` }, ...named));
  }

  function showLanguages() {
    const query = search.value;
    const matches = translate.matches(query);
    const has = languages.has.filter(matches);
    let others = languages.others.filter(matches);
    if (query.trim().length > 1 && has.length + others.length === 0) others = translate.rarer(query, languages);
    byId("shipped").replaceChildren(...has.map(tongue));
    byId("others").replaceChildren(...others.map(tongue));
    byId("correct").hidden = has.length === 0;
    byId("add").hidden = others.length === 0;
    const all = has.length + others.length;
    byId("said").textContent = !query.trim() ? "" : all === 0 ? "Not found. Type its language code, such as kab." : count(all, "language");
  }

  async function showYours() {
    const works = await everyWork().catch(() => []);
    byId("yours").hidden = works.length === 0 || byId("pick").hidden;
    byId("yours-list").replaceChildren(
      ...works.map((work) => {
        const texts = SECTIONS.reduce((sum, section) => sum + Object.keys(work[section]).length, 0);
        return make("li", {}, make("a", { href: `#${work.code}` }, make("span", inTongue(work.code), work.name), make("em", {}, count(texts, "text"))));
      }),
    );
  }

  // ── The texts ──────────────────────────────────────────────────────────────

  /** Judging every text again at each key would be slow, so what was found is kept
   *  until the text changes. */
  const judged = (text) => (text.judged ??= translate.stateOf(text, now.work));
  const stateOf = (text) => judged(text).state;
  function changed(text) {
    text.judged = undefined;
    keepSoon(text);
    showProgress();
  }
  function allChanged() {
    for (const text of now.texts.texts) text.judged = undefined;
    keepSoon();
  }
  const isOwn = (text) => translate.entryOf(text, now.work) !== undefined;
  const SHOWS = { all: () => true, "to-do": (text) => stateOf(text) !== "done", own: isOwn };
  const asText = (message) => (typeof message === "string" ? message : Object.values(message).join(" "));

  /** What is searched: the English, both translations and the key. */
  function searched(text) {
    text.folded ??= translate.fold(`${asText(text.english)}\n${asText(text.shipped ?? "")}\n${text.key}`);
    const mine = translate.entryOf(text, now.work)?.translation;
    return mine === undefined ? text.folded : `${text.folded}\n${translate.fold(asText(mine))}`;
  }

  function foundTexts() {
    const wanted = translate.fold(search.value.trim());
    const shows = SHOWS[now.show];
    return now.texts.texts.filter((text) => shows(text) && (!wanted || searched(text).includes(wanted)));
  }

  const AT_ONCE = 80;

  /** Show the texts that are asked for: of one part, or all of them. */
  function showTexts() {
    const found = foundTexts();
    showParts(found);
    showProgress();
    now.found = now.part === null ? found : found.filter(({ part }) => part === now.part);
    now.shown = 0;
    document.body.classList.toggle("searching", search.value.trim() !== "");
    list.replaceChildren();
    showMore();
    if (now.found.length === 0) {
      const none = now.show === "to-do" ? "Nothing left to do here." : now.show === "own" ? "You haven't changed a text here yet." : "No text has that.";
      list.append(make("p", { class: "none" }, none));
    }
    byId("said").textContent = count(now.found.length, "text");
    for (const choice of byId("show").children) choice.setAttribute("aria-pressed", String(choice.dataset.show === now.show));
  }

  function showMore() {
    for (const text of now.found.slice(now.shown, now.shown + AT_ONCE)) {
      let part = list.lastElementChild;
      if (part?.dataset.part !== text.part) {
        const id = `part-${text.part}`;
        part = make("section", { "data-part": text.part, "aria-labelledby": id }, make("h3", { id }, partName(text.part)), make("ul"));
        list.append(part);
      }
      part.lastElementChild.append(row(text));
    }
    if (!FITS) for (const area of [...list.querySelectorAll("textarea")].filter((one) => !one.style.height)) fit(area);
    now.shown = Math.min(now.found.length, now.shown + AT_ONCE);
    const left = now.found.length - now.shown;
    const next = left === 0 ? nextPart() : null;
    byId("more").hidden = left === 0;
    byId("more").textContent = `Show ${number(Math.min(left, AT_ONCE))} more`;
    byId("next").hidden = next === null;
    byId("next").textContent = next === null ? "" : `Next: ${partName(next)}`;
    byId("after").hidden = left === 0 && next === null;
  }

  const partName = (part) => translate.PARTS.find(([id]) => id === part)[1];

  /** The next part with something to do, or the next there is. */
  function nextPart() {
    if (now.part === null || search.value.trim()) return null;
    const ids = translate.PARTS.map(([id]) => id);
    const after = ids.slice(ids.indexOf(now.part) + 1);
    const has = (test) => after.find((id) => now.texts.texts.some((text) => text.part === id && test(text)));
    return has(SHOWS["to-do"]) ?? (now.show === "all" ? has(() => true) : null) ?? null;
  }

  function showParts(found) {
    const inPart = new Map();
    for (const text of found) inPart.set(text.part, (inPart.get(text.part) ?? 0) + 1);
    // With nothing asked for, a part says how far it is.
    const everything = now.show === "all" && !search.value.trim();
    const entry = (part, name, texts) => {
      const counted = make("em", everything ? { "data-part": part ?? "", "data-of": String(part ? texts : now.texts.total) } : {}, number(texts));
      const pick = make("button", { type: "button", "aria-pressed": String(now.part === part) }, name, counted);
      if (texts === 0) pick.dataset.empty = "";
      pick.addEventListener("click", () => openPart(part));
      return make("li", {}, pick);
    };
    byId("parts").replaceChildren(
      entry(null, "All parts", found.length),
      ...translate.PARTS.map(([part, name]) => entry(part, name, inPart.get(part) ?? 0)),
    );
    byId("parts-toggle").textContent = now.part === null ? "All parts" : partName(now.part);
  }

  function openPart(part) {
    now.part = part;
    now.partLeft = null;
    byId("parts-toggle").setAttribute("aria-expanded", "false");
    showTexts();
    byId("work").scrollIntoView({ block: "start" });
  }

  const SPACE_TITLE = "A space. Keep it if your language puts one there.";
  const NAME_TITLE = "Safelight puts something in its place, such as a name or a number. Press it to put it in your text.";

  /** A piece of English: names in braces can be clicked into the translation. Typing
   *  them does the same, so they are no stop for the Tab key. */
  const englishPieces = (message) =>
    translate.piecesOf(message).map(({ text, kept }) => {
      if (!kept) return text;
      if (text === " ") return make("span", { class: "chip", title: SPACE_TITLE }, "␣");
      return make("button", { type: "button", class: "chip", tabindex: "-1", title: NAME_TITLE, "data-name": text }, text);
    });

  const rows = new WeakMap();
  let named = 0;

  function row(text) {
    const id = `text-${++named}`;
    const english = make("div", { class: "english", id, lang: "en" });
    if (typeof text.english === "string") english.append(make("p", {}, ...englishPieces(text.english)));
    else
      for (const [form, message] of Object.entries(text.english))
        english.append(make("p", {}, make("small", {}, translate.formLabel(form, "en")), ...englishPieces(message)));
    const boxes = make("div");
    const says = make("div", { class: "says-of", id: `${id}-says` });
    const item = make("li", { class: "text" }, english, make("div", {}, boxes, says));
    rows.set(item, { text, boxes, says, id, asked: false, timer: 0 });
    fillBoxes(item);
    return item;
  }

  function fillBoxes(item) {
    const { text, boxes, id } = rows.get(item);
    const forms = translate.boxesOf(text, now.work);
    boxes.replaceChildren(
      ...forms.map(({ form, value }, n) => {
        const label = forms.length > 1 ? make("small", { id: `${id}-${n}` }, translate.formLabel(form, now.work.code)) : null;
        const area = make("textarea", {
          class: "field",
          rows: "1",
          ...inTongue(now.work.code),
          "aria-labelledby": label ? `${id} ${id}-${n}` : id,
          "aria-describedby": `${id}-says`,
          enterkeyhint: "next",
          autocapitalize: "off",
        });
        area.value = value;
        if (form !== null) area.dataset.form = form;
        return make("div", { class: "box" }, ...(label ? [label] : []), area);
      }),
    );
    for (const area of boxes.querySelectorAll("textarea")) fit(area);
    showState(item);
  }

  const FITS = root.CSS?.supports("field-sizing", "content");
  document.body.classList.toggle("fits", Boolean(FITS));
  /** As high as its text, where the browser can't do that by itself. */
  function fit(area) {
    if (FITS || !area.isConnected) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }

  /** What is said under a text's boxes. A text being written is only called wrong once
   *  its writer pauses or leaves it. */
  function showState(item) {
    const { text, boxes, says, asked } = rows.get(item);
    const { state, problem } = judged(text);
    const entry = translate.entryOf(text, now.work);
    const wrong = state === "refused" && !asked;
    item.dataset.state = wrong || state !== "refused" ? state : "missing";
    item.toggleAttribute("data-own", entry !== undefined && text.shipped !== undefined);
    for (const area of boxes.querySelectorAll("textarea")) area.setAttribute("aria-invalid", String(wrong));
    const lines = [];
    if (wrong) lines.push(make("p", { class: "wrong" }, translate.problemSentence(problem, now.work.code)));
    if (state === "changed") {
      const was = make("span", { lang: "en" }, asText(entry.was ?? entry.english));
      lines.push(make("p", {}, "The English has changed. It was: ", was, " ", button("Still right", () => settle(item, () => translate.confirm(text, now.work)))));
    }
    if (entry && text.shipped !== undefined) {
      const shipped = make("span", inTongue(now.work.code), asText(text.shipped));
      lines.push(make("p", {}, "Now: ", shipped, " ", button("Undo", () => settle(item, () => delete now.work[text.from][text.key]))));
    }
    says.replaceChildren(...lines);
  }

  /** Change a text by its button, and put the hand back in its box. */
  function settle(item, change) {
    const { text, boxes } = rows.get(item);
    change();
    changed(text);
    fillBoxes(item);
    boxes.querySelector("textarea").focus();
  }

  const PAUSE = 900;

  function written(area) {
    const item = area.closest(".text");
    const at = rows.get(item);
    const boxes = [...at.boxes.querySelectorAll("textarea")].map(({ dataset, value }) => ({ form: dataset.form ?? null, value }));
    translate.write(at.text, now.work, boxes);
    changed(at.text);
    at.asked = true;
    clearTimeout(at.timer);
    at.timer = setTimeout(() => left(item), PAUSE);
    fit(area);
    showState(item);
  }

  function left(item) {
    const at = rows.get(item);
    clearTimeout(at.timer);
    at.asked = false;
    showState(item);
    byId("wrong").textContent = item.dataset.state === "refused" ? at.says.firstElementChild.textContent : "";
  }

  const itemOf = (target) => target.closest?.(".text");

  list.addEventListener("input", ({ target }) => written(target));
  list.addEventListener("focusin", ({ target }) => target.matches("textarea") && fit(target));
  list.addEventListener("focusout", ({ target, relatedTarget }) => {
    const item = itemOf(target);
    if (!item?.isConnected || !target.matches("textarea") || item.contains(relatedTarget)) return;
    const { text, boxes } = rows.get(item);
    const areas = [...boxes.querySelectorAll("textarea")];
    // An emptied correction is none: the text Safelight has comes back.
    if (text.shipped !== undefined && areas.every(({ value }) => !value.trim())) fillBoxes(item);
    left(item);
  });
  list.addEventListener("keydown", (event) => {
    const { target } = event;
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || !target.matches("textarea")) return;
    if (asText(rows.get(itemOf(target)).text.english).includes("\n")) return;
    event.preventDefault();
    const areas = () => [...list.querySelectorAll("textarea")];
    const at = areas().indexOf(target) + 1;
    if (at === areas().length) showMore();
    (areas()[at] ?? [byId("next"), byId("send")].find((end) => !end.hidden))?.focus();
  });

  // Pressing a name keeps the cursor where it is in the box.
  list.addEventListener("pointerdown", (event) => event.target.matches(".chip[data-name]") && event.preventDefault());
  list.addEventListener("click", ({ target }) => {
    if (!target.matches(".chip[data-name]")) return;
    const areas = [...rows.get(itemOf(target)).boxes.querySelectorAll("textarea")];
    const area = areas.find((one) => one === document.activeElement) ?? areas[0];
    if (area !== document.activeElement) area.setSelectionRange(area.value.length, area.value.length);
    area.focus();
    area.setRangeText(target.dataset.name, area.selectionStart, area.selectionEnd, "end");
    written(area);
  });

  new IntersectionObserver(([{ isIntersecting }]) => isIntersecting && !byId("more").hidden && showMore(), { rootMargin: "1200px" }).observe(byId("more"));
  byId("more").addEventListener("click", showMore);
  byId("next").addEventListener("click", () => {
    openPart(nextPart());
    byId("parts").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
    list.querySelector("textarea")?.focus({ preventScroll: true });
  });

  function showProgress() {
    const { texts, total, language } = now.texts;
    let done = total - texts.length;
    let yours = 0;
    let refused = 0;
    const doneIn = new Map();
    for (const text of texts) {
      const state = stateOf(text);
      if (state === "done") {
        done++;
        doneIn.set(text.part, (doneIn.get(text.part) ?? 0) + 1);
      }
      if (state === "refused") refused++;
      if (isOwn(text)) yours++;
    }
    if (!language)
      for (const progress of byId("parts").querySelectorAll("em[data-of]")) {
        const { part, of } = progress.dataset;
        progress.textContent = `${number(part ? (doneIn.get(part) ?? 0) : done)} of ${number(Number(of))}`;
      }
    const wrong = refused > 0 ? ` ${count(refused, "text")} can't be used yet.` : "";
    byId("progress").textContent =
      (language ? (yours === 0 ? "Write over a text to correct it." : `${count(yours, "text")} changed.`) : `${number(done)} of ${count(total, "text")}.`) + wrong;
    byId("bar").hidden = Boolean(language) && done === total;
    byId("bar").firstElementChild.style.width = `${(done / total) * 100}%`;
    byId("bar").lastElementChild.style.left = `${rules.SHIPS_FROM * 100}%`;
    byId("bar").lastElementChild.hidden = Boolean(language);
    byId("clear").hidden = yours === 0;
    byId("save").hidden = yours === 0 && Boolean(language);
  }

  function showKept() {
    byId("kept").textContent = keep.works ? "Kept in this browser." : "This browser can't keep your work. Save it as a file before you leave.";
  }

  // ── Sending ────────────────────────────────────────────────────────────────

  function save() {
    const { name, text } = translate.fileOf(now.work, now.texts);
    const address = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    make("a", { href: address, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
    return name;
  }

  async function copy(text, said) {
    try {
      await root.navigator.clipboard.writeText(text);
      say(said);
    } catch {
      say("This browser doesn't let the page copy. Select the text and copy it yourself.");
    }
  }

  const TOGETHER = {
    form: {
      written: "The form opens with your corrections filled in. Agree to the licence there and submit it.",
      pasted: "Your corrections are copied when you click. Paste them under “Corrections” in the form.",
      file: (name) => `${name} is saved when you click. Attach it under “Language file” in the form.`,
    },
    mail: {
      written: "Your mail program opens with the text ready. You send it from your own address.",
      pasted: "Your corrections are copied when you click. Your mail program opens: paste them in, and send it from your own address.",
      file: (name) => `${name} is saved when you click. Your mail program opens: attach it, and send it from your own address.`,
    },
  };

  function field(label, value, attributes, change) {
    const input = make("input", { class: "field", id: `answer-${label.replace(/\W+/g, "-")}`, type: "text", maxlength: "60", ...attributes });
    input.value = value;
    input.addEventListener("input", () => {
      change(input.value.replace(/\s+/g, " ").trim());
      keepSoon();
      showWays();
    });
    return make("div", {}, make("label", { for: input.id }, label), input);
  }

  function showSending() {
    const { work, texts } = now;
    const sent = translate.judge(work, texts);
    const title = make("h2", { id: "sending-title", tabindex: "-1" }, "Send in ", make("span", inTongue(work.code), work.name));
    const head = make("section", { class: "part", "aria-labelledby": "sending-title" }, title);
    byId("sending").replaceChildren(head);
    const tell = (text, ...more) => head.append(make("p", { class: "spec" }, text, ...more));

    const refused = sent.review.refused.filter(({ extension }) => extension === null).length;
    const leftOut = refused + sent.review.changed;
    if (sent.needed > 0) {
      tell(`${number(sent.review.done)} of ${count(sent.review.total, "text")}. With ${number(sent.needed)} more it can come with Safelight. Until then, save it as a file and use it in your own.`);
      head.append(button("Save as a file", save, { class: "cta" }));
    } else if (sent.texts.length === 0) tell("Nothing to send yet. Write a text first.");
    else tell(`${count(sent.texts.length, sent.language ? "changed text" : "text")}.`);
    if (leftOut > 0)
      tell(
        `${count(leftOut, "text")} can't go in like that: a name in braces may be missing, or the English has changed. `,
        button("Show", () => {
          now.show = "to-do";
          now.part = null;
          search.value = "";
          location.hash = work.code;
        }),
      );
    const extensions = Object.keys(work.extensions).length;
    if (extensions > 0) tell(`The texts for ${count(extensions, "extension")} in your file stay in your own Safelight for now.`);
    if (sent.needed > 0 || sent.texts.length === 0) return title;

    const answers = make("div", { class: "answers" });
    if (!sent.language)
      answers.append(
        field("The language's name in the language itself", work.name, { maxlength: "40", ...inTongue(work.code) }, (name) => {
          work.name = name || rules.ownName(work.code);
        }),
      );
    answers.append(
      field("Your name for the credits, if you like", work.credit, { autocomplete: "name" }, (credit) => {
        work.credit = credit;
      }),
    );
    head.append(answers);

    const way = (id, name, title, ...more) =>
      make("div", { "aria-labelledby": `${id}-title`, role: "group" }, make("h3", { id: `${id}-title` }, title), make("p", { class: "spec", id: `${id}-says` }), make("a", { class: "cta", id, "aria-describedby": `${id}-says` }, name), ...more);
    const form = way("by-form", "Open the form", "On GitHub", make("p", { class: "spec" }, "You need a free account. A reply there says what was taken."));
    const mail = way(
      "by-mail",
      "Write the email",
      "By email",
      make("p", { class: "spec copies" }, make("span", {}, translate.MAIL_ADDRESS), button("Copy the address", () => copy(translate.MAIL_ADDRESS, "The address is copied.")), button("Copy the text", () => copy(now.ways.mailText, "The email's text is copied."))),
    );
    form.querySelector("a").target = "_blank";
    form.querySelector("a").rel = "noopener";
    for (const [name, element] of [["form", form], ["mail", mail]]) element.querySelector("a").addEventListener("click", (event) => go(event, name));
    byId("sending").append(
      make("section", { class: "part ways", "aria-label": "Ways to send it" }, form, mail),
      make(
        "section",
        { class: "part preview" },
        make("h3", {}, "What you send"),
        make("p", { class: "spec" }, "Nothing leaves this page by itself: you send the form or the email. The texts are shared under ", make("a", { href: "https://github.com/anthonyreimche/SafeLight/blob/main/LICENSE", target: "_blank", rel: "noopener" }, "Safelight's licence"), ", the GPL v3."),
        make("pre", { id: "preview", tabindex: "0", "aria-label": "The email's text" }),
      ),
    );
    now.sent = sent;
    showWays();
    return title;
  }

  /** The two links and the text, as the answers stand. */
  function showWays() {
    const { work, sent } = now;
    now.ways = translate.waysToSend(work, sent);
    for (const name of ["form", "mail"]) {
      const { how, href } = now.ways[name];
      byId(`by-${name}`).href = href;
      const says = TOGETHER[name][how];
      byId(`by-${name}-says`).textContent = typeof says === "string" ? says : says(`safelight-${work.code}.json`);
    }
    byId("preview").textContent = now.ways.mailText;
  }

  /** Hand over what the address can't carry, then follow it. */
  function go(event, name) {
    const { how, href } = now.ways[name];
    if (how === "written") return;
    if (how === "pasted") {
      void copy(now.ways.corrections, name === "form" ? "Your corrections are copied. Paste them under “Corrections”." : "Your corrections are copied. Paste them into the email.");
      return;
    }
    say(`${save()} is saved. Attach it ${name === "form" ? "under “Language file”" : "to the email"}.`);
    if (name === "form") return;
    // A browser may drop the download when the mail program is opened at once.
    event.preventDefault();
    setTimeout(() => location.assign(href), 400);
  }

  // ── A file ─────────────────────────────────────────────────────────────────

  function decoded(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
  }

  async function open(picked) {
    if (!picked) return;
    say(`Opening ${picked.name}…`);
    try {
      if (picked.size > rules.MAX_FILE_BYTES) throw new rules.LanguageFileError("languageFile.tooLarge");
      const text = decoded(await picked.arrayBuffer());
      if (text === null) {
        say("This file can't be used. It isn't saved as UTF-8: save it again with that encoding.");
        return;
      }
      const file = rules.parseLanguageFile(text);
      await openLanguage(file.code, file.name);
      const { work, texts } = now;
      const before = structuredClone(work);
      const { taken, lost } = translate.takeIn(file, work, texts.texts);
      if (!texts.language) work.name = file.name;
      allChanged();
      const unusable = lost > 0 ? ` ${count(lost, "text")} in it can't be used.` : "";
      const problems = texts.texts.some((one) => ["refused", "changed"].includes(stateOf(one)));
      if (problems) Object.assign(now, { show: "to-do", part: null });
      route(`#${file.code}`);
      say(`${picked.name}: ${taken === 0 ? "nothing in it differs from what Safelight says now" : count(taken, "text")}.${unusable}`, button("Undo", () => restore(before)));
    } catch (e) {
      const unusable = e instanceof rules.LanguageFileError;
      if (!unusable) root.console.warn(e);
      say(unusable ? `This file can't be used. ${e.message}` : SAID_FAILED);
    }
  }

  function restore(work) {
    now.work = work;
    allChanged();
    say("");
    showWork();
  }

  const input = byId("file");
  input.addEventListener("change", () => {
    void open(input.files[0]);
    // So the same file can be chosen again once it is corrected.
    input.value = "";
  });
  const hasFile = (event) => event.dataTransfer?.types.includes("Files");
  // A file dropped on a page opens in its place.
  for (const type of ["dragover", "drop"])
    root.addEventListener(type, (event) => {
      if (!hasFile(event)) return;
      event.preventDefault();
      document.body.classList.toggle("over", type === "dragover");
      if (type === "drop") void open(event.dataTransfer.files[0]);
    });
  root.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) document.body.classList.remove("over");
  });

  // ── Going from one to the next ─────────────────────────────────────────────

  /** Load a language's texts and the work on it, unless it is open. */
  async function openLanguage(code, name) {
    if (now.texts?.code === code) return;
    await keepNow();
    const [texts, kept] = await Promise.all([translate.load(code), keptWork(code).catch(() => void (keep.works = false))]);
    const work = kept ?? translate.newWork(code, texts.language?.name ?? name);
    for (const section of SECTIONS) if (kept) work[section] = { ...kept[section] };
    Object.assign(now, { texts, work, show: "all", part: null, partLeft: null });
    search.value = "";
    // A new language is done part by part; a correction starts with a search.
    if (!texts.language) now.part = texts.texts.find((text) => stateOf(text) !== "done")?.part ?? null;
  }

  function showWork() {
    const { work, texts } = now;
    const english = translate.englishName(work.code);
    byId("language").replaceChildren(make("bdi", { lang: work.code }, work.name), ...(english === work.name ? [] : [" ", make("span", {}, english)]));
    byId("show").querySelector("[data-show=to-do]").hidden = Boolean(texts.language) && now.show !== "to-do" && texts.texts.every((text) => stateOf(text) === "done");
    showKept();
    showTexts();
  }

  const VIEWS = { start: "pick", work: "work", sending: "sending" };

  function look(view) {
    for (const [name, id] of Object.entries(VIEWS)) {
      byId(id).hidden = name !== view;
      document.body.classList.toggle(`at-${name}`, name === view);
    }
    const working = view === "work";
    byId("start").hidden = view !== "start";
    byId("finder").hidden = !working;
    byId("show").hidden = !working;
    if (view !== "start") byId("yours").hidden = true;
    document.querySelector(".side .find").hidden = view === "sending";
    byId("search-label").textContent = working ? "Find a text" : "Find your language";
    search.placeholder = working ? "A word on the screen" : "Polski, Polish or pl";
    byId("open").hidden = view !== "start";
    byId("send").hidden = view === "start";
    byId("send").textContent = working ? "Send it in" : "Back to the texts";
    byId("send").classList.toggle("plain", !working);
    byId("send").href = working ? `#${now.work.code}/send` : `#${now.work?.code ?? ""}`;
    byId("get-says").textContent = view === "start" ? "You can also drop it on this page." : working ? "By email or on GitHub." : "";
  }

  let turn = 0;
  /** Show what the address asks for: #de its texts, #de/send the ways to send them. */
  async function route(hash = location.hash, first = false) {
    const mine = ++turn;
    const [asked, sending] = hash.slice(1).split("/");
    const code = rules.canonicalTag(asked);
    if (!code || code === rules.SOURCE_LANGUAGE) {
      await keepNow();
      if (mine !== turn) return;
      search.value = "";
      look("start");
      showLanguages();
      document.title = "Translate · Safelight";
      void showYours();
      if (!first) root.scrollTo(0, 0);
      return;
    }
    if (now.texts?.code !== code) {
      say("Loading the texts…");
      try {
        await openLanguage(code);
      } catch (e) {
        root.console.warn(e);
        if (mine !== turn) return;
        say(SAID_FAILED);
        showLanguages();
        return;
      }
      if (mine !== turn) return;
      say("");
    }
    if (location.hash !== hash) root.history.pushState(null, "", hash);
    document.title = `${now.work.name} · Translate · Safelight`;
    look(sending === "send" ? "sending" : "work");
    let heading = byId("language");
    if (sending === "send") heading = showSending();
    else showWork();
    document.querySelector(".split").scrollIntoView({ block: "start" });
    // Someone with a word to correct types it next.
    const typing = sending !== "send" && now.texts.language && root.matchMedia("(pointer:fine)").matches;
    (typing ? search : heading).focus({ preventScroll: true });
  }

  root.addEventListener("hashchange", () => {
    say("");
    void route();
  });

  /** A word is looked for everywhere. Without one, the part that was open is back. */
  function findTexts() {
    if (!search.value.trim()) now.part ??= now.partLeft;
    else if (now.part !== null) Object.assign(now, { part: null, partLeft: now.part });
    showTexts();
  }

  let searching = 0;
  search.addEventListener("input", () => {
    clearTimeout(searching);
    searching = setTimeout(() => {
      if (!byId("pick").hidden) {
        showLanguages();
        return;
      }
      findTexts();
    }, 120);
  });
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    clearTimeout(searching);
    if (!byId("pick").hidden) {
      showLanguages();
      if (search.value.trim()) byId("pick").querySelector(".tongues a")?.click();
      return;
    }
    findTexts();
    list.querySelector("textarea")?.focus();
  });

  byId("show").addEventListener("click", ({ target }) => {
    if (!target.dataset.show) return;
    now.show = target.dataset.show;
    if (now.show === "own") Object.assign(now, { part: null, partLeft: null });
    showTexts();
  });
  byId("parts-toggle").addEventListener("click", ({ currentTarget }) =>
    currentTarget.setAttribute("aria-expanded", String(currentTarget.getAttribute("aria-expanded") !== "true")),
  );
  byId("save").addEventListener("click", () => say(`${save()} is saved. Safelight loads it under Preferences ▸ Interface ▸ Language.`));
  byId("clear").addEventListener("click", () => {
    const before = now.work;
    now.work = { ...translate.newWork(before.code, before.name), credit: before.credit };
    now.show = "all";
    allChanged();
    showWork();
    say("Your work on this language is cleared.", button("Undo", () => restore(before)));
  });

  root.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void keepNow());
  root.addEventListener("pagehide", () => void keepNow());
  root.addEventListener("beforeunload", (event) => {
    if (!keep.works && now.work && hasWork(now.work)) event.preventDefault();
  });

  void route(location.hash, true);
  translate
    .shippedLanguages()
    .then((shipped) => {
      languages = translate.pickable(shipped);
      if (!byId("pick").hidden) showLanguages();
    })
    .catch((e) => root.console.warn(e));
})(window);
