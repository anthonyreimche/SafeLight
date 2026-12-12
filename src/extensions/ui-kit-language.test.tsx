// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The words the kit shows on an extension's behalf (Picker, Remove, Show and
// Hide, an effect's switch) and Export's resolution choices follow the
// interface's language, so an extension's translated panel has none left in
// English (#326).

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";
import { ResolutionControl } from "@/modules/export/ResolutionControl";
import { AutoButton } from "@/ui/components/AutoButton";
import { Badge, ListRow, PickerButton, Section } from "./ui-kit";

beforeEach(() => updateSettings({ language: "de" }));
afterEach(() => {
  cleanup();
  updateSettings({ language: "system" });
});

describe("the kit in another language", () => {
  it("names the eyedropper in it", () => {
    render(<PickerButton onClick={() => {}} title="Pick a neutral" active={false} />);
    screen.getByRole("button", { name: textIn("de", "kit.picker") });
  });

  it("labels core's Auto button in it", () => {
    updateSettings({ language: "zh-Hans" });
    render(<AutoButton onClick={() => {}} />);
    screen.getByRole("button", { name: textIn("zh-Hans", "kit.auto") });
  });

  it("names a chip's remove button in it", () => {
    render(<Badge onRemove={() => {}}>Wald</Badge>);
    screen.getByRole("button", { name: textIn("de", "kit.remove.named", { name: "Wald" }) });
  });

  it("names a row's show and remove buttons in it", () => {
    render(
      <ul>
        <ListRow label="Himmel" visible={false} onToggleVisible={() => {}} onRemove={() => {}} />
      </ul>,
    );
    screen.getByRole("button", { name: textIn("de", "kit.show.named", { name: "Himmel" }) });
    screen.getByRole("button", { name: textIn("de", "kit.remove.named", { name: "Himmel" }) });
  });

  it("explains an effect's switch in it", () => {
    render(<Section title="Körnung" enabled onEnabledChange={() => {}}>x</Section>);
    expect(screen.getByRole("switch").getAttribute("title")).toBe(textIn("de", "kit.switch.on.named", { name: "Körnung" }));
  });

  it("offers Export's resolutions in it", () => {
    render(<ResolutionControl value={null} onChange={() => {}} variant="panel" />);
    screen.getByRole("button", { name: textIn("de", "export.resolution.original") });
    screen.getByRole("button", { name: textIn("de", "export.resolution.custom") });
  });
});
