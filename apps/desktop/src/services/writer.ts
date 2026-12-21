import { api } from "./api";

export interface WriterModel {
  id: string;
  name: string;
  tagline: string;
  detail: string;
  price: string;
  speed: string;
  recommended?: boolean;
}

export interface PortfolioItem {
  id?: string;
  title: string;
  summary: string;
  stack: string;
  link: string;
}

export type Effort = "low" | "medium" | "high";

export interface WriterSettings {
  key_set: boolean;
  /** Last 4 characters of the saved key; the key itself never leaves the API. */
  key_hint: string | null;
  model: string;
  effort: Effort;
  proposal_rules: string;
  question_rules: string;
  /** Strategic questions in the questions box (1-4). */
  question_count: number;
  /** Name under "Thanks," at the end of each proposal; empty means "Thanks" only. */
  sign_name: string;
  /** Automatic writing (auto-write, Ctrl+click) only scores the fit: no proposal or questions. */
  score_only: boolean;
  portfolio: PortfolioItem[];
  models: WriterModel[];
  defaults: { proposal_rules: string; question_rules: string };
}

export type WriterPatch = Partial<Pick<WriterSettings, "model" | "effort" | "proposal_rules" | "question_rules" | "question_count" | "sign_name" | "score_only" | "portfolio">>;

export function getWriter(): Promise<WriterSettings> {
  return api("/settings/writer");
}

export function patchWriter(patch: WriterPatch): Promise<WriterSettings> {
  return api("/settings/writer", { method: "PATCH", json: patch });
}

export function saveClaudeKey(value: string): Promise<WriterSettings> {
  return api("/settings/writer/key", { method: "PUT", json: { value } });
}

export function removeClaudeKey(): Promise<WriterSettings> {
  return api("/settings/writer/key", { method: "DELETE" });
}
