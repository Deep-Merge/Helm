import { api } from "./api";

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
  };
  daily: { date: string; submitted: number; found: number }[];
  hourly: { hour: number; posted: number }[];
  speed: { n: number; median_minutes: number | null; within_30m: number };
  skills: { skill: string; submitted: number; found: number }[];
}

export function getAnalyticsSummary(days: number): Promise<AnalyticsSummary> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return api(`/analytics/summary?days=${days}&tz=${encodeURIComponent(tz)}`);
}
