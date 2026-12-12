// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { openReportIssue } from "@/ui/components/report-issue-store";
import { openWhatsNew } from "@/whats-new/whats-new-store";
import { Field } from "@/ui/preferences/fields";
import { closePreferences } from "@/ui/preferences/preferences-store";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT, type CoreKey } from "@/i18n";

const LEGAL: [CoreKey, string][] = [
  ["prefs.about.legal.licence", "LICENSE"],
  ["prefs.about.legal.thirdParty", "THIRD-PARTY-NOTICES.md"],
  ["prefs.about.legal.privacy", "PRIVACY.md"],
  ["prefs.about.legal.trademarks", "TRADEMARKS.md"],
];

export function AboutSection() {
  const t = useT();
  const native = window.safelightNative;
  const repo = "https://github.com/anthonyreimche/SafeLight";
  const rows: { label: string; value: string }[] = [
    { label: t("prefs.about.version"), value: `v${__APP_VERSION__}` },
    ...(native
      ? [
          { label: "Electron", value: native.versions.electron },
          { label: "Chromium", value: native.versions.chrome },
          { label: t("prefs.about.platform"), value: native.platform },
        ]
      : [{ label: t("prefs.about.environment"), value: t("prefs.about.browserDev") }]),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-[15px] font-semibold tracking-wide text-text-primary">
          Safelight
        </div>
        <p className="mt-0.5 text-[11px] text-text-secondary">
          {t("prefs.about.tagline")}
        </p>
        <p className="mt-1.5 text-[11px] text-text-primary">
          {t("prefs.about.credit")}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
          {t("prefs.about.licence")}
        </p>
      </div>

      <table className="w-full text-[11px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-border-subtle">
              <td className="py-1 pr-3 text-text-muted">{r.label}</td>
              <td className="py-1 text-right font-medium text-text-primary tabular-nums">
                {r.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Field label={t("prefs.about.project")}>
        <a
          href={repo}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] text-slider-fill hover:underline"
        >
          {repo.replace("https://", "")}
        </a>
      </Field>

      <Field label={t("prefs.about.releaseNotes")}>
        <button
          type="button"
          onClick={() => {
            closePreferences();
            openWhatsNew();
          }}
          className="text-[11px] text-slider-fill hover:underline"
        >
          {t("prefs.about.whatsNew", { version: __APP_VERSION__ })}
        </button>
      </Field>

      <Field label={t("prefs.about.feedback")} hint={t("prefs.about.feedback.hint")}>
        <button
          type="button"
          onClick={() => {
            closePreferences();
            void openReportIssue();
          }}
          className="text-[11px] text-slider-fill hover:underline"
        >
          {t("prefs.about.reportIssue")}
        </button>
      </Field>

      <Field label={t("prefs.about.legal")}>
        <div className="flex flex-col gap-0.5">
          {LEGAL.map(([label, file]) => (
            <a
              key={file}
              href={`${repo}/blob/main/${file}`}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-slider-fill hover:underline"
            >
              {t(label)}
            </a>
          ))}
        </div>
      </Field>

      <p className="text-[10px] leading-relaxed text-text-muted">
        {t("prefs.about.copyright", { year: new Date().getFullYear() })}
      </p>
    </div>
  );
}

export const aboutSection: PrefSection = {
  id: "About",
  get label() {
    return t("prefs.section.about");
  },
  group: "General",
  keywords: ["version", "Electron", "Chromium", "Platform", "license", "licence"],
  render: () => <AboutSection />,
};
