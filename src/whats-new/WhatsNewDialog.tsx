// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What's new: the changelog's notes for the releases since the last launch,
// shown once after an update and from Preferences ▸ About.

import { useEffect } from "react";
import { Markdown } from "@/extensions/Markdown";
import { Button } from "@/extensions/ui-kit";
import { useLanguage, useT, type LanguageCode } from "@/i18n";
import { ModalWindow } from "@/ui/components/ModalWindow";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { openUrl } from "@/update/update-checker";
import type { ChangelogRelease } from "./changelog";
import { CHANGELOG_URL, closeWhatsNew, useWhatsNew } from "./whats-new-store";

const BOX =
  "flex max-h-[90%] w-[680px] max-w-[94%] flex-col overflow-hidden rounded-lg border border-border bg-surface-1 shadow-2xl";

const dateOf = (iso: string, language: LanguageCode): string => {
  const ms = Date.parse(`${iso}T12:00:00`);
  return Number.isFinite(ms)
    ? new Date(ms).toLocaleDateString(language === "en" ? "en-CA" : language, { year: "numeric", month: "short", day: "numeric" })
    : "";
};

export function WhatsNewDialog() {
  const releases = useWhatsNew((s) => s.releases);
  return releases ? <WhatsNewWindow releases={releases} /> : null;
}

function WhatsNewWindow({ releases }: { releases: ChangelogRelease[] }) {
  const t = useT();
  const language = useLanguage();
  useEffect(() => pushEscapeHandler(closeWhatsNew), []);
  const title =
    releases.length === 1
      ? t("whatsNew.titleVersion", { version: releases[0].version })
      : t("whatsNew.title");
  return (
    <ModalWindow title={title} sizeKey="whats-new" onClose={closeWhatsNew} boxClassName={BOX}>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {releases.map((release) => (
          <section key={release.version} className="space-y-3">
            <h2 className="flex items-baseline gap-2 text-[13px] font-semibold text-text-primary">
              {release.version}
              {release.date && <span className="text-[11px] font-normal text-text-muted">{dateOf(release.date, language)}</span>}
            </h2>
            {release.groups.map((group) => (
              <div key={group.title} className="space-y-1">
                <h3 className="text-[11px] font-medium text-text-primary">{group.title}</h3>
                <Markdown source={group.items.map((item) => `- ${item}`).join("\n")} />
              </div>
            ))}
          </section>
        ))}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-surface-2 px-4 py-3">
        <Button onClick={() => openUrl(CHANGELOG_URL)}>{t("whatsNew.all")}</Button>
      </div>
    </ModalWindow>
  );
}
