// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Report an issue: the user writes a title and what happened; everything
// Anthony needs to reproduce it (versions, graphics, extensions, the open
// photo, recent errors) is already filled in below, as editable text the user
// can check, change, clear or leave out. Nothing is sent from here: Open on
// GitHub opens the browser on a prefilled new issue, and Copy report covers
// people without a GitHub account.

import { useEffect, useId, useMemo, useState } from "react";
import { ModalWindow } from "@/ui/components/ModalWindow";
import { Button, TextArea, TextInput } from "@/extensions/ui-kit";
import { labelCls } from "@/extensions/SettingsFieldList";
import { suspendShortcuts } from "@/state/keybindings-store";
import { openUrl } from "@/update/update-checker";
import { collectReportSections, reportRedactor } from "@/diagnostics/collect";
import { readAppVersion } from "@/diagnostics/environment";
import { clearErrorLog } from "@/diagnostics/error-log";
import {
  MAX_TITLE,
  SECURITY_URL,
  fitReportToUrl,
  renderCopyText,
  type FittedReport,
  type ReportInput,
  type ReportSection,
  type SectionId,
} from "@/diagnostics/report-markdown";
import {
  clearReportDraft,
  closeReportIssue,
  openIssue,
  setReportDraft,
  useReportIssue,
} from "./report-issue-store";
import { useT, type CoreKey, type MessageValues, type Translate } from "@/i18n";

const CONTACT_EMAIL = "anthonyreimche@gmail.com";
const BOX =
  "flex max-h-[90%] w-[680px] max-w-[94%] flex-col overflow-hidden rounded-lg border border-border bg-surface-1 shadow-2xl";

const pasteKey = (): string => (window.safelightNative?.platform === "darwin" ? "⌘V" : "Ctrl+V");

async function copyImage(png: Blob): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch {
    return false;
  }
}

/** The note for what the link leaves out, by what it cuts: errors, sections,
 *  the description. Each a whole message, so a language can order its parts. */
const LINK_NOTES: Partial<Record<`${boolean}-${boolean}-${boolean}`, CoreKey>> = {
  "true-false-false": "dialogs.report.link.errors",
  "false-true-false": "dialogs.report.link.sections",
  "false-false-true": "dialogs.report.link.description",
  "true-true-false": "dialogs.report.link.errorsSections",
  "true-false-true": "dialogs.report.link.errorsDescription",
  "false-true-true": "dialogs.report.link.sectionsDescription",
  "true-true-true": "dialogs.report.link.all",
};

function fitNote(fitted: FittedReport, sections: readonly ReportSection[], t: Translate): string | null {
  if (!fitted.fits) return t("dialogs.report.tooLong");
  const labels = fitted.cutSections.map((id) => sections.find((s) => s.id === id)?.label ?? id);
  const key = LINK_NOTES[`${fitted.omittedEntries > 0}-${labels.length > 0}-${fitted.cutDescription}`];
  return key
    ? t(key, { count: fitted.omittedEntries, sections: labels.join(t("dialogs.report.listSeparator")) })
    : null;
}

