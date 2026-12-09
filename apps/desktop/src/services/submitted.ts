import { api } from "@/services/api";
import type { Project } from "@/types/project";

export interface SubmittedBid {
  id: string;
  proposal_text: string;
  bid_amount: number | null;
  delivery_days: number | null;
  questions: string[];
  model_used: string | null;
  created_at: string | null;
}

export interface SubmittedItem {
  project: Project;
  /** The latest proposal Helm saved for this project, if any. */
  bid: SubmittedBid | null;
}

export interface SubmittedStats {
  total: number;
  today: number;
  week: number;
  with_proposal: number;
}

export interface SubmittedList {
  items: SubmittedItem[];
  matching: number;
  stats: SubmittedStats;
}

/** Projects you bid on, newest submission first. `days` counts Eastern-Time calendar days including today. */
export function listSubmitted(days: number | null, q: string): Promise<SubmittedList> {
  const p = new URLSearchParams();
  if (days) p.set("days", String(days));
  if (q.trim()) p.set("q", q.trim());
  return api<SubmittedList>(`/projects/submitted?${p.toString()}`);
}
