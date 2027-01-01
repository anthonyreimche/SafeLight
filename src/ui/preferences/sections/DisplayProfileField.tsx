// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { getSettings, updateSettings, useSettings } from "@/state/settings-store";
import { nativeFs } from "@/project/native-fs";
import { DISPLAY_CURVE_LABEL } from "@/rendering/display-profile";
import {
  displayProfileSupported,
  reloadDisplayProfile,
  useDisplayProfile,
  type DisplayProfileState,
} from "@/rendering/display-profile-store";
import { btnCls, Field } from "@/ui/preferences/fields";
import { useT, type Translate } from "@/i18n";

// ICC only: the chosen file is read whole, now and at every launch.
const ICC_EXTENSIONS = ["icc", "icm", "ICC", "ICM"];

function displayProfileStatus(
  state: DisplayProfileState,
  t: Translate,
): { text: string; error: boolean } | null {
  switch (state.status) {
    case "off":
      return null;
    case "loading":
      return { text: t("prefs.rendering.displayProfile.reading"), error: false };
    case "error":
      return { text: t(state.error), error: true };
    case "active": {
      const name = state.description || state.path.split(/[\\/]/).pop();
      const curve = DISPLAY_CURVE_LABEL[state.transform.curve];
      return {
        text: t("prefs.rendering.displayProfile.active", { name: name ?? "", curve }),
        error: false,
      };
    }
  }
}

// Linux only: Wayland desktops other than a colour-managed KDE leave
// Safelight's window unconverted, so the Develop view converts itself to the
// monitor's profile.
export function DisplayProfileField() {
  const t = useT();
  const path = useSettings((s) => s.displayProfilePath);
  const status = displayProfileStatus(useDisplayProfile(), t);
  if (!displayProfileSupported()) return null;

  const choose = () => {
    void nativeFs()
      ?.pickFile?.([{ name: t("prefs.rendering.displayProfile.iccFiles"), extensions: ICC_EXTENSIONS }])
      .then((picked) => {
        if (!picked) return;
        // The same file again may have been recalibrated in place.
        if (picked === getSettings().displayProfilePath) void reloadDisplayProfile();
        else updateSettings({ displayProfilePath: picked });
      });
  };

  return (
    <Field
      label={t("prefs.rendering.displayProfile")}
      hint={t("prefs.rendering.displayProfile.hint")}
    >
      <div className="flex items-center gap-1.5">
        <span
          className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 text-[11px] text-text-secondary"
          title={path || undefined}
        >
          {path || t("prefs.rendering.displayProfile.none")}
        </span>
        <button onClick={choose} className={btnCls}>
          {t("prefs.rendering.displayProfile.choose")}
        </button>
        {path && (
          <button
            onClick={() => updateSettings({ displayProfilePath: "" })}
            className={btnCls}
          >
            {t("prefs.rendering.displayProfile.clear")}
          </button>
        )}
      </div>
      {status && (
        <p
          className={`mt-1 text-[10px] leading-relaxed ${
            status.error ? "text-danger" : "text-text-secondary"
          }`}
        >
          {status.text}
        </p>
      )}
    </Field>
  );
}
