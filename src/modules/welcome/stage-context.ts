// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { createContext, useContext } from "react";
import type { WelcomeStage } from "@/extensions/api/welcome";

const WelcomeStageContext = createContext<WelcomeStage | null>(null);

export const WelcomeStageProvider = WelcomeStageContext.Provider;

/** The welcome screen's stage, in a component mounted into one of its slots; null anywhere else. */
export function useWelcomeStage(): WelcomeStage | null {
  return useContext(WelcomeStageContext);
}
