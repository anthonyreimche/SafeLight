// The app window's names and notices in another language: what core shows itself,
// what it hands to extensions, and what stays English for the log and a report.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_DEVELOP_PARAMS } from "@/catalog/types";
import { UPDATE_PROCESSING_LABEL } from "@/catalog/process-version";
import { DEVELOP_LABELS } from "@/extensions/core-models";
import { presetFields } from "@/modules/develop/preset-summary";
import { CURSOR_LABELS } from "@/state/cursor-store";
import { revertSentence } from "@/state/graphics-store";
import { KEY_ACTIONS, listBindings } from "@/state/keybindings-store";
import { describeMetadataStep } from "@/state/metadata-undo";
import { updateSettings } from "@/state/settings-store";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { useReportIssue } from "@/ui/components/report-issue-store";
import { prettyCombo } from "@/ui/components/ShortcutField";
import { ShortcutsSection } from "@/ui/preferences/sections/Shortcuts";
import { blockFor } from "@/workspace/lock-status";
import { actionName } from "./action-names";
import { t } from ".";

beforeEach(() => updateSettings({ language: "fr" }));
afterEach(() => updateSettings({ language: "system" }));

describe("names core hands out", () => {
  it("are read in the language in use", () => {
    expect(CURSOR_LABELS.pick).toBe("Pipette de couleur");
    expect(DEVELOP_LABELS.updateProcessing).toBe("Mettre à jour le traitement");
    updateSettings({ language: "en" });
    expect(CURSOR_LABELS.pick).toBe("Colour picker");
    expect(DEVELOP_LABELS.updateProcessing).toBe(UPDATE_PROCESSING_LABEL);
  });

  it("cover every shortcut", () => {
    const named = new Map(listBindings().map((b) => [b.id, b.label]));
    expect(named.get("develop.zoomIn")).toBe("Zoom avant");
    expect(KEY_ACTIONS.filter((a) => named.get(a.id) !== actionName(a, t))).toEqual([]);
    expect(prettyCombo("Ctrl+ ")).toBe("Ctrl+Espace");
    expect(prettyCombo("Shift+Wheel")).toBe("Shift+Molette");
    render(<ShortcutsSection />);
    screen.getByText("Espace + Glisser");
    screen.getByText("Ctrl/⌘ + Clic");
  });

  it("cover the adjustments a preset or a copy carries", () => {
    const labels = new Map(presetFields(DEFAULT_DEVELOP_PARAMS).map((f) => [f.id, f.label]));
    expect(labels.get("exposure")).toBe("Exposition");
    expect(labels.get("toneCurve")).toBe("Courbe des tonalités");
  });
});

describe("notices", () => {
  it("say what an undo took back", () => {
    const two = new Map([
      ["a", { rating: { from: 0, to: 3 } }],
      ["b", { rating: { from: 0, to: 3 } }],
    ]);
    expect(describeMetadataStep({ kind: "fields", changes: two })).toBe("note sur 2 photos");
    expect(describeMetadataStep({ kind: "turn", ids: ["a"], degrees: 90 })).toBe("rotation");
    updateSettings({ language: "zh-Hans" });
    expect(describeMetadataStep({ kind: "fields", changes: two })).toBe("2 张照片的星级");
    expect(describeMetadataStep({ kind: "turn", ids: ["a"], degrees: 90 })).toBe("旋转");
  });

  it("say why a graphics change or a kept version was turned down", () => {
    expect(revertSentence(t, "vulkan", "auto", "failed")).toBe(
      "Vulkan n'a pas fonctionné sur cet ordinateur : Safelight est revenu à Automatique.",
    );
    const entry = { version: "1.0.0", repo: "acme/film", sha256: null, from: "dev", name: "Film", kind: "pixels" } as const;
    expect(blockFor({ ...entry, minAppVersion: "9.0.0" }, "3.3.1")?.reason).toBe(
      "Nécessite Safelight 9.0.0 ou une version plus récente.",
    );
  });

  it("name what crashed, and report it in English", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = (): never => {
      throw new Error("boom");
    };
    render(
      <ErrorBoundary part="panel" id="acme.film" className="">
        <Boom />
      </ErrorBoundary>,
    );
    screen.getByText("Le panneau « acme.film » a planté : boom");
    await userEvent.setup().click(screen.getByRole("button", { name: "Signaler ce problème" }));
    expect(useReportIssue.getState().draft.title).toBe('Panel "acme.film" crashed: boom');
    quiet.mockRestore();
  });
});
