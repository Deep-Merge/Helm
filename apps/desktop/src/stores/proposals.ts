import { create } from "zustand";
import { errorMessage } from "@/services/api";
import { type GeneratedBid, generateBid } from "@/services/projects";
import type { Project } from "@/types/project";

export interface ProposalJob {
  status: "writing" | "done" | "error";
  result?: GeneratedBid;
  error?: string;
}

interface ProposalStore {
  /** Proposal writing per project id; lives outside the project page so it keeps going in the background. */
  jobs: Record<string, ProposalJob>;
  /** Write a proposal. `reuse` returns the saved one instead, if the project already has one. */
  write: (project: Project, opts?: { reuse?: boolean }) => void;
  stop: (projectId: string) => void;
}

const controllers = new Map<string, AbortController>();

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
      put(project.id, { status: "writing" });
      generateBid(project, { signal: ctrl.signal, reuseLatest: opts.reuse })
        .then((result) => put(project.id, { status: "done", result }))
        .catch((e) => put(project.id, ctrl.signal.aborted ? null : { status: "error", error: errorMessage(e) }))
        .finally(() => controllers.delete(project.id));
    },

    stop: (projectId) => controllers.get(projectId)?.abort(),
  };
});
