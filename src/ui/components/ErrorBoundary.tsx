// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { recordError } from "@/diagnostics/error-log";
import type { ReportCrash } from "@/diagnostics/report-sections";
import { inEnglish, useT, type CoreKey, type Translate } from "@/i18n";
import { openReportIssue } from "./report-issue-store";

type PartOf<K> = K extends `crash.${infer Part}` ? Exclude<Part, "notice" | "report"> : never;

interface ErrorBoundaryProps {
  /** What crashed, with `id`, as the notice names it: Panel "core.histogram". */
  part: PartOf<CoreKey>;
  id: string;
  /** Classes for the notice that replaces the crashed subtree. */
  className: string;
  /** For a spot too small for the notice, such as a thumbnail badge: a "!" with
   *  the notice as its tooltip, without the Report this link. */
  compact?: boolean;
  /** Wraps the notice, for a spot that needs its own chrome around it, such as
   *  a dialogue's card. */
  frame?: (notice: ReactNode) => ReactNode;
  children: ReactNode;
}

// The error log keeps ten stack lines: half for where it threw, the rest for
// which components it was in.
const STACK_FRAMES = 5;
const COMPONENT_FRAMES = 4;

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const linesOf = (text: string | null | undefined): string[] =>
  (text ?? "").split("\n").filter((l) => l.trim() !== "");

/** What crashed and why, on one line. */
const crashText = (t: Translate, part: ErrorBoundaryProps["part"], id: string, error: unknown): string =>
  t("crash.notice", { part: t(`crash.${part}`, { id }), error: messageOf(error) });

function CrashNotice({
  part,
  id,
  error,
  className,
  compact,
  onReport,
}: Pick<ErrorBoundaryProps, "part" | "id" | "className" | "compact"> & { error: unknown; onReport: () => void }) {
  const t = useT();
  const text = crashText(t, part, id, error);
  if (compact)
    return (
      <div className={className} title={text}>
        !
      </div>
    );
  return (
    <div className={className}>
      {text}{" "}
      {/* Takes the pointer itself: the Develop canvas's overlay slot is click-through. */}
      <button
        type="button"
        onClick={onReport}
        style={{ pointerEvents: "auto" }}
        className="underline hover:text-text-primary"
      >
        {t("crash.report")}
      </button>
    </div>
  );
}

// Contains a render error in extension-supplied UI, which would otherwise
// unmount the whole window: the subtree is replaced by "<what> crashed:
// <message>" and a Report this link. A new `key` gives the subtree a fresh start.
export class ErrorBoundary extends Component<ErrorBoundaryProps, { error: unknown }> {
  private crash: ReportCrash | null = null;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  /** What crashed, in English for the log and the report. */
  private what(): string {
    return inEnglish(`crash.${this.props.part}`, { id: this.props.id });
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    const message = messageOf(error);
    const stack = error instanceof Error ? error.stack : undefined;
    const componentStack = info.componentStack ?? undefined;
    this.crash = {
      what: this.what(),
      message,
      ...(stack ? { stack } : {}),
      ...(componentStack ? { componentStack } : {}),
    };
    recordError(
      "exception",
      crashText(inEnglish, this.props.part, this.props.id, error),
      [
        ...linesOf(stack).slice(0, STACK_FRAMES),
        "Component stack:",
        ...linesOf(componentStack).slice(0, COMPONENT_FRAMES),
      ].join("\n"),
    );
  }
  private report = () => {
    const message = messageOf(this.state.error);
    void openReportIssue({
      title: crashText(inEnglish, this.props.part, this.props.id, this.state.error).slice(0, 200),
      crash: this.crash ?? { what: this.what(), message },
    });
  };
  render() {
    const { part, id, className, compact, frame } = this.props;
    if (this.state.error) {
      const notice = (
        <CrashNotice
          part={part}
          id={id}
          error={this.state.error}
          className={className}
          compact={compact}
          onReport={this.report}
        />
      );
      return frame && !compact ? frame(notice) : notice;
    }
    return this.props.children;
  }
}
