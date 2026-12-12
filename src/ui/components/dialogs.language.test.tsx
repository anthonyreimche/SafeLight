// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Core's dialogue chrome speaks the interface language (#326): a confirm's
// default buttons, a window's controls and the Report an issue window.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { updateSettings } from "@/state/settings-store";
import { clearErrorLog } from "@/diagnostics/error-log";
import { textIn } from "@/i18n/i18n.test-support";
import { ConfirmDialogHost, confirmDialog } from "./ConfirmDialog";
import { ModalWindow } from "./ModalWindow";
import { ReportIssueDialog } from "./ReportIssueDialog";
import { clearReportDraft, closeReportIssue, openReportIssue } from "./report-issue-store";

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

afterEach(() => {
  act(() => updateSettings({ language: "system" }));
  vi.restoreAllMocks();
});

describe("dialogue chrome language", () => {
  it("gives a confirm's default buttons in the language picked", () => {
    act(() => updateSettings({ language: "de" }));
    render(<ConfirmDialogHost />);
    act(() => {
      void confirmDialog({ title: "Title", message: "Message" });
    });
    expect(screen.getByRole("button", { name: textIn("de", "common.cancel") })).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("de", "common.ok") })).toBeTruthy();
  });

  it("names a window's controls in the language picked, switching at once", () => {
    render(
      <ModalWindow title="Window" onClose={() => {}} onToggleMaximize={() => {}}>
        body
      </ModalWindow>,
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    act(() => updateSettings({ language: "fr" }));
    expect(screen.getByRole("button", { name: textIn("fr", "common.close") })).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("fr", "common.maximize") })).toBeTruthy();
  });

  it("lays out Report an issue in the language picked", async () => {
    clearErrorLog();
    closeReportIssue();
    clearReportDraft();
    act(() => updateSettings({ language: "zh-Hans" }));
    render(<ReportIssueDialog />);
    await act(() => openReportIssue());
    expect(screen.getByRole("dialog", { name: textIn("zh-Hans", "shell.reportIssue") })).toBeTruthy();
    expect(screen.getByLabelText(textIn("zh-Hans", "dialogs.report.titleLabel"))).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("zh-Hans", "dialogs.report.openOnGitHub") })).toBeTruthy();
    const included = textIn("zh-Hans", "dialogs.report.section.include", { section: "Environment" });
    expect(await screen.findByRole("checkbox", { name: included })).toBeTruthy();
    act(() => closeReportIssue());
  });
});
