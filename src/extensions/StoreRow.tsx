// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// One extension on a line: a small picture, its name and what it does. Used
// where several are listed to choose from, on the home page and beside an open
// extension.

import { useT } from "@/i18n";
import { ExtensionPicture, shownNameOf } from "./StoreCards";
import type { ExtensionSearchResult, ExtensionThumbnail } from "./types";

export function StoreRow({
  result,
  thumb,
  place,
  installed = false,
  onOpen,
}: {
  result: ExtensionSearchResult;
  thumb?: ExtensionThumbnail | null;
  /** Its place in a ranked list. */
  place?: number;
  installed?: boolean;
  onOpen: () => void;
}) {
  const t = useT();
  const name = shownNameOf(result);
  return (
    <button onClick={onOpen} className="flex w-full min-w-0 items-center gap-2 rounded p-1 text-left hover:bg-surface-2">
      {place !== undefined && (
        <span aria-hidden="true" className="w-3 shrink-0 text-right text-text-secondary">
          {place}
        </span>
      )}
      <span className="relative block h-[30px] w-[60px] shrink-0 overflow-hidden rounded-[3px] bg-surface-3">
        <ExtensionPicture result={result} thumb={thumb ?? result.thumbnail ?? null} padding="2px" />
      </span>
      <span className="min-w-0 flex-1" title={result.description ? `${name}: ${result.description}` : name}>
        <span className="block truncate font-medium text-text-primary">{name}</span>
        <span className="block truncate text-text-secondary">{result.description}</span>
      </span>
      {installed && <span className="shrink-0 text-text-muted">{t("welcome.install.installed")}</span>}
    </button>
  );
}
