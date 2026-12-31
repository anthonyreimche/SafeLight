import { afterEach, describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { updateSettings } from "@/state/settings-store";
import { decodeFailureReason } from "@/modules/library/import-record";
import { shownReason } from "./decode-reason";

afterEach(() => updateSettings({ language: "system" }));

describe("why a photo has no preview", () => {
  const file = new File([], "a.tif");

  it("is saved in English whatever the language", () => {
    updateSettings({ language: "fr" });
    expect(decodeFailureReason(file, null)).toBe("This kind of TIFF file isn't supported.");
  });

  it("is shown in the language in use", () => {
    updateSettings({ language: "fr" });
    expect(shownReason(t, decodeFailureReason(file, null))).toBe("Ce type de fichier TIFF n'est pas pris en charge.");
  });

  it("stays as it is when another version worded it", () => {
    expect(shownReason(t, "Some older words.")).toBe("Some older words.");
  });
});
