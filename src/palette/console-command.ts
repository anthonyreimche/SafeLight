// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A command an extension registered for the consoles (api.commands), run from
// the palette on the target photos. One that takes words has them typed in the
// palette first. It runs with the palette closed: a notice says it is running
// and can stop it, and what it printed shows when it ends.

import { create } from "zustand";
import { runRegisteredCommand, SAFELIGHT } from "@/extensions/commands";
import { getExtensionName } from "@/extensions/param-registry";
import type { RegisteredCommandEntry } from "@/extensions/registry";
import { listed, shownMessage, t } from "@/i18n";
import { useCatalogStore } from "@/state/catalog-store";
import { notifyCore } from "@/state/notification-store";
import { targetPhotoIds } from "@/state/target-photos";
import { alertDialog } from "@/ui/components/ConfirmDialog";

/** The command whose words the palette is asking for, by name. */
export const useAskedCommand = create<{ name: string | null }>(() => ({ name: null }));

export const takesWords = (c: Pick<RegisteredCommandEntry, "name" | "usage">): boolean =>
  c.usage.some((form) => form.trim() !== c.name);

/** Run `c`, or ask for its words first. */
export function pickConsoleCommand(c: RegisteredCommandEntry): void {
  if (takesWords(c)) useAskedCommand.setState({ name: c.name });
  else void runConsoleCommand(c, []);
}

/** `line` as a shell reads it: quotes keep words together. */
export function wordsOf(line: string): string[] {
  const words = line.match(/(?:[^\s"']+|"[^"]*"?|'[^']*'?)+/g) ?? [];
  return words.map((word) => word.replace(/"([^"]*)"?|'([^']*)'?/g, (_, double, single) => double ?? single ?? ""));
}

/** The most lines of output shown at the end; a filter list runs to thousands. */
const OUTPUT_LINES = 400;

let lastRun = 0;

export async function runConsoleCommand(c: RegisteredCommandEntry, words: string[]): Promise<void> {
  const { name } = c;
  const targets = new Set(targetPhotoIds(useCatalogStore.getState()));
  const photos = useCatalogStore.getState().photos.filter((p) => targets.has(p.id));
  const stop = new AbortController();
  const notice = `command:${++lastRun}`;
  const action = { label: t("palette.stop"), run: () => stop.abort() };
  const say = (message: string, progress: number | null = null) => {
    if (!stop.signal.aborted) notifyCore(notice, { message, progress, action });
  };
  say(t("palette.running", { name }));

  const printed: string[] = [];
  const warnings: string[] = [];
  try {
    const { saved } = await runRegisteredCommand(SAFELIGHT, name, {
      words,
      photos,
      signal: stop.signal,
      print: (text) => void printed.push(text),
      info: (text) => say(text),
      warn: (text) => void warnings.push(text),
      progress: (text) => {
        say(text);
        return { update: (next, fraction) => say(next, fraction ?? null), done: (note) => note && say(note) };
      },
    });
    const output = [...warnings, ...printed];
    const finished = saved.length > 0 ? t("palette.saved", { name, files: listed(saved) }) : t("palette.finished", { name });
    if (stop.signal.aborted) return;
    const ended = notifyCore(notice, { message: finished, tone: "success" });
    if (output.length === 0) return;
    ended.close();
    await alertDialog({ title: getExtensionName(c.extensionId), message: output.slice(0, OUTPUT_LINES).join("\n") });
  } catch (e) {
    if (!stop.signal.aborted) {
      notifyCore(notice, { message: t("palette.failed", { name, reason: shownMessage(e) }), tone: "error" });
    }
  }
}
