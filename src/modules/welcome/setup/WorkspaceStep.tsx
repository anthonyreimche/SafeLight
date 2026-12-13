// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Step 2 of the welcome setup: how Safelight behaves while you edit. Every
// switch writes the setting Preferences reads, under Preferences' label; the
// one-line descriptions are setup's own, shorter than Preferences' hints.
// Last comes where photo data is kept, for people who also work in other
// programs (photo-data.ts).

import { useId } from "react";
import { useT } from "@/i18n";
import { getExtSetting, useExtSettings } from "@/extensions/ext-settings";
import { useTrust } from "@/extensions/trust";
import { updateSettings, useSettings } from "@/state/settings-store";
import { CanvasSurroundSwatches } from "@/ui/components/CanvasSurroundSwatches";
import {
  XMP_TOOLS,
  XMP_TOOLS_INSTALL,
  xmpToolsOffered,
  type PhotoData,
} from "./photo-data";
import { choosePhotoData, setSetupStep, useSetupStore } from "./setup-store";
import {
  cardCls,
  PickedMark,
  primaryBtn,
  secondaryBtn,
  SettingGroup,
  SettingSwitch,
  StepFooter,
  StepHeading,
  type StepProps,
} from "./SetupParts";

function PhotoDataCard({
  value,
  picked,
  title,
  description,
}: {
  value: PhotoData;
  picked: boolean;
  title: string;
  description: string;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <label className={cardCls(picked)}>
      <input
        type="radio"
        name="sl-setup-photo-data"
        value={value}
        checked={picked}
        onChange={() => choosePhotoData(value)}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="sr-only"
      />
      <span id={titleId} className="pr-5 text-sm font-medium text-text-primary">
        {title}
      </span>
      <span id={descriptionId} className="text-xs text-text-secondary">
        {description}
      </span>
      {picked && <PickedMark />}
    </label>
  );
}

/** Offered while XMP Tools is installed or the trust list lets setup install
 *  it. With it installed, the pick shows and sets its write setting. */
function PhotoDataChoice() {
  const t = useT();
  const legendId = useId();
  const installed = useSetupStore((s) => s.installed.includes(XMP_TOOLS.repo));
  const picked = useSetupStore((s) => s.photoData);
  const offered = useTrust((s) => xmpToolsOffered(s.list));
  const writing = useExtSettings(() =>
    getExtSetting(XMP_TOOLS.id, XMP_TOOLS.writeSetting, false),
  );
  if (!installed && !offered) return null;
  const current: PhotoData = installed ? (writing ? "xmp" : "catalog") : picked;
  return (
    <div role="radiogroup" aria-labelledby={legendId} className="flex flex-col gap-3">
      <span id={legendId} className="mb-2 text-sm font-medium text-text-primary">
        {t("welcome.photoData.title")}
      </span>
      <div className="grid grid-cols-2 gap-3">
        <PhotoDataCard
          value="catalog"
          picked={current === "catalog"}
          title={t("welcome.photoData.catalog")}
          description={t("welcome.photoData.catalog.description")}
        />
        <PhotoDataCard
          value="xmp"
          picked={current === "xmp"}
          title={t("welcome.photoData.xmp")}
          description={
            installed
              ? t("welcome.photoData.xmp.description")
              : t("welcome.photoData.xmp.descriptionInstall", {
                  extension: XMP_TOOLS_INSTALL.name,
                })
          }
        />
      </div>
    </div>
  );
}

export function WorkspaceStep({ headingId }: StepProps) {
  const t = useT();
  const surroundOn = useSettings((s) => s.canvasSurroundOverride);
  const surround = useSettings((s) => s.canvasSurround);

  return (
    <>
      <StepHeading
        id={headingId}
        title={t("welcome.workspace.title")}
        subtitle={t("welcome.workspace.subtitle")}
      />
      <div className="flex max-w-[480px] flex-col gap-6">
        <SettingGroup title={t("welcome.workspace.develop")}>
          <SettingSwitch
            label={t("settings.canvasSurround")}
            setting="canvasSurroundOverride"
            description={t("welcome.workspace.canvasSurround")}
          />
          <CanvasSurroundSwatches
            value={surround}
            enabled={surroundOn}
            onChange={(shade) => updateSettings({ canvasSurround: shade })}
          />
          <SettingSwitch
            label={t("settings.sliderJumpToCursor")}
            setting="sliderJumpToCursor"
            description={t("welcome.workspace.sliderJumpToCursor")}
          />
        </SettingGroup>
        <SettingGroup title={t("welcome.workspace.shortcutsAndStartup")}>
          <SettingSwitch
            label={t("settings.singleKeyShortcuts")}
            setting="singleKeyShortcuts"
            description={t("welcome.workspace.singleKeyShortcuts")}
          />
          <SettingSwitch
            label={t("settings.restoreLastProject")}
            setting="restoreLastProject"
            description={t("welcome.workspace.restoreLastProject")}
          />
        </SettingGroup>
        <PhotoDataChoice />
      </div>
      <StepFooter>
        <button
          type="button"
          className={secondaryBtn}
          onClick={() => setSetupStep("look")}
        >
          {t("common.back")}
        </button>
        <button
          type="button"
          className={primaryBtn}
          onClick={() => setSetupStep("extensions")}
        >
          {t("common.continue")}
        </button>
      </StepFooter>
    </>
  );
}
