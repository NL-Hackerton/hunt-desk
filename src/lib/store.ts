"use client";

import { create } from "zustand";
import type { Intent } from "./desk";
import { persist } from "zustand/middleware";

export type Stage = "saved" | "applying" | "applied" | "interview" | "offer" | "passed";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "saved", label: "Saved" },
  { id: "applying", label: "Applying" },
  { id: "applied", label: "Applied" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "passed", label: "Passed" },
];

export type Screen = {
  id: string;
  intent: Intent;
  question: string;
  content: string;
  createdAt: number;
};

export type Job = {
  id: string;
  title: string;
  company: string;
  posting: string;
  stage: Stage;
  fitScore?: number;
  createdAt: number;
  screens: Screen[];
  /** Resume edits the user accepted, keyed by "before" text. */
  acceptedEdits: Record<string, string>;
  notes: Record<string, string>;
};

type State = {
  resume: string;
  jobs: Job[];
  activeJobId: string | null;
  setResume: (resume: string) => void;
  addJob: (posting: string) => string;
  removeJob: (id: string) => void;
  selectJob: (id: string | null) => void;
  updateJob: (id: string, patch: Partial<Omit<Job, "id">>) => void;
  putScreen: (jobId: string, screen: Screen) => void;
  toggleEdit: (jobId: string, before: string, after: string, accepted: boolean) => void;
  setNote: (jobId: string, key: string, value: string) => void;
};


/** First non-empty lines of a posting give a provisional title until the model names the role. */
function guessTitle(posting: string): { title: string; company: string } {
  const lines = posting
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return { title: (lines[0] ?? "New role").slice(0, 80), company: (lines[1] ?? "").slice(0, 60) };
}

export const useHunt = create<State>()(
  persist(
    (set) => ({
      resume: "",
      jobs: [],
      activeJobId: null,
      setResume: (resume) => set({ resume }),
      addJob: (posting) => {
        const id = Math.random().toString(36).slice(2, 10);
        const { title, company } = guessTitle(posting);
        set((s) => ({
          jobs: [
            {
              id,
              title,
              company,
              posting,
              stage: "saved",
              createdAt: Date.now(),
              screens: [],
              acceptedEdits: {},
              notes: {},
            },
            ...s.jobs,
          ],
          activeJobId: id,
        }));
        return id;
      },
      removeJob: (id) =>
        set((s) => ({
          jobs: s.jobs.filter((j) => j.id !== id),
          activeJobId: s.activeJobId === id ? null : s.activeJobId,
        })),
      selectJob: (id) => set({ activeJobId: id }),
      updateJob: (id, patch) =>
        set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) })),
      putScreen: (jobId, screen) =>
        set((s) => ({
          jobs: s.jobs.map((j) => {
            if (j.id !== jobId) return j;
            const others = j.screens.filter((x) => x.id !== screen.id);
            return { ...j, screens: [screen, ...others] };
          }),
        })),
      toggleEdit: (jobId, before, after, accepted) =>
        set((s) => ({
          jobs: s.jobs.map((j) => {
            if (j.id !== jobId) return j;
            const acceptedEdits = { ...j.acceptedEdits };
            if (accepted) acceptedEdits[before] = after;
            else delete acceptedEdits[before];
            return { ...j, acceptedEdits };
          }),
        })),
      setNote: (jobId, key, value) =>
        set((s) => ({
          jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, notes: { ...j.notes, [key]: value } } : j)),
        })),
    }),
    { name: "hunt-desk-v1" },
  ),
);

export function useActiveJob(): Job | undefined {
  return useHunt((s) => s.jobs.find((j) => j.id === s.activeJobId));
}

/** Applies accepted edits to the base resume. Edits whose "before" text is not found are appended. */
export function applyEdits(resume: string, edits: Record<string, string>): { text: string; missed: string[] } {
  let text = resume;
  const missed: string[] = [];
  for (const [before, after] of Object.entries(edits)) {
    if (before && text.includes(before)) text = text.replace(before, () => after);
    else missed.push(after);
  }
  return { text, missed };
}
