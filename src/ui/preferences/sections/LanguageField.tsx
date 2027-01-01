// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Language: the language in use, the languages added
// from a file with how far along each is, and the file to translate in.

import { useEffect, useRef, useState } from "react";
import { listed, shownMessage, t, useT } from "@/i18n";
import { useAddedLanguages, type AddedLanguage } from "@/i18n/added-languages";
import {
  addLanguageFile,
  canAddLanguages,
  problemText,
  removeLanguage,
  saveLanguageTexts,
} from "@/i18n/kept-languages";
import { MAX_FILE_BYTES, ownName } from "@/i18n/language-file";
import type { RefusedText } from "@/i18n/language-review";
import { needingReader, useLanguageChoice } from "@/i18n/language-options";
import { canonicalTag, isRightToLeft, matchLanguage, offeredLanguages, SOURCE_LANGUAGE, systemLanguages } from "@/i18n/languages";
import { MessageError } from "@/i18n/message-error";
import { nativeFs } from "@/project/native-fs";
import { updateSettings, useSettings } from "@/state/settings-store";
import { confirmDialog } from "@/ui/components/ConfirmDialog";
import { Select, type SelectOption } from "@/ui/components/Select";
import { btnCls, labelCls, useFieldVisible } from "@/ui/preferences/fields";

/** Languages to start a file for; a file's own code can be any other. */
const OTHER_LANGUAGES =
  "af ar az be bg bn bs ca cs cy da el en-GB en-US eo es es-419 et eu fa fi fil fr-CA ga gl gu he hi hr hu hy id is it ja ka kk km kn ko lo lt lv mk ml mn mr ms my nb ne nl nn pa pl pt-BR pt-PT ro ru si sk sl sq sr-Cyrl sr-Latn sv sw ta te th tr uk ur uz vi zh-Hant-HK zu".split(
    " ",
  );

/** Checks a file and leads to the form that sends it in (site/translate.html). */
const SEND_URL = "https://anthonyreimche.github.io/SafeLight/site/translate.html";

const byName = (a: SelectOption, b: SelectOption) => a.label.localeCompare(b.label);

/** What to translate: the languages Safelight has, to correct, then the rest. */
function translatable(): { has: SelectOption[]; others: SelectOption[] } {
  const has = offeredLanguages()
    .filter((l) => l.code !== SOURCE_LANGUAGE)
    .map((l) => ({ value: l.code, label: l.name }));
  const others = OTHER_LANGUAGES.filter((code) => !has.some((o) => o.value === code)).map((code) => ({
    value: code,
    label: ownName(code),
  }));
  return { has, others: others.sort(byName) };
}

/** The language a person most likely translates into: one they use. */
function likelyLanguage({ has, others }: ReturnType<typeof translatable>, language: string): string {
  const codes = [...has, ...others].map((o) => o.value);
  const own = systemLanguages().filter((tag) => canonicalTag(tag)?.split("-")[0] !== SOURCE_LANGUAGE);
  for (const tag of [language, ...own]) {
    const code = matchLanguage(tag, codes);
    if (code) return code;
  }
  return codes[0];
}

async function readPickedFile(): Promise<string | null> {
  const fs = nativeFs();
  const picked = await fs?.pickFile?.([{ name: t("language.files"), extensions: ["json"] }]);
  if (!fs || !picked) return null;
  const { size } = await fs.read(picked, { start: 0, end: 0 });
  if (size > MAX_FILE_BYTES) throw new MessageError("languageFile.tooLarge");
  return new TextDecoder().decode((await fs.read(picked)).data);
}

async function confirmRemove(language: AddedLanguage): Promise<void> {
  const confirmed = await confirmDialog({
    title: removeLabel(language),
    message: t("language.remove.message"),
    confirmLabel: t("common.remove"),
    variant: "danger",
  });
  if (confirmed) await removeLanguage(language.code);
}

const removeLabel = ({ corrects, name }: AddedLanguage): string =>
  t(corrects ? "language.removeCorrections" : "language.remove", { name });

