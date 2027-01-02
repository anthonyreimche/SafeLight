// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Written by build-scripts/translation-rules.mjs from src/i18n. Don't edit it by hand.
(function() {
	//#region src/i18n/format.ts
	var PLURAL_CATEGORIES = [
		"zero",
		"one",
		"two",
		"few",
		"many",
		"other"
	];
	var EXACT_FORM = /^=\d+$/;
	function isMessage(value) {
		if (typeof value === "string") return true;
		if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
		const forms = Object.entries(value);
		return Object.hasOwn(value, "other") && forms.every(([form, text]) => typeof text === "string" && (PLURAL_CATEGORIES.includes(form) || EXACT_FORM.test(form)));
	}
	var pluralRules = /* @__PURE__ */ new Map();
	function pluralCategory(count, language) {
		let rules = pluralRules.get(language);
		if (!rules) {
			try {
				rules = new Intl.PluralRules([language, "en"]);
			} catch {
				rules = new Intl.PluralRules("en");
			}
			pluralRules.set(language, rules);
		}
		return rules.select(count);
	}
	function pluralForm(message, values, language) {
		const count = values?.count;
		if (typeof count !== "number") return message.other;
		const forms = message;
		return forms[`=${count}`] ?? forms[pluralCategory(count, language)] ?? message.other;
	}
	var TOKEN = /\{\{|\}\}|\{([A-Za-z0-9_]+)\}/g;
	function fill(text, values) {
		return text.replace(TOKEN, (token, name) => {
			if (name === void 0) return token[0];
			const value = values?.[name];
			return value === void 0 ? token : String(value);
		});
	}
	/** `message` as text in `language`, its placeholders filled from `values`. A
	*  placeholder with no value stays in view, so the gap is seen, not hidden. */
	function formatMessage(message, values, language) {
		return fill(typeof message === "string" ? message : pluralForm(message, values, language), values);
	}
	/** The names of `message`'s placeholders in every form, sorted, once each. */
	function placeholders(message) {
		const texts = typeof message === "string" ? [message] : Object.values(message).filter((text) => typeof text === "string");
		const names = /* @__PURE__ */ new Set();
		for (const text of texts) for (const match of text.matchAll(TOKEN)) if (match[1] !== void 0) names.add(match[1]);
		return [...names].sort();
	}
	//#endregion
	//#region src/i18n/language-tags.ts
	var TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;
	/** Whether `value` has the shape of a BCP 47 tag, of a language Safelight has or not. */
	var isLanguageTag = (value) => typeof value === "string" && TAG.test(value);
	/** `value` as the one way its tag is written (pt-br → pt-BR, zh-TW → zh-Hant-TW),
	*  or null when it isn't a tag. */
	function canonicalTag(value) {
		if (!isLanguageTag(value)) return null;
		try {
			return Intl.getCanonicalLocales(withChineseScript(value.toLowerCase().split("-")).join("-"))[0] ?? null;
		} catch {
			return null;
		}
	}
	var TRADITIONAL_REGIONS = [
		"tw",
		"hk",
		"mo"
	];
	/** `tag` with a Chinese script added from its region when it names none:
	*  zh-TW → zh-Hant-TW, zh / zh-CN → zh-Hans. Other tags are returned as is. */
	function withChineseScript(parts) {
		if (parts[0] !== "zh" || parts[1] === "hans" || parts[1] === "hant") return parts;
		return [
			"zh",
			parts[1] && TRADITIONAL_REGIONS.includes(parts[1]) ? "hant" : "hans",
			...parts.slice(1)
		];
	}
	//#endregion
	//#region src/i18n/locales/language/en.ts
	var en_default = {
		"language.search": "add a language, correct a translation, translate Safelight, language file",
		"language.add": "Add from a file…",
		"language.add.title": "Add a language, or correct one Safelight has, with a file made with “Save texts to translate…”. A file for a language you added before replaces the earlier one. A file only changes words, but wrong words can mislead: take one from a person you trust.",
		"language.saveTexts": "Save texts to translate…",
		"language.saveTexts.title": "Pick a language to save a file with Safelight's texts, and those of the extensions that are on, each in English with a place for its translation. Texts that are missing, or whose English has changed, come first.",
		"language.send": "Send a translation…",
		"language.send.title": "Write or correct Safelight's texts on its website, or open your file there, and send them in, so they come with Safelight for everyone.",
		"language.note.community": "Translated by the community: {names}.",
		"language.note.corrected": "Corrected by {names}.",
		"language.files": "Language files",
		"language.added": "Added languages",
		"language.progress": "{done} of {total} texts",
		"language.corrections": {
			one: "{count} corrected text",
			other: "{count} corrected texts"
		},
		"language.toCheck": "{count} to check",
		"language.notUsed": "{count} not used",
		"language.notUsed.title": "Show the texts that can't be used, and why",
		"language.detail.madeWith": "Made with the texts of Safelight {version}.",
		"language.detail.missing": {
			one: "{count} text has no translation yet.",
			other: "{count} texts have no translation yet."
		},
		"language.detail.changed": {
			one: "The English of {count} text has changed since it was translated.",
			other: "The English of {count} texts has changed since they were translated."
		},
		"language.detail.changedOwn": {
			one: "The English of {count} text has changed since, so Safelight's own translation shows.",
			other: "The English of {count} texts has changed since, so Safelight's own translations show."
		},
		"language.detail.extensions": {
			one: "It also has texts for {count} extension.",
			other: "It also has texts for {count} extensions."
		},
		"language.detail.rightToLeft": "It's written from right to left; Safelight's panels keep their places.",
		"language.remove": "Remove {name}",
		"language.removeCorrections": "Remove the corrections to {name}",
		"language.remove.message": "Safelight deletes its own copy of these texts. The file you added them from stays where it is.",
		"languageFile.notJson": "The file isn't valid JSON: a quotation mark or a comma may be missing.",
		"languageFile.notJsonLine": "The file isn't valid JSON: a quotation mark or a comma may be missing near line {line}.",
		"languageFile.notOne": "This isn't a Safelight language file.",
		"languageFile.newer": "This file was made with a newer Safelight. Update Safelight to use it.",
		"languageFile.noCode": "The file doesn't say which language it is. Its \"code\" must be a language code, such as pl or pt-BR.",
		"languageFile.english": "Safelight's own texts are in English, so a file can't change that language. For another English, use a code such as en-GB.",
		"languageFile.tooLarge": "The file is too large for a language file.",
		"languageFile.failed": "That didn't work: {reason}",
		"languageFile.problem.placeholders": "must have exactly these names in braces: {names}",
		"languageFile.problem.noPlaceholders": "must have no name in braces",
		"languageFile.problem.shape": "isn't text, or has a plural form that doesn't exist",
		"languageFile.problem.other": "needs the plural form \"other\"",
		"languageFile.problem.long": "is much longer than the English",
		"languageFile.problem.characters": "has hidden characters",
		"languageFile.about.write": "Each text stands in English with a place for its translation. Write between the quotation marks after \"translation\" and leave the rest as it is. A text you leave empty shows in English.",
		"languageFile.about.quotes": "For quotation marks inside a text, use your language's own, such as “ ”, not the straight ones.",
		"languageFile.about.braces": "Keep the names in braces, such as {{name}}, as they are: Safelight puts a name or a number there.",
		"languageFile.about.plurals": "A text with a number has a place for each form your language counts with, such as \"one\", \"few\" and \"other\".",
		"languageFile.about.order": "What is left to do comes first. \"problem\" says why a text can't be used. \"was\" is the English a text was translated from, when it has changed since: check the translation, then take the \"was\" line out.",
		"languageFile.about.load": "To see it in Safelight, add the file in Preferences, under Interface."
	};
	//#endregion
	//#region src/i18n/language-file.ts
	var FORMAT = 1;
	/** Well over every text of Safelight and all its extensions. */
	var MAX_FILE_BYTES = 8 * 1024 * 1024;
	var MAX_NAME = 40;
	var remarkInEnglish = ({ key, values }) => formatMessage(en_default[key], values, "en");
	/** A file Safelight can't use. Its message is English; `remark` says it in the
	*  language in use. */
	var LanguageFileError = class extends Error {
		remark;
		constructor(key, values) {
			super(remarkInEnglish({
				key,
				values
			}));
			this.remark = {
				key,
				values
			};
		}
	};
	var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
	var HIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028-\u202E\u2060-\u2069\uFEFF]/;
	var HIDDEN_ALL = new RegExp(HIDDEN, "g");
	function entriesOf(value) {
		if (!isObject(value)) return {};
		return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
			if (!isObject(entry) || !isMessage(entry.english)) return [];
			const { english, translation, was } = entry;
			return [[key, isMessage(was) ? {
				english,
				translation,
				was
			} : {
				english,
				translation
			}]];
		}));
	}
	var CASED = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
	var OWN_NAMES = {
		be: "Беларуская",
		cy: "Cymraeg",
		"en-GB": "English (UK)",
		"en-US": "English (US)",
		"es-419": "Español (Latinoamérica)",
		eu: "Euskara",
		"fr-CA": "Français (Canada)",
		ga: "Gaeilge",
		gl: "Galego",
		hy: "Հայերեն",
		is: "Íslenska",
		ka: "ქართული",
		km: "ខ្មែរ",
		lo: "ລາວ",
		mk: "Македонски",
		mn: "Монгол",
		my: "မြန်မာ",
		ne: "नेपाली",
		nn: "Norsk nynorsk",
		"pt-BR": "Português (Brasil)",
		"pt-PT": "Português (Portugal)",
		si: "සිංහල",
		sq: "Shqip",
		zu: "isiZulu"
	};
	/** The name `code`'s language has in itself, as far as it is known. */
	function ownName(code) {
		if (Object.hasOwn(OWN_NAMES, code)) return OWN_NAMES[code];
		let name = code;
		try {
			name = new Intl.DisplayNames([code, "en"], { type: "language" }).of(code) ?? code;
		} catch {}
		return CASED.test(name) ? name.charAt(0).toLocaleUpperCase([code, "en"]) + name.slice(1) : name;
	}
	function nameOf(value, code) {
		if (typeof value !== "string") return ownName(code);
		return [...value.replace(/\s+/g, " ").replace(HIDDEN_ALL, "").trim()].slice(0, MAX_NAME).join("").trim() || ownName(code);
	}
	function jsonOf(text) {
		const json = text.replace(/^\uFEFF/, "");
		try {
			return JSON.parse(json);
		} catch (e) {
			const at = e instanceof Error ? /\bposition (\d+)/.exec(e.message)?.[1] : void 0;
			const line = at && json.slice(0, Number(at)).split("\n").length;
			throw line ? new LanguageFileError("languageFile.notJsonLine", { line }) : new LanguageFileError("languageFile.notJson");
		}
	}
	/** The language file `text` holds. Throws a LanguageFileError when it isn't one
	*  Safelight can use; the texts themselves are judged by reviewText. */
	function parseLanguageFile(text) {
		if (text.length > 8388608) throw new LanguageFileError("languageFile.tooLarge");
		return languageFileOf(jsonOf(text));
	}
	/** The language file `data`, read from JSON or from text, holds. */
	function languageFileOf(data) {
		if (!isObject(data) || typeof data.safelightLanguage !== "number") throw new LanguageFileError("languageFile.notOne");
		if (data.safelightLanguage > FORMAT) throw new LanguageFileError("languageFile.newer");
		const code = canonicalTag(data.code);
		if (!code) throw new LanguageFileError("languageFile.noCode");
		if (code === "en") throw new LanguageFileError("languageFile.english");
		return {
			code,
			name: nameOf(data.name, code),
			madeWith: typeof data.madeWith === "string" && /^[\w.+-]{1,40}$/.test(data.madeWith) ? data.madeWith : null,
			texts: entriesOf(data.texts),
			systemTexts: entriesOf(data.systemTexts),
			extensions: isObject(data.extensions) ? Object.fromEntries(Object.entries(data.extensions).map(([id, entries]) => [id, entriesOf(entries)])) : {}
		};
	}
	function problemRemark(problem) {
		if (problem.kind !== "placeholders") return { key: `languageFile.problem.${problem.kind}` };
		return problem.names ? {
			key: "languageFile.problem.placeholders",
			values: { names: problem.names }
		} : { key: "languageFile.problem.noPlaceholders" };
	}
	var formsOf = (message) => typeof message === "string" ? [["other", message]] : Object.entries(message).filter((f) => typeof f[1] === "string");
	function sameMessage(a, b) {
		if (typeof a === "string" || typeof b === "string") return a === b;
		const forms = new Map(formsOf(a));
		const others = formsOf(b);
		return forms.size === others.length && others.every(([form, text]) => forms.get(form) === text);
	}
	var names = (message) => placeholders(message).map((n) => `{${n}}`).join(", ");
	var COUNTED_TO = 200;
	/** The plural forms `language` gives whole numbers, in Intl's order. Intl also
	*  lists forms only fractions and millions take, which no text here needs. */
	function countingForms(language) {
		const rules = new Intl.PluralRules([language, "en"]);
		const used = /* @__PURE__ */ new Set();
		for (let n = 0; n <= COUNTED_TO; n++) used.add(rules.select(n));
		used.add("other");
		return [
			"zero",
			"one",
			"two",
			"few",
			"many",
			"other"
		].filter((form) => used.has(form));
	}
	/** `translation` without the forms left empty: null when nothing is filled in,
	*  or what keeps it from being a message. */
	function filledIn(translation) {
		if (translation === void 0 || translation === null) return null;
		if (typeof translation === "string") return translation.trim() === "" ? null : translation;
		if (!isObject(translation)) return { kind: "shape" };
		const filled = Object.entries(translation).filter(([, text]) => typeof text !== "string" || text.trim() !== "");
		if (filled.length === 0) return null;
		const message = Object.fromEntries(filled);
		if (isMessage(message)) return message;
		return isMessage({
			other: "",
			...message
		}) ? { kind: "other" } : { kind: "shape" };
	}
	var isProblem = (v) => isObject(v) && "kind" in v;
	/** More than any language counts with, and the exact numbers a text may word apart. */
	var MAX_FORMS = 12;
	var MAX_FORM_NAME = 8;
	function problemWith(message, english) {
		const forms = formsOf(message);
		if (forms.length > MAX_FORMS || forms.some(([form]) => form.length > MAX_FORM_NAME)) return { kind: "shape" };
		if (names(message) !== names(english)) return {
			kind: "placeholders",
			names: names(english)
		};
		const longest = Math.max(...formsOf(english).map(([, text]) => text.length));
		const texts = forms.map(([, text]) => text);
		if (texts.some((text) => text.length > longest * 4 + 100)) return { kind: "long" };
		return texts.some((text) => HIDDEN.test(text)) ? { kind: "characters" } : null;
	}
	var isBlank = (english) => typeof english === "string" && english.trim() === "";
	/** What a file's `entry` gives for a text whose English is `english` now. One
	*  translated from an earlier English is used while it has today's placeholders. */
	function reviewText(english, entry, language) {
		if (isBlank(english)) {
			const text = entry?.translation;
			return typeof text === "string" && !problemWith(text, english) ? {
				message: text,
				state: "done"
			} : { state: "done" };
		}
		const message = filledIn(entry?.translation);
		if (!entry || message === null) return { state: "missing" };
		if (isProblem(message)) return {
			state: "refused",
			problem: message
		};
		const from = entry.was ?? entry.english;
		const problem = problemWith(message, from);
		if (problem) return {
			state: "refused",
			problem
		};
		if (!sameMessage(from, english)) return problemWith(message, english) ? { state: "changed" } : {
			message,
			state: "changed"
		};
		return {
			message,
			state: !(typeof english !== "string" && typeof message !== "string") || countingForms(language).every((form) => Object.hasOwn(message, form)) ? "done" : "missing"
		};
	}
	/** The empty place for a translation of `english`: with plural forms, one for
	*  each form `language` counts with and each exact number English words apart. */
	function languageTemplate(english, language) {
		if (typeof english === "string") return isBlank(english) ? english : "";
		const exact = Object.keys(english).filter((form) => form.startsWith("="));
		return Object.fromEntries([...exact, ...countingForms(language)].map((form) => [form, ""]));
	}
	var LEFT_TO_DO = [
		"refused",
		"missing",
		"changed",
		"done"
	];
	function written$1(source, language, explain) {
		const { english, entry, shipped } = source;
		const { state, problem } = reviewText(english, entry, language);
		if (state === "missing" && shipped !== void 0) return ["done", {
			english,
			translation: shipped
		}];
		const template = languageTemplate(english, language);
		const given = entry?.translation;
		if (state === "refused" && problem) return [state, {
			english,
			translation: given,
			problem: explain(problem)
		}];
		if (state === "missing" && isObject(given) && isObject(template)) return [state, {
			english,
			translation: {
				...template,
				...given
			}
		}];
		if (state === "missing" || given === void 0) return [state, {
			english,
			translation: shipped ?? template
		}];
		return [state, state === "changed" ? {
			english,
			translation: given,
			was: entry?.was ?? entry?.english
		} : {
			english,
			translation: given
		}];
	}
	/** The texts as a file holds them, what is left to do first. */
	function section(sources, language, explain) {
		const entries = sources.map((source) => [source.key, ...written$1(source, language, explain)]);
		return Object.fromEntries(LEFT_TO_DO.flatMap((state) => entries.filter((e) => e[1] === state).map(([key, , entry]) => [key, entry])));
	}
	/** A language file to translate in, or to go on translating in. */
	function languageFileText(file) {
		const { code, name, about, madeWith, explain } = file;
		return `${JSON.stringify({
			safelightLanguage: FORMAT,
			about,
			code,
			name,
			madeWith,
			texts: section(file.texts, code, explain),
			systemTexts: section(file.systemTexts, code, explain),
			extensions: Object.fromEntries(Object.entries(file.extensions).map(([id, sources]) => [id, section(sources, code, explain)]))
		}, null, 2)}\n`;
	}
	//#endregion
	//#region src/i18n/locale-source.ts
	var SPACE = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
	var TEXT = /"(?:[^"\\\n\r]|\\.)*"/y;
	var NAME = /[A-Za-z_$][\w$]*/y;
	/** The value written in `source` at `start`. Throws where it isn't a plain one. */
	function readValue(source, start) {
		let at = start;
		const take = (pattern) => {
			pattern.lastIndex = at;
			const found = pattern.exec(source)?.[0] ?? null;
			at += found?.length ?? 0;
			return found;
		};
		const skip = () => void take(SPACE);
		const fail = (wanted) => {
			throw new Error(`line ${source.slice(0, at).split("\n").length}: expected ${wanted}`);
		};
		const expect = (char) => source[at] === char ? at++ : fail(`"${char}"`);
		/** What stands between the bracket at `at` and `close`, a comma after each. */
		const list = (close, one) => {
			at++;
			for (skip(); source[at] !== close; skip()) {
				one();
				skip();
				if (source[at] !== close) expect(",");
			}
			at++;
		};
		const value = () => {
			const from = at;
			if (source[at] === "{") {
				const fields = /* @__PURE__ */ new Map();
				list("}", () => {
					const quoted = take(TEXT);
					const key = quoted === null ? take(NAME) ?? fail("a key") : JSON.parse(quoted);
					skip();
					expect(":");
					skip();
					fields.set(key, value());
				});
				return {
					start: from,
					end: at,
					value: Object.fromEntries([...fields].map(([key, v]) => [key, v.value])),
					fields
				};
			}
			if (source[at] === "[") {
				const items = [];
				list("]", () => void items.push(value()));
				return {
					start: from,
					end: at,
					value: items.map((v) => v.value),
					items
				};
			}
			const text = take(TEXT);
			if (text !== null) return {
				start: from,
				end: at,
				value: JSON.parse(text)
			};
			if (take(NAME) === "true") return {
				start: from,
				end: at,
				value: true
			};
			at = from;
			return fail("a plain value");
		};
		skip();
		return value();
	}
	var DECLARED = /^export (?:default|const LANGUAGES =) /m;
	/** The value a locale file exports: one of src/i18n/locales, the list of
	*  languages, or a JSON file. */
	function exported(source) {
		const declared = DECLARED.exec(source);
		return readValue(source, declared ? declared.index + declared[0].length : 0);
	}
	/** The value a locale file holds. */
	var readLocale = (source) => exported(source).value;
	var PLAIN_KEY = /^[A-Za-z]+$/;
	/** `text` between straight double quotes, as TypeScript and JSON both read it. */
	var quoted = (text) => JSON.stringify(text).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
	function written(message) {
		if (typeof message === "string") return quoted(message);
		return `{ ${Object.entries(message).map(([form, text]) => `${PLAIN_KEY.test(form) ? form : quoted(form)}: ${quoted(text ?? "")}`).join(", ")} }`;
	}
	/** `source`, a locale file, with `texts` in place: a text it has is replaced where
	*  it stands, and a new one goes after the one before it in `order`. */
	function withTexts(source, texts, order) {
		const table = exported(source);
		const fields = table.fields ?? /* @__PURE__ */ new Map();
		const edits = [];
		let after = null;
		for (const key of order) {
			const field = fields.get(key);
			const message = texts.get(key);
			if (message !== void 0) {
				const text = written(message);
				if (field) edits.push({
					at: field.start,
					until: field.end,
					text
				});
				else {
					const at = after?.end ?? table.start + 1;
					edits.push({
						at,
						until: at,
						text: after ? `,\n  ${quoted(key)}: ${text}` : `\n  ${quoted(key)}: ${text},`
					});
				}
			}
			after = field ?? after;
		}
		return edits.map((edit, n) => ({
			...edit,
			n
		})).sort((a, b) => b.at - a.at || b.n - a.n).reduce((file, { at, until, text }) => file.slice(0, at) + text + file.slice(until), source);
	}
	/** A new translation of one area of the interface. `notice` is the copyright
	*  notice its English file starts with. */
	var newLocale = (notice, texts) => `${notice}
import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
${[...texts].map(([key, message]) => `  ${quoted(key)}: ${written(message)},\n`).join("")}} satisfies Translation<typeof en>;
`;
	/** The list of languages with `language` as its line for that code, or as a new one
	*  at the end. */
	function withLanguage(source, language) {
		const list = exported(source);
		const line = `{ ${Object.entries(language).filter(([, value]) => value !== void 0).map(([key, value]) => `${key}: ${Array.isArray(value) ? `[${value.map(quoted).join(", ")}]` : typeof value === "string" ? quoted(value) : String(value)}`).join(", ")} }`;
		const has = list.items?.find((item) => item.fields?.get("code")?.value === language.code);
		return has ? source.slice(0, has.start) + line + source.slice(has.end) : `${source.slice(0, list.end - 1)}  ${line},\n${source.slice(list.end - 1)}`;
	}
	//#endregion
	//#region src/i18n/other-languages.ts
	/** Languages to offer for a translation, in the app and on the website; any other
	*  code works too. */
	var OTHER_LANGUAGES = "af ar az be bg bn bs ca cs cy da el en-GB en-US eo es es-419 et eu fa fi fil fr-CA ga gl gu he hi hr hu hy id is it ja ka kk km kn ko lo lt lv mk ml mn mr ms my nb ne nl nn pa pl pt-BR pt-PT ro ru si sk sl sq sr-Cyrl sr-Latn sv sw ta te th tr uk ur uz vi zh-Hant-HK zu".split(" ");
	//#endregion
	//#region src/i18n/sent-as-text.ts
	/** What a sender agrees to. A mail has it in its text. */
	var LICENCE_SENTENCE = "These texts are mine to share, and may be used under Safelight's licence, the GPL v3.";
	var TITLE = "Corrections for Safelight:";
	var END = "[end]";
	var CREDIT = "Name for the credits:";
	var LINE_BREAK = "↵";
	var EDGE_SPACE = "␣";
	var onOneLine = (text) => text.replace(/^ | $/g, EDGE_SPACE).replace(/\n/g, LINE_BREAK);
	var asItWas = (line) => line.trim().replaceAll(EDGE_SPACE, " ").replaceAll(LINE_BREAK, "\n");
	var linesOf = (label, message) => typeof message === "string" ? [`${label}: ${onOneLine(message)}`] : Object.entries(message).map(([form, text]) => `${label} (${form}): ${onOneLine(text ?? "")}`);
	function correctionsText({ code, name }, texts) {
		const blocks = texts.map(({ key, english, after }) => [
			`[${key}]`,
			...linesOf("English", english),
			...linesOf("New", after)
		].join("\n"));
		return [
			`${TITLE} ${name} (${code})`,
			...blocks,
			END
		].join("\n\n");
	}
	/** The whole text of a mail around `body`: the corrections, or what is attached. */
	var mailText = ({ credit, body }) => [body, [credit && `${CREDIT} ${credit}`, LICENCE_SENTENCE].filter(Boolean).join("\n")].join("\n\n");
	var HEAD = /^Corrections for Safelight: (.+) \(([A-Za-z0-9-]+)\)$/;
	var KEY = /^\[([\w.-]+)\]$/;
	var FIELD = /^(English|New)(?: \(([a-z]+|=\d+)\))?: ?(.*)$/;
	var WHOLE = "";
	var UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3000-\u303F\uFF00-\uFFEF]/u;
	var joined = (line, next) => line.endsWith(" ") || UNSPACED.test(line.slice(-1)) && UNSPACED.test(next.slice(0, 1)) ? line + next : `${line} ${next}`;
	var messageOf = (forms) => {
		const whole = forms.get(WHOLE);
		return whole === void 0 ? Object.fromEntries([...forms].map(([form, line]) => [form, asItWas(line)])) : asItWas(whole);
	};
	function correctionsIn(lines) {
		const start = lines.findIndex((line) => HEAD.test(line.trim()));
		const [, name, code] = HEAD.exec(lines[start]?.trim() ?? "") ?? [];
		if (!code) return null;
		const written = /* @__PURE__ */ new Map();
		let text = null;
		let open = null;
		for (const line of lines.slice(start + 1)) {
			const said = line.trim();
			if (said === END) {
				const entries = Object.fromEntries([...written].map(([key, { english, translation }]) => [key, {
					english: messageOf(english),
					translation: messageOf(translation)
				}]));
				return languageFileOf({
					safelightLanguage: 1,
					code,
					name,
					texts: entries,
					systemTexts: entries
				});
			}
			const key = KEY.exec(said)?.[1];
			const [, label, form = WHOLE, value = ""] = FIELD.exec(line.trimStart()) ?? [];
			const forms = label && text ? label === "New" ? text.translation : text.english : void 0;
			if (key !== void 0) {
				text = {
					english: /* @__PURE__ */ new Map(),
					translation: /* @__PURE__ */ new Map()
				};
				written.set(key, text);
				open = null;
			} else if (said === "") open = null;
			else if (forms && !forms.has(form)) {
				forms.set(form, value);
				open = {
					forms,
					form
				};
			} else if (open) open.forms.set(open.form, joined(open.forms.get(open.form) ?? "", line.trimStart()));
		}
		throw new Error(`The corrections were cut short: the line ${END} at their end is missing.`);
	}
	/** Far more than the website lets anyone paste. */
	var MAX_SENT = 1e5;
	/** What someone sent as text: a mail, or the corrections alone. Throws when they
	*  are cut short or are for a language Safelight can't take. */
	function readSentText(sent) {
		if (sent.length > MAX_SENT) throw new Error("The text is too long for a few corrections. Send a language file instead.");
		const lines = sent.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map((line) => line.replace(/^(?:> ?)+/, ""));
		const credit = lines.findLast((line) => line.startsWith(CREDIT));
		return {
			corrections: correctionsIn(lines),
			credit: credit?.slice(21).trim() ?? "",
			licensed: lines.join(" ").replace(/\s+/g, " ").includes(LICENCE_SENTENCE)
		};
	}
	//#endregion
	//#region src/i18n/language-review.ts
	var entryOf = (entries, key) => Object.hasOwn(entries, key) ? entries[key] : void 0;
	/** Judge `file` against `english`. With `corrects`, it changes a language
	*  Safelight comes with, so a text it doesn't have isn't missing. */
	function reviewLanguage(file, english, corrects) {
		const own = [];
		const refused = [];
		const counts = {
			done: 0,
			missing: 0,
			changed: 0,
			refused: 0
		};
		for (const from of ["texts", "systemTexts"]) for (const [key, source] of Object.entries(english[from])) {
			const entry = entryOf(file[from], key);
			if (source === void 0 || corrects && !entry) continue;
			const reviewed = reviewText(source, entry, file.code);
			const text = from === "systemTexts" && typeof reviewed.message === "object" ? {
				state: "refused",
				problem: { kind: "shape" }
			} : reviewed;
			counts[text.state]++;
			if (text.problem) refused.push({
				extension: null,
				key,
				problem: text.problem
			});
			own.push({
				...text,
				from,
				key,
				english: source
			});
		}
		for (const [extension, entries] of Object.entries(file.extensions)) for (const [key, entry] of Object.entries(entries)) {
			const { state, problem } = reviewText(entry.english, entry, file.code);
			if (problem) refused.push({
				extension,
				key,
				problem
			});
			if (corrects && state === "done") counts.done++;
		}
		return {
			own,
			total: Object.keys(english.texts).length + Object.keys(english.systemTexts).length,
			done: counts.done,
			missing: counts.missing,
			changed: counts.changed,
			refused
		};
	}
	//#endregion
	//#region src/i18n/sent-translation.ts
	/** How much of Safelight's own texts a new language needs to come with it. */
	var SHIPS_FROM = .8;
	var ownValue = (texts, key) => Object.hasOwn(texts, key) ? texts[key] : void 0;
	/** Judge `file` for a place beside `english`. `has` is what Safelight says in that
	*  language now, when it comes with it. A text translated from English that has
	*  changed since is left out. */
	function judgeSent(file, english, has) {
		const review = reviewLanguage(file, english, has !== void 0);
		const texts = review.own.flatMap(({ from, key, state, message, english: source }) => {
			if (message === void 0 || state === "changed") return [];
			const before = has && ownValue(has.texts[from], key);
			if (before !== void 0 && sameMessage(before, message)) return [];
			return [{
				from,
				key,
				english: source,
				...before === void 0 ? {} : { before },
				after: message
			}];
		});
		return {
			language: has?.language,
			review,
			texts,
			sameAsEnglish: texts.filter((text) => sameMessage(text.after, text.english)).length,
			needed: has ? 0 : Math.max(0, Math.ceil(review.total * SHIPS_FROM) - review.done)
		};
	}
	//#endregion
	//#region src/i18n/translation-rules.ts
	/** The folders of src/i18n/locales, as a page can't list them. */
	var AREAS = "actions common controls develop dialogs dock export extensions kit language naming notices palette photos preferences prefs-interface prefs-library prefs-more project settings shell shortcuts store welcome workspace".split(" ");
	var problemText = (problem) => remarkInEnglish(problemRemark(problem));
	var TRANSLATION_RULES = {
		ABOUT: [
			"write",
			"quotes",
			"braces",
			"plurals",
			"order",
			"load"
		].map((about) => remarkInEnglish({ key: `languageFile.about.${about}` })),
		AREAS,
		LICENCE_SENTENCE,
		MAX_FILE_BYTES,
		OTHER_LANGUAGES,
		SHIPS_FROM,
		SOURCE_LANGUAGE: "en",
		LanguageFileError,
		canonicalTag,
		correctionsText,
		judgeSent,
		languageFileOf,
		languageFileText,
		languageTemplate,
		mailText,
		newLocale,
		ownName,
		parseLanguageFile,
		/** Why a text can't be used, in English. */
		problemText,
		readLocale,
		readSentText,
		reviewText,
		sameMessage,
		withLanguage,
		withTexts
	};
	Object.assign(globalThis, { SafelightTranslationRules: TRANSLATION_RULES });
	//#endregion
})();
