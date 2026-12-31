// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";
import { useDevelopStore } from "@/state/develop-store";
import { usesSignedOutput } from "@/catalog/types";
import { StatusButton } from "@/extensions/ui-kit";

// Develop's status-bar view toggles, handed to the Develop module.

/** Toggle for ISO 12646 colour assessment (also bound to a shortcut). */
export function AssessmentToggle() {
  const t = useT();
  const on = useDevelopStore((s) => s.colorAssessment);
  const toggle = useDevelopStore((s) => s.toggleColorAssessment);
  return (
    <StatusButton
      onClick={toggle}
      title={t("develop.assess.tooltip")}
      aria-label={t("shortcuts.develop.colorAssessment")}
      pressed={on}
    >
      {t("develop.assess")}
    </StatusButton>
  );
}

/** Toggle for the soft proof (also bound to a shortcut). Only a photo with the
 *  version 3 output stage has one, so only it shows the button. */
export function ProofToggle() {
  const t = useT();
  const signed = useDevelopStore((s) => usesSignedOutput(s.params));
  const on = useDevelopStore((s) => s.proof);
  const toggle = useDevelopStore((s) => s.toggleProof);
  if (!signed) return null;
  return (
    <StatusButton
      onClick={toggle}
      title={t("develop.proof.tooltip", { key: "S" })}
      aria-label={t("shortcuts.develop.toggleProof")}
      pressed={on}
    >
      {t("develop.proof")}
    </StatusButton>
  );
}
