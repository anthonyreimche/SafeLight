// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useState } from "react";
import { privilegedGpu } from "@/native/privileged";
import type { NativeGpuBackendState } from "@/extensions/types";
import {
  AUTOMATIC,
  GRAPHICS_CHANGE_FAILED,
  RESTART_FAILED,
  SOFTWARE_REASON,
  backendLabel,
  chooseGraphicsBackend,
  readGraphicsBackend,
  restartSafelight,
  revertSentence,
} from "@/state/graphics-store";
import { Select } from "@/ui/components/Select";
import { btnCls, Field } from "@/ui/preferences/fields";
import { useT } from "@/i18n";

const noteTextCls = "text-[10px] leading-relaxed text-text-secondary";
const noteCls = `mt-1 ${noteTextCls}`;

// The graphics backend is picked before the window exists, from a probe
// Safelight keeps in its config folder; the field shows once the bridge
// reports which one this launch uses.
function graphicsBackendSupported(): boolean {
  return privilegedGpu() !== null;
}

// Automatic tries this platform's backends in order and moves to software by
// itself when the graphics card can't run WebGL2 or its driver keeps crashing,
// which a virtual machine often does. Any other entry pins that backend, for a
// driver that runs better on one than on the one Automatic settles on. A change
// is on trial until it is kept from the bar in the first window it draws: one
// that fails or isn't kept in time goes back to the selection that last worked.
export function GraphicsBackendField() {
  const t = useT();
  const supported = graphicsBackendSupported();
  const [state, setState] = useState<NativeGpuBackendState | null>(null);
  const [problem, setProblem] = useState<"read" | "change" | "restart" | null>(null);
  // A change made here, as against a restart Safelight scheduled itself.
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let live = true;
    void readGraphicsBackend()
      .then((s) => {
        if (live) setState(s);
      })
      .catch((err: unknown) => {
        console.warn("[safelight] couldn't read the graphics backend setting", err);
        if (live) setProblem("read");
      });
    return () => {
      live = false;
    };
  }, [supported]);

  if (!supported || (!state && !problem)) return null;

  const label = t("prefs.rendering.graphicsBackend");
  const hint = t("prefs.rendering.graphicsBackend.hint");
  const automatic = t("prefs.rendering.graphicsBackend.automatic");
  const nameOf = (backend: string) => (backend === AUTOMATIC ? automatic : backendLabel(backend));
  const problemText =
    problem === "read"
      ? t("prefs.rendering.graphicsBackend.readFailed")
      : problem === "change"
        ? GRAPHICS_CHANGE_FAILED
        : problem === "restart"
          ? RESTART_FAILED
          : null;

  if (!state) {
    return (
      <Field label={label} hint={hint}>
        <Select value={AUTOMATIC} onChange={() => {}} disabled ariaLabel={label} className="w-full" options={[{ value: AUTOMATIC, label: automatic }]} />
        <p className={noteCls}>{problemText}</p>
      </Field>
    );
  }

  const change = (value: string) => {
    setProblem(null);
    void chooseGraphicsBackend(value === AUTOMATIC ? null : value)
      .then((s) => {
        if (!s) return;
        setState(s);
        setChanged(true);
      })
      .catch((err: unknown) => {
        console.warn("[safelight] couldn't change the graphics backend setting", err);
        setProblem("change");
      });
  };
  const restartNow = () => {
    setProblem(null);
    restartSafelight().catch((err: unknown) => {
      console.warn("[safelight] couldn't restart", err);
      setProblem("restart");
    });
  };
  const why = state.reason === null || state.reason === "chosen" ? null : SOFTWARE_REASON[state.reason];
  // The next start differs because of a change made here, or because Safelight
  // is moving this machine to software.
  const restart = state.next !== state.backend && (changed || (state.nextSoftware && !state.software));

  return (
    <Field label={label} hint={hint}>
      <Select
        value={state.choice ?? AUTOMATIC}
        onChange={change}
        ariaLabel={label}
        className="w-full"
        options={[
          { value: AUTOMATIC, label: automatic },
          ...state.backends.map((b) => ({ value: b, label: backendLabel(b) })),
        ]}
      />
      <p className={noteCls}>{t("prefs.rendering.graphicsBackend.drawingWith", { backend: nameOf(state.backend) })}</p>
      {problemText && <p className={noteCls}>{problemText}</p>}
      {why && <p className={noteCls}>{why}</p>}
      {why && <p className={noteCls}>{t("prefs.rendering.graphicsBackend.pickAutomatic")}</p>}
      {restart && (
        <div className="mt-1 flex items-center gap-2">
          <p className={`flex-1 ${noteTextCls}`}>{t("prefs.rendering.graphicsBackend.restartNote")}</p>
          <button onClick={restartNow} className={btnCls}>
            {t("prefs.rendering.graphicsBackend.restart")}
          </button>
        </div>
      )}
      {state.revertTo && (
        <p className={noteCls}>{t("prefs.rendering.graphicsBackend.revertTo", { backend: nameOf(state.revertTo) })}</p>
      )}
      {state.reverted && (
        <p className={noteCls}>{revertSentence(state.reverted.from, state.choice ?? AUTOMATIC, state.reverted.because)}</p>
      )}
    </Field>
  );
}
