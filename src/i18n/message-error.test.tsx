import { afterEach, describe, expect, it } from "vitest";
import { updateSettings } from "@/state/settings-store";
import { fsErrorText } from "@/project/fs-errors";
import { listed, sentences, shownMessage, t } from ".";
import { speakOnly } from "./languages";
import { MessageError, messageException, saidBy } from "./message-error";

afterEach(() => {
  speakOnly(null);
  updateSettings({ language: "system" });
});

describe("an error made from a catalogue message", () => {
  it("keeps an English message and shows in the language in use", () => {
    updateSettings({ language: "de" });
    const error = new MessageError("reason.heldBy", { app: "slu" });
    expect(error.message).toBe("project held by slu");
    expect(shownMessage(error)).toBe("das Projekt wird von slu verwendet");
    expect(fsErrorText(error)).toBe("das Projekt wird von slu verwendet");
  });

  it("shows an error inside it in the language too", () => {
    updateSettings({ language: "fr" });
    const inner = new MessageError("project.error.editOfAnother", { photo: "b" });
    const error = new MessageError("project.error.editUnreadable", { photo: "a", reason: inner });
    expect(error.message).toBe("The edit of a can't be read (it holds the edit of b).");
    expect(shownMessage(error)).toBe("La retouche de a ne peut pas être lue (il contient la retouche de b).");
  });

  it("can be the DOMException a file handle throws", () => {
    updateSettings({ language: "fr" });
    const error = messageException("reason.nameNotFound", { name: "a.dng" }, "NotFoundError");
    expect(error).toBeInstanceOf(DOMException);
    expect(error.name).toBe("NotFoundError");
    expect(error.message).toBe("A requested file or directory could not be found: a.dng");
    expect(fsErrorText(error)).toBe("Fichier ou dossier introuvable : a.dng");
  });

  it("leaves any other error as it came", () => {
    updateSettings({ language: "fr" });
    expect(saidBy(new Error("boom"))).toBeUndefined();
    expect(shownMessage(new Error("boom"))).toBe("boom");
    expect(shownMessage("boom")).toBe("boom");
  });
});

describe("text put together from parts", () => {
  it("joins names and sentences as the language does", () => {
    const names = ["A", "B", "C"];
    expect([listed(names), sentences(["One.", "Two."])]).toEqual(["A, B and C", "One. Two."]);
    updateSettings({ language: "fr" });
    expect([listed(names), sentences(["Un.", "Deux."])]).toEqual(["A, B et C", "Un. Deux."]);
    updateSettings({ language: "zh-Hans" });
    expect([listed(names), sentences(["一。", "二。"])]).toEqual(["A、B和C", "一。二。"]);
  });
});

describe("`slu` and its engine", () => {
  it("speak English whatever the language is", () => {
    updateSettings({ language: "fr" });
    speakOnly("en");
    expect(t("reason.diskFull")).toBe("the disk is full");
    expect(fsErrorText(new Error("ENOSPC: no space left"))).toBe("the disk is full");
    speakOnly(null);
    expect(t("reason.diskFull")).toBe("le disque est plein");
  });
});
