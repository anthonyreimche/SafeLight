// The Extensions window in another language: core's words, the registry's
// category names core knows, and the errors an install ends with.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { inEnglish, shownMessage, t } from "@/i18n";
import { MessageError } from "@/i18n/message-error";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";
import { callbackFailureText } from "./guard";
import { recordAppBlock, startFailureText, useStartFailures } from "./start-failures";
import { FALLBACK_VOCABULARY, shownVocabulary } from "./store-categories";
import { FailureNotes } from "./StoreCards";
import { StoreRail } from "./StoreRail";
import { useExtStoreUI } from "./store-ui";

beforeEach(() => {
  updateSettings({ language: "fr" });
  useExtStoreUI.setState({ browse: "home", railExpanded: true });
});
afterEach(() => {
  updateSettings({ language: "system" });
  useExtStoreUI.setState({ vocabulary: FALLBACK_VOCABULARY });
  useStartFailures.setState({}, true);
});

describe("the store's categories", () => {
  it("are named in the language in use", () => {
    render(
      <StoreRail sections={["Updates", "Browse"]} section="Browse" onSection={() => {}} categories counts={new Map()} showOther />,
    );
    screen.getByRole("button", { name: textIn("fr", "store.nav.updates") });
    screen.getByRole("button", { name: "Détail et réparation" });
    screen.getByRole("button", { name: "Toutes les extensions" });
    screen.getByRole("button", { name: "Autres" });
  });

  it("keep the registry's name when core doesn't know them", () => {
    const vocabulary = {
      ...FALLBACK_VOCABULARY,
      categories: [{ slug: "video", label: "Video", description: "Clips." }],
      groups: [
        { slug: "noise", label: "Grain and noise", category: "video" },
        { slug: "clips", label: "Trim clips", category: "video" },
      ],
    };
    const shown = shownVocabulary(t, vocabulary);
    expect(shown.categories).toEqual(vocabulary.categories);
    expect(shown.groups?.map((g) => g.label)).toEqual(["Grain et bruit", "Trim clips"]);
  });

  it("read as the registry words them in English", () => {
    const vocabulary = {
      ...FALLBACK_VOCABULARY,
      categories: [{ slug: "tone", label: "Light", description: "Brightness." }],
    };
    expect(shownVocabulary(inEnglish, vocabulary).categories).toEqual(vocabulary.categories);
  });
});

describe("why an extension isn't running", () => {
  it("is said in the language in use, and in English to a report", () => {
    const error = recordAppBlock("acme.x", "99.0.0");
    render(<FailureNotes id="acme.x" />);
    screen.getByText("Nécessite Safelight 99.0.0 ou une version plus récente");
    expect(shownMessage(error)).toBe("Nécessite Safelight 99.0.0 ou une version plus récente");
    expect(startFailureText(inEnglish, useStartFailures.getState()["acme.x"])).toBe("Needs Safelight 99.0.0 or newer");
    expect(callbackFailureText(inEnglish, { kind: "grid filter", error: "boom" })).toBe(
      "Its grid filter kept failing and is off: boom",
    );
  });

  it("carries the reason inside an install's error", () => {
    const error = new MessageError("extensions.failure.startRestored", {
      name: "Widget",
      version: "2.0.0",
      error: new MessageError("store.versions.needsApp", { version: "99.0.0" }),
      restored: "1.0.0",
    });
    expect(error.message).toBe("Widget 2.0.0 failed to start (Needs Safelight 99.0.0 or newer); 1.0.0 was restored");
    expect(shownMessage(error)).toBe(
      "Widget 2.0.0 n'a pas pu démarrer (Nécessite Safelight 99.0.0 ou une version plus récente) ; 1.0.0 a été rétablie",
    );
  });
});