interface Status {
  key: CoreKey;
  values?: MessageValues;
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function ReportIssueDialog() {
  const open = useReportIssue((s) => s.open);
  return open ? <ReportIssueWindow /> : null;
}

function ReportIssueWindow() {
  const prefill = useReportIssue((s) => s.prefill);
  const screenshot = useReportIssue((s) => s.screenshot);
  const draft = useReportIssue((s) => s.draft);
  const [sections, setSections] = useState<ReportSection[] | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<SectionId>>(new Set());
  const [edited, setEdited] = useState<ReadonlySet<SectionId>>(new Set());
  const [attach, setAttach] = useState(false);
  const [appVersion, setAppVersion] = useState(__APP_VERSION__);
  const [status, setStatus] = useState<Status | null>(null);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const includedId = useId();
  const t = useT();

  // A crash title comes from the error message, which can hold a path.
  useEffect(() => {
    if (prefill?.title) setReportDraft({ title: reportRedactor()(prefill.title) });
  }, [prefill]);

  useEffect(() => {
    let live = true;
    collectReportSections(prefill).then(
      (s) => live && setSections(s),
      (e: unknown) => {
        if (!live) return;
        setSections([]);
        setStatus({ key: "dialogs.report.collectFailed", values: { error: errorText(e) } });
      },
    );
    void readAppVersion().then((v) => live && setAppVersion(v));
    return () => {
      live = false;
    };
  }, [prefill]);

  // Typing here must not reach the app's shortcuts (Ctrl+Z would undo the edit
  // behind the dialogue), and with them paused the shared Esc stack is too.
  useEffect(() => {
    const releaseShortcuts = suspendShortcuts();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeReportIssue();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseShortcuts();
    };
  }, []);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!screenshot) return;
    const url = URL.createObjectURL(screenshot);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [screenshot]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const input: ReportInput = useMemo(
    () => ({
      title: draft.title.trim(),
      description: draft.description,
      sections: sections ?? [],
      appVersion,
      screenshot: attach && screenshot !== null,
      pasteKey: pasteKey(),
    }),
    [draft, sections, appVersion, attach, screenshot],
  );
  const fitted = useMemo(() => fitReportToUrl(input), [input]);
  const note = sections ? fitNote(fitted, sections, t) : null;
  const ready = sections !== null && draft.title.trim() !== "" && draft.description.trim() !== "";
  // Left unfilled, the placeholder marks where the address goes in its own span.
  const [beforeEmail, afterEmail = ""] = t("dialogs.report.nothingSent").split("{email}");

  const updateSection = (id: SectionId, patch: Partial<ReportSection>) =>
    setSections((list) => list && list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const editText = (id: SectionId, text: string) => {
    updateSection(id, { text });
    setEdited((set) => new Set(set).add(id));
  };
  const toggleExpanded = (id: SectionId) =>
    setExpanded((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const send = async () => {
    setSending(true);
    setStatus(null);
    const wantsShot = attach && screenshot !== null;
    const shotCopied = wantsShot && (await copyImage(screenshot));
    const confirmed = await openIssue({ ...input, screenshot: shotCopied });
    if (!confirmed) {
      setStatus({ key: "dialogs.report.browserUnconfirmed" });
      setSending(false);
      return;
    }
    if (wantsShot && !shotCopied) {
      setStatus({ key: "dialogs.report.screenshotNotAttached" });
      setSending(false);
      return;
    }
    closeReportIssue();
    clearReportDraft();
  };

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(renderCopyText(input));
      setCopied(true);
    } catch (e) {
      setStatus({ key: "dialogs.report.clipboardFailed", values: { error: errorText(e) } });
    }
  };

  const copyScreenshot = async () => {
    if (screenshot && !(await copyImage(screenshot))) setStatus({ key: "dialogs.report.screenshotNotCopied" });
  };

  return (
    <ModalWindow title={t("shell.reportIssue")} sizeKey="report-issue" onClose={closeReportIssue} boxClassName={BOX}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="space-y-1">
          <label htmlFor={titleId} className={labelCls}>
            {t("dialogs.report.titleLabel")}
          </label>
          <TextInput
            id={titleId}
            autoFocus
            maxLength={MAX_TITLE}
            value={draft.title}
            onChange={(title) => setReportDraft({ title })}
            placeholder={t("dialogs.report.titlePlaceholder")}
            spellCheck
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={descriptionId} className={labelCls}>
            {t("dialogs.report.descriptionLabel")}
          </label>
          <TextArea
            id={descriptionId}
            rows={6}
            value={draft.description}
            onChange={(description) => setReportDraft({ description })}
            placeholder={t("dialogs.report.descriptionPlaceholder")}
            spellCheck
          />
        </div>

        {screenshot && (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-text-primary">
              <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
              {t("dialogs.report.attach")}
            </label>
            {attach && previewUrl && (
              <div className="flex items-start gap-3">
                <img
                  src={previewUrl}
                  alt={t("dialogs.report.screenshotAlt")}
                  className="max-h-32 max-w-[45%] rounded border border-border"
                />
                <div className="space-y-2 text-[10px] leading-relaxed text-text-muted">
                  <p>{t("dialogs.report.screenshotNote", { key: pasteKey() })}</p>
                  <Button size="sm" onClick={() => void copyScreenshot()}>
                    {t("dialogs.report.copyImage")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <section aria-labelledby={includedId} className="space-y-1.5">
          <h3 id={includedId} className={labelCls}>
            {t("dialogs.report.included")}
          </h3>
          {sections === null ? (
            <p className="text-[11px] text-text-muted">{t("dialogs.report.collecting")}</p>
          ) : (
            sections.map((s) => (
              <SectionRow
                key={s.id}
                section={s}
                expanded={expanded.has(s.id)}
                edited={edited.has(s.id)}
                onInclude={(include) => updateSection(s.id, { include })}
                onToggle={() => toggleExpanded(s.id)}
                onText={(text) => editText(s.id, text)}
                onDeleteLog={() => {
                  clearErrorLog();
                  editText(s.id, "");
                }}
              />
            ))
          )}
          <p className="text-[10px] leading-relaxed text-text-muted">{t("dialogs.report.privacy")}</p>
        </section>
      </div>

      <div className="shrink-0 space-y-2 border-t border-border bg-surface-2 px-4 py-3">
        <p className="text-[10px] leading-relaxed text-text-muted">
          {beforeEmail}
          <span className="select-text text-text-secondary">{CONTACT_EMAIL}</span>
          {afterEmail}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => openUrl(SECURITY_URL)}
            className="shrink-0 text-[10px] text-text-muted underline hover:text-text-primary"
          >
            {t("dialogs.report.security")}
          </button>
          {note && <span className="ml-auto text-right text-[10px] text-text-muted">{note}</span>}
        </div>
        <div className="flex items-center justify-end gap-2">
          {status && (
            <span role="status" className="mr-auto text-[10px] text-text-secondary">
              {t(status.key, status.values)}
            </span>
          )}
          <Button disabled={!ready} onClick={() => void copyReport()}>
            {t(copied ? "dialogs.report.copied" : "dialogs.report.copyReport")}
          </Button>
          <Button variant="primary" disabled={!ready || !fitted.fits || sending} onClick={() => void send()}>
            {t("dialogs.report.openOnGitHub")}
          </Button>
        </div>
      </div>
    </ModalWindow>
  );
}

interface SectionRowProps {
  section: ReportSection;
  expanded: boolean;
  edited: boolean;
  onInclude: (include: boolean) => void;
  onToggle: () => void;
  onText: (text: string) => void;
  onDeleteLog: () => void;
}

function SectionRow({ section, expanded, edited, onInclude, onToggle, onText, onDeleteLog }: SectionRowProps) {
  const bodyId = useId();
  const t = useT();
  const named = { section: section.label };
  return (
    <div className="rounded border border-border-subtle">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[11px]">
          <input
            type="checkbox"
            checked={section.include}
            aria-label={t("dialogs.report.section.include", named)}
            onChange={(e) => onInclude(e.target.checked)}
          />
          <span className="shrink-0 text-text-primary">{section.label}</span>
          <span className="min-w-0 truncate text-text-muted">
            {edited ? t("dialogs.report.section.edited") : section.summary}
          </span>
        </label>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          aria-label={t(expanded ? "dialogs.report.section.hideNamed" : "dialogs.report.section.showNamed", named)}
          onClick={onToggle}
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-text-muted hover:bg-surface-3 hover:text-text-primary"
        >
          {t(expanded ? "dialogs.report.section.hide" : "dialogs.report.section.show")}
        </button>
      </div>
      {expanded && (
        <div id={bodyId} className="space-y-1.5 border-t border-border-subtle p-2">
          <TextArea
            mono
            rows={8}
            value={section.text}
            onChange={onText}
            aria-label={t("dialogs.report.section.text", named)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              aria-label={t("dialogs.report.section.clearNamed", named)}
              onClick={() => onText("")}
            >
              {t("dialogs.report.section.clear")}
            </Button>
            {section.id === "errors" && (
              <Button size="sm" variant="ghost" onClick={onDeleteLog}>
                {t("dialogs.report.deleteLog")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
