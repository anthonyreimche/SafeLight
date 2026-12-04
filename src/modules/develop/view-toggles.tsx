// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useDevelopStore } from "@/state/develop-store";
import { usesSignedOutput } from "@/catalog/types";
import { StatusButton } from "@/extensions/ui-kit";

// Develop's status-bar view toggles, handed to the Develop module.

/** Toggle for ISO 12646 colour assessment (also bound to a shortcut). */
export function AssessmentToggle() {
  const on = useDevelopStore((s) => s.colorAssessment);
  const toggle = useDevelopStore((s) => s.toggleColorAssessment);
  return (
    <StatusButton
      onClick={toggle}
      title="Colour assessment (ISO 12646): white frame + middle-grey surround"
      aria-label="Toggle colour assessment"
      pressed={on}
    >
      Assess
    </StatusButton>
  );
}

/** Toggle for the soft proof (also bound to a shortcut). Only a photo with the
 *  version 3 output stage has one, so only it shows the button. */
export function ProofToggle() {
  const signed = useDevelopStore((s) => usesSignedOutput(s.params));
  const on = useDevelopStore((s) => s.proof);
  const toggle = useDevelopStore((s) => s.toggleProof);
  if (!signed) return null;
  return (
    <StatusButton
      onClick={toggle}
      title="Soft proof (S): preview the export colour space"
      aria-label="Toggle soft proof"
      pressed={on}
    >
      Proof
    </StatusButton>
  );
}
