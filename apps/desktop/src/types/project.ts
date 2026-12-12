export interface Project {
  id: string;
  freelancer_project_id: string;
  url: string;
  title: string;
  description: string;
  budget_text: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  budget_type?: "fixed" | "hourly" | "unknown";
  client_country?: string | null;
  client_country_flag?: string | null;
  client_location?: string | null;
  client_rating?: number | null;
  client_review_count?: number | null;
  bid_count?: number | null;
  bid_avg?: number | null;
  bid_currency_sign?: string | null;
  skills: string[];
  status: string;
  first_seen_at: string;
  discovered_at?: string | null;
  freelancer_posted_at?: string | null;
  submitted_at: string | null;
  /** Claude's fit assessment (0–100), saved when a proposal is written. */
  fit_score?: number | null;
  fit_summary?: string | null;
  fit_strengths?: string[] | null;
  risk_notes?: string | null;
}

/** Fresh facts from Freelancer, loaded when a project is opened. */
export interface ProjectDetails {
  language: string | null;
  status: string | null;
  bid_period_days: number | null;
  bidding_ends_at: string | null;
  upgrades: string[];
  hourly_commitment: { hours: number; interval: string | null } | null;
  client: {
    city: string | null;
    country: string | null;
    country_code: string | null;
    rating: number | null;
    reviews: number | null;
    on_time_pct: number | null;
    on_budget_pct: number | null;
    positive_pct: number | null;
    payment_rating: number | null;
    communication_rating: number | null;
  };
}

export interface Bid {
  id: string;
  project_id: string;
  version: number;
  proposal_text: string;
  bid_amount: number | null;
  delivery_days: number | null;
  questions: string[];
  model_used: string | null;
  created_at: string;
}

/** Which bucket of projects the list shows. */
export type Pipeline = "new" | "seen" | "submitted" | "all";

export type SortOrder = "newest" | "price_desc" | "price_asc" | "fit_desc";

export interface FindFilters {
  q: string;
  skills: string[];
  excludeCountries: string[];
  budgetType: "any" | "fixed" | "hourly";
  minBudget: string;
  maxBudget: string;
  minHourly: string;
  maxHourly: string;
  days: "" | "1" | "3" | "7" | "30";
  sort: SortOrder;
}

export const EMPTY_FILTERS: FindFilters = {
  q: "",
  skills: [],
  excludeCountries: [],
  budgetType: "any",
  minBudget: "",
  maxBudget: "",
  minHourly: "",
  maxHourly: "",
  days: "",
  sort: "newest",
};

export interface FindPage {
  projects: Project[];
  total: number;
  page: number;
  total_pages: number;
  pipeline_counts: Record<Pipeline, number>;
}

/** Live discovery status from the API's background checker. */
export interface LiveStatus {
  running: boolean;
  interval_sec: number;
  last_check_at: string | null;
  last_new_at: string | null;
  last_error: string | null;
  paused_until: string | null;
  checks: number;
  /** Set while Helm fetches projects posted during a gap (closed, asleep, offline). */
  catching_up?: { since: string; gap_sec: number } | null;
  last_catch_up?: { at: string; since: string; gap_sec: number; recovered: number } | null;
}

export interface LiveProjects {
  new: number;
  /** True when these came from a catch-up, not the live check. */
  recovered?: boolean;
  matching: { id: string; title: string; budget_text: string | null; url: string; posted_at?: string | null }[];
}
