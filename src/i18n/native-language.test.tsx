import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { updateSettings } from "@/state/settings-store";
import { initNativeLanguage } from "./native-language";

const setLanguage = vi.hoisted(() => vi.fn((_setting: string) => Promise.resolve()));
vi.mock("@/native/privileged", () => ({ privilegedWindow: () => ({ setLanguage }) }));

let stop = () => {};
beforeEach(() => setLanguage.mockClear());
afterEach(() => {
  stop();
  updateSettings({ language: "system" });
});

it("tells the main process the language at the start and when it changes", () => {
  updateSettings({ language: "de" });
  stop = initNativeLanguage();
  expect(setLanguage.mock.calls).toEqual([["de"]]);
  updateSettings({ singleKeyShortcuts: false });
  updateSettings({ language: "system" });
  expect(setLanguage.mock.calls).toEqual([["de"], ["system"]]);
  updateSettings({ singleKeyShortcuts: true });
});
