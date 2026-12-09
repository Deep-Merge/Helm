import { api } from "./api";
import { TIME_ZONE } from "@/lib/time";

export interface AnalyticsSummary {
  days: number;
  tz: string;
  totals: {
    submitted: number;
    submitted_prev: number;
    submitted_today: number;
    found_today: number;
    found: number;
    submitted_of_found: number;
    data_since: string | null;
    matching: number;
    matching_today: number;
    submitted_of_matching: number;
  };
  daily: { date: string; submitted: number; found: number; matching: number }[];
  hourly: { hour: number; posted: number; matching: number }[];
  /** False when the Find page has no saved filter yet. */
  filter_set: boolean;
  speed: { n: number; median_minutes: number | null; within_30m: number };
  skills: { skill: string; submitted: number; found: number }[];
  /** Monday first. Averages are per full recorded day of that weekday in the range. */
  weekdays: Weekday[];
}

export interface Weekday {
  weekday: number;
  days: number;
  /** Days skipped because Helm recorded almost nothing (it wasn't running). */
  gaps: number;
  posted: number;
  matching: number;
  submitted: number;
  avg_posted: number;
  avg_matching: number;
  avg_submitted: number;
}

export function getAnalyticsSummary(days: number): Promise<AnalyticsSummary> {
  return api(`/analytics/summary?days=${days}&tz=${encodeURIComponent(TIME_ZONE)}`);
}
