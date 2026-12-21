import { create } from "zustand";
import { errorMessage } from "@/services/api";
import { type GeneratedBid, generateBid } from "@/services/projects";
import { getWriter } from "@/services/writer";
import type { Project } from "@/types/project";

export interface ProposalJob {
  status: "writing" | "done" | "error";
  /** Only the fit is being scored (an automatic write with Fit score only on). */
  scoreOnly?: boolean;
  result?: GeneratedBid;
  error?: string;
}

interface ProposalStore {
  /** Proposal writing per project id; lives outside the project page so it keeps going in the background. */
  jobs: Record<string, ProposalJob>;
  /** Write a proposal. `reuse` returns the saved one instead, if the project already has one.
   *  `auto`: started by Helm (auto-write, Ctrl+click), so Settings → Fit score only applies. */
  write: (project: Project, opts?: { reuse?: boolean; auto?: boolean }) => void;
  stop: (projectId: string) => void;
}

const controllers = new Map<string, AbortController>();

/** Settings → AI writer → Fit score only, as last read; the settings page updates it on change. */
let scoreOnlyPref: boolean | null = null;

export function setScoreOnlyPref(value: boolean) {
  scoreOnlyPref = value;
}

async function scoreOnly(): Promise<boolean> {
  if (scoreOnlyPref === null) {
    try {
      scoreOnlyPref = (await getWriter()).score_only;
    } catch {
      return false; // can't tell: write as before
    }
  }
  return scoreOnlyPref;
}

export const useProposals = create<ProposalStore>((set, get) => {
  const put = (id: string, job: ProposalJob | null) => {
    const jobs = { ...get().jobs };
    if (job) jobs[id] = job;
    else delete jobs[id];
    set({ jobs });
  };

  return {
    jobs: {},

    write: (project, opts = {}) => {
      if (get().jobs[project.id]?.status === "writing") return;
      const ctrl = new AbortController();
      controllers.set(project.id, ctrl);
      const scoring = opts.auto && scoreOnlyPref === true;
      put(project.id, { status: "writing", scoreOnly: scoring });
      (opts.auto ? scoreOnly() : Promise.resolve(false))
        .then((only) => {
          if (only !== scoring && !ctrl.signal.aborted) put(project.id, { status: "writing", scoreOnly: only });
          return generateBid(project, { signal: ctrl.signal, reuseLatest: opts.reuse, scoreOnly: only });
        })
        .then((result) => {
          put(project.id, { status: "done", result });
          // Show the new fit score in the project list straight away.
          if (result.fit_score != null) {
            void import("@/stores/find").then(({ useFind }) =>
              useFind.setState((s) => ({
                projects: s.projects.map((p) =>
                  p.id === project.id
                    ? { ...p, fit_score: result.fit_score, fit_summary: result.fit_summary, fit_strengths: result.fit_strengths, risk_notes: result.risk_notes }
                    : p,
                ),
              })),
            );
          }
        })
        .catch((e) => put(project.id, ctrl.signal.aborted ? null : { status: "error", error: errorMessage(e) }))
        .finally(() => controllers.delete(project.id));
    },

    stop: (projectId) => controllers.get(projectId)?.abort(),
  };
});