export function LanguageField() {
  const t = useT();
  const { options, chosen } = useLanguageChoice();
  const added = useAddedLanguages((s) => s.languages);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  if (!useFieldVisible(t("language.label"), t("language.search"))) return null;

  const run = async (task: () => Promise<unknown>) => {
    setFailure(null);
    try {
      await task();
    } catch (e) {
      if (mounted.current) setFailure(e);
    }
  };
  const add = () =>
    run(async () => {
      const text = await readPickedFile();
      if (text !== null) await addLanguageFile(text);
    });

  const unread = needingReader();
  const sendTitle = [
    t("language.send.title"),
    unread.length > 0 && t("language.send.needed", { languages: listed(unread) }),
  ].filter(Boolean).join("\n\n");

  return (
    <div>
      <div className={labelCls}>{t("language.label")}</div>
      <div className="mt-1.5">
        <Select
          value={chosen}
          onChange={(v) => updateSettings({ language: options.find((o) => o.value === v)?.value })}
          ariaLabel={t("language.label")}
          title={[t("language.tooltip"), options.find((o) => o.value === chosen)?.note].filter(Boolean).join("\n\n")}
          className="w-full"
          options={options}
        />
      </div>
      {canAddLanguages() && (
        <>
          {added.length > 0 && (
            <ul aria-label={t("language.added")} className="mt-2 overflow-hidden rounded border border-border">
              {added.map((l) => (
                <AddedLanguageRow key={l.code} language={l} onRemove={() => void run(() => confirmRemove(l))} />
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" onClick={() => void add()} title={t("language.add.title")} className={btnCls}>
              {t("language.add")}
            </button>
            <button
              type="button"
              onClick={() => setSaving(!saving)}
              aria-expanded={saving}
              title={t("language.saveTexts.title")}
              className={btnCls}
            >
              {t("language.saveTexts")}
            </button>
            <a href={SEND_URL} target="_blank" rel="noreferrer" title={sendTitle} className={btnCls}>
              {t("language.send")}
            </a>
          </div>
          {saving && <SaveTexts onSave={(code) => void run(() => saveLanguageTexts(code))} />}
          {failure !== null && (
            <p role="alert" className="mt-1 text-[10px] leading-relaxed text-danger">
              {failure instanceof MessageError
                ? shownMessage(failure)
                : t("languageFile.failed", { reason: shownMessage(failure) })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function SaveTexts({ onSave }: { onSave: (code: string) => void }) {
  const t = useT();
  const language = useSettings((s) => s.language);
  const groups = translatable();
  const [code, setCode] = useState(() => likelyLanguage(groups, language));
  return (
    <div className="mt-2 flex items-center gap-1.5">
      <Select
        value={code}
        onChange={setCode}
        ariaLabel={t("language.saveTexts")}
        className="min-w-0 flex-1"
        groups={[{ items: groups.has }, { items: groups.others }]}
      />
      <button type="button" onClick={() => onSave(code)} className={btnCls}>
        {t("common.save")}
      </button>
    </div>
  );
}

function AddedLanguageRow({ language, onRemove }: { language: AddedLanguage; onRemove: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { name, corrects, file, total, done, missing, changed, refused } = language;
  const extensions = Object.keys(file.extensions).length;
  const detail = [
    file.madeWith && t("language.detail.madeWith", { version: file.madeWith }),
    missing > 0 && t("language.detail.missing", { count: missing }),
    changed > 0 && t(corrects ? "language.detail.changedOwn" : "language.detail.changed", { count: changed }),
    extensions > 0 && t("language.detail.extensions", { count: extensions }),
    isRightToLeft(file.code) && t("language.detail.rightToLeft"),
  ].filter(Boolean);
  const progress = [
    corrects ? t("language.corrections", { count: done }) : t("language.progress", { done, total }),
    changed > 0 && t("language.toCheck", { count: changed }),
  ].filter(Boolean);
  return (
    <li className="border-t border-border-subtle first:border-t-0">
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <div className="min-w-0 flex-1" title={detail.join("\n")}>
          <div className="truncate text-[11px] text-text-secondary">
            {name}
          </div>
          <div className="text-[10px] text-text-muted">{progress.join(" · ")}</div>
        </div>
        {refused.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            title={t("language.notUsed.title")}
            className={btnCls}
          >
            {t("language.notUsed", { count: refused.length })}
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          title={removeLabel(language)}
          aria-label={removeLabel(language)}
          className="rounded px-1.5 py-0.5 text-[12px] leading-none text-text-muted hover:bg-surface-4 hover:text-text-primary"
        >
          ×
        </button>
      </div>
      {open && refused.length > 0 && <RefusedTexts texts={refused} />}
    </li>
  );
}

const SHOWN_TEXTS = 200;

function RefusedTexts({ texts }: { texts: readonly RefusedText[] }) {
  return (
    <ul className="max-h-40 overflow-y-auto border-t border-border-subtle px-2 py-1 text-[10px] leading-relaxed text-text-muted">
      {texts.slice(0, SHOWN_TEXTS).map(({ extension, key, problem }) => (
        <li key={`${extension ?? ""}/${key}`} className="break-words">
          <span className="text-text-secondary">{extension ? `${extension} · ${key}` : key}</span>: {problemText(problem)}
        </li>
      ))}
    </ul>
  );
}
