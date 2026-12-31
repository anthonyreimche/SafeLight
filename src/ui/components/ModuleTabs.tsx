// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useUIStore } from "@/state/ui-store";
import { useModules } from "@/extensions/registry";
import { attachModule, detachModule, focusDetached } from "@/state/detach";
import { useT } from "@/i18n";
import { coreModuleNameKey } from "@/i18n/module-names";

// The Library / Develop / … strip: the built-ins, then every module an
// extension registered, each with its pop-out control.
export function ModuleTabs() {
  const modules = useModules();
  const activeModule = useUIStore((s) => s.activeModule);
  const setActiveModule = useUIStore((s) => s.setActiveModule);
  const detached = useUIStore((s) => s.detached);
  const t = useT();

  return (
    <nav aria-label={t("shell.modules")} className="flex items-center gap-1">
      {modules.map(({ id, label: registered }) => {
        const core = coreModuleNameKey(id);
        const label = core ? t(core) : registered;
        const isDetached = detached.has(id);
        const isActive = activeModule === id && !isDetached;
        return (
          <div key={id} className="flex items-center rounded">
            <button
              onClick={() => (isDetached ? focusDetached(id) : setActiveModule(id))}
              className={`rounded-l px-3 py-1 text-[11px] uppercase tracking-wider transition-colors ${
                isActive
                  ? "bg-surface-3 text-text-primary"
                  : isDetached
                    ? "italic text-text-muted hover:text-text-secondary"
                    : "text-text-secondary hover:text-text-primary"
              }`}
              aria-current={isActive ? "page" : undefined}
              title={isDetached ? t("shell.module.focus") : undefined}
            >
              {label}
            </button>
            <button
              onClick={() => (isDetached ? attachModule(id) : detachModule(id))}
              title={t(isDetached ? "shell.module.reattach.tooltip" : "shell.module.popOut.tooltip")}
              aria-label={t(isDetached ? "shell.module.reattach" : "shell.module.popOut", { module: label })}
              className="rounded-r px-1.5 py-1 text-[10px] text-text-muted hover:text-text-primary"
            >
              {isDetached ? "⧈" : "⧉"}
            </button>
          </div>
        );
      })}
    </nav>
  );
}
