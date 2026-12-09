import { dayKey, dayLabel, daysBetween, fmt, TZ_LABEL } from "./time";

/** "now", "45s", "12m", "3h", "2d" — short age for lists. */
export function shortAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 10) return "now";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** "12 seconds ago" style, for detail views. */
export function longAge(iso: string | null | undefined, now = Date.now()): string {
  const a = shortAge(iso, now);
  if (!a) return "";
  if (a === "now") return "just now";
  const n = Number.parseInt(a, 10);
  const unit = { s: "second", m: "minute", h: "hour", d: "day" }[a.slice(-1)] ?? "";
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/** Posted time of a project: Freelancer's own timestamp when known. */
export function postedAt(p: { freelancer_posted_at?: string | null; first_seen_at: string }): string {
  return p.freelancer_posted_at || p.first_seen_at;
}

/** Compact budget: "$250–750", "$15–25/h". */
export function shortBudget(p: {
  budget_min?: number | null;
  budget_max?: number | null;
  budget_type?: string;
  bid_currency_sign?: string | null;
  budget_text: string | null;
}): string {
  const sign = p.bid_currency_sign || "$";
  const suffix = p.budget_type === "hourly" ? "/h" : "";
  const lo = p.budget_min;
  const hi = p.budget_max;
  const n = (v: number) => v.toLocaleString("en-US");
  if (lo != null && hi != null && lo !== hi) return `${sign}${n(lo)}–${n(hi)}${suffix}`;
  if (lo != null || hi != null) return `${sign}${n((lo ?? hi)!)}${suffix}`;
  return p.budget_text ?? "";
}

/** Exact post time in Eastern Time: "Today 11:40:15 PM ET", "Yesterday 9:02:44 AM ET", "Dec 5, 3:18:07 PM ET". */
export function exactTime(iso: string, now: number): string {
  const day = dayKey(iso);
  const today = dayKey(now);
  const days = daysBetween(day, today);
  const date =
    days === 0
      ? "Today"
      : days === 1
        ? "Yesterday"
        : dayLabel(day, { month: "short", day: "numeric", ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) }) + ",";
  return `${date} ${fmt(iso, { hour: "numeric", minute: "2-digit", second: "2-digit" })} ${TZ_LABEL}`;
}
