import { api } from "./api";

/** valid: true = Freelancer accepts it, false = expired, null = couldn't check (offline). */
export interface FreelancerLogin {
  connected: boolean;
  valid?: boolean | null;
  username?: string;
  error?: string;
}

export function getFreelancerLogin(): Promise<FreelancerLogin> {
  return api("/settings/freelancer-login");
}

export function saveFreelancerLogin(value: string): Promise<FreelancerLogin> {
  return api("/settings/freelancer-login", { method: "PUT", json: { value } });
}

export function removeFreelancerLogin(): Promise<FreelancerLogin> {
  return api("/settings/freelancer-login", { method: "DELETE" });
}

export interface BoardComment {
  id: number;
  user_id: number;
  message: string;
  time: number; // unix seconds
  replies: BoardComment[];
}

export interface BoardUser {
  username: string;
  name: string;
  avatar: string | null;
  is_client: boolean;
}

export interface ClarificationBoard {
  count?: number;
  comments?: BoardComment[];
  users?: Record<string, BoardUser>;
  /** The Freelancer account of the saved login. */
  me?: string | null;
  /** "login_missing", "login_expired" or a message. */
  error?: string;
}

/** A board as saved in the database. board is null when it was never loaded. */
export interface SavedBoard {
  board: ClarificationBoard | null;
  fetched_at: string | null;
  /** Set by refresh when Freelancer couldn't be read; board is then the old saved copy. */
  error?: string;
}

/** The saved copy only; doesn't contact Freelancer. */
export function getSavedClarifications(projectId: string): Promise<SavedBoard> {
  return api(`/projects/${projectId}/clarifications`);
}

/** Reads the board from Freelancer and saves it. */
export function refreshClarifications(projectId: string): Promise<SavedBoard> {
  return api(`/projects/${projectId}/clarifications/refresh`, { method: "POST" });
}
