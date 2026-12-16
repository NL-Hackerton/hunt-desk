"use client";

import { createContext, useContext } from "react";
import type { Stage } from "./store";

export type Intent = "fit" | "tailor" | "cover" | "interview" | "followup" | "ask";

/** Commands that generated screens can send back to the app shell. */
export type DeskActions = {
  jobId: string;
  streaming: boolean;
  ask: (intent: Intent, question: string) => void;
  setStage: (stage: Stage) => void;
};

export const DeskContext = createContext<DeskActions | null>(null);

export function useDesk(): DeskActions {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error("useDesk must be used inside DeskContext");
  return desk;
}
