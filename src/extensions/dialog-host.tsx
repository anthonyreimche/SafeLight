// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Dialogues an extension opens from code (api.ui.openDialog), for a caller with
// nowhere of its own to render one, such as a grid menu item handed only photo
// ids. Mounted once per window, beside the extension windows; each window keeps
// its own, so a dialogue opens in the window it was asked from. Newer ones
// stack over older ones. Each is tracked with the extension's subscriptions,
// so it comes down when the extension stops.

import type { ComponentType } from "react";
import { create } from "zustand";
import { useT } from "@/i18n";
import { Dialog } from "@/ui/components/Dialog";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { trackSubscription } from "./guard";

/** What `api.ui.openDialog` hands the component it mounts. */
export interface DialogContentProps {
  /** Takes the dialogue down: call it from the Dialog's `onClose` and once
   *  its work is done. */
  close(): void;
}

interface OpenDialog {
  id: number;
  extensionId: string;
  component: ComponentType<DialogContentProps>;
  close: () => void;
}

const useOpenDialogs = create<{ open: OpenDialog[] }>(() => ({ open: [] }));

let nextId = 0;

export function openExtensionDialog(
  extensionId: string,
  component: ComponentType<DialogContentProps>,
): () => void {
  const id = nextId++;
  const close = trackSubscription(extensionId, () => () => {
    useOpenDialogs.setState((s) => ({ open: s.open.filter((d) => d.id !== id) }));
  })();
  useOpenDialogs.setState((s) => ({ open: [...s.open, { id, extensionId, component, close }] }));
  return close;
}

export function ExtensionDialogHost() {
  const open = useOpenDialogs((s) => s.open);
  return (
    <>
      {open.map((entry) => (
        <OpenedDialog key={entry.id} entry={entry} />
      ))}
    </>
  );
}

function OpenedDialog({ entry }: { entry: OpenDialog }) {
  const t = useT();
  const { component: Content, close } = entry;
  return (
    <ErrorBoundary
      what={`Dialogue from "${entry.extensionId}"`}
      className="text-[11px] text-danger"
      frame={(notice) => (
        <Dialog
          title={t("extensions.dialog")}
          onClose={close}
          footer={
            <button
              type="button"
              className="rounded bg-surface-2 px-3 py-1 text-[11px] text-text-secondary hover:bg-surface-3"
              onClick={close}
            >
              {t("common.close")}
            </button>
          }
        >
          {notice}
        </Dialog>
      )}
    >
      <Content close={close} />
    </ErrorBoundary>
  );
}
