// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop status-bar drop-up for the open photo's display transform (render
// pipeline), placed beside Assess. Picking a transform stores it in the
// photo's develop params as one undoable step; "Default" clears the pick so
// the photo follows Preferences ▸ Rendering ▸ Default display transform.
// Hidden when only the built-in transform is registered — it only earns
// banner space once an extension (e.g. Advanced Rendering, Spektrafilm) adds
// an alternative. The menu opens upward since the control lives at the bottom
// of the view.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import { useRegistry } from "@/extensions/registry";
import { DEFAULT_PIPELINE, usePipelineStore } from "@/extensions/pipelines";
import { useDevelopStore } from "@/state/develop-store";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { focusInitialMenuItem } from "@/ui/menu-keys";
import { STATUS_HIT } from "@/ui/status-button";
import { MenuItem, MenuPanel } from "@/ui/components/Menu";

function choose(id: string | null) {
  const dev = useDevelopStore.getState();
  if (dev.params.displayTransform === id) return;
  dev.setParam("displayTransform", id);
  void dev.commitEdit("Display transform");
}

export function DisplayTransformControl() {
  const t = useT();
  const pipelines = useRegistry((s) => s.pipelines);
  const defaultId = usePipelineStore((s) => s.activeId);
  const pick = useDevelopStore((s) => s.params.displayTransform);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Close the menu on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    focusInitialMenuItem(menuRef.current);
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    const popEsc = pushEscapeHandler(closeToTrigger);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      popEsc();
    };
  }, [open]);

  const options = Object.values(pipelines);
  // Only worth a banner slot once there's a real choice; with just the
  // built-in transform the dropdown would have nothing to switch to.
  if (options.length <= 1) return null;

  // Mirror the renderer's fallback: an unregistered default resolves to the
  // built-in transform.
  const fallback = pipelines[defaultId] ?? pipelines[DEFAULT_PIPELINE];
  const defaultLabel = t("develop.transform.default", { name: fallback?.name ?? t("develop.transform.builtIn") });
  const label =
    pick === null ? defaultLabel : (pipelines[pick]?.name ?? t("develop.transform.missing", { name: pick }));

  const item = (
    key: string,
    text: string,
    checked: boolean,
    id: string | null,
    title?: string,
  ) => (
    <MenuItem
      key={key}
      radio
      checked={checked}
      title={title}
      onClick={() => {
        choose(id);
        closeToTrigger();
      }}
    >
      {text}
    </MenuItem>
  );

  return (
    <div ref={rootRef} className="relative flex items-center">
      <button
        ref={triggerRef}
        onClick={() => setOpen((o) => !o)}
        title={t("develop.transform.tooltip")}
        aria-label={t("develop.transform.choose")}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${STATUS_HIT} flex items-center gap-1 text-[10px] ${
          open ? "text-text-primary" : "text-text-muted hover:text-text-primary"
        }`}
      >
        <span>{label}</span>
        <span className="text-[7px] leading-none" aria-hidden>
          ▲
        </span>
      </button>

      {open && (
        <MenuPanel ref={menuRef} label={t("develop.transform")} className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2">
          {item(
            "default",
            defaultLabel,
            pick === null,
            null,
            t("develop.transform.default.tooltip", {
              place: t("prefs.place", { window: t("prefs.title"), section: t("prefs.section.rendering") }),
              setting: t("prefs.rendering.displayTransform"),
            }),
          )}
          {options.map((p) => item(p.id, p.name, p.id === pick, p.id, p.description))}
        </MenuPanel>
      )}
    </div>
  );
}
