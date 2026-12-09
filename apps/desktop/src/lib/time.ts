/**
 * Every date and time in Helm is shown in Eastern Time (New York), whatever the computer's clock is set to.
 * "Today", "Yesterday" and day buckets follow the Eastern calendar too.
 */
export const TIME_ZONE = "America/New_York";
export const TZ_LABEL = "ET";

const LOCALE = "en-US";

/** Format an instant in Eastern Time. */
export function fmt(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  return new Date(value).toLocaleString(LOCALE, { ...options, timeZone: TIME_ZONE });
}

/** Full date and time with seconds, e.g. "Dec 9, 2026, 7:35:47 AM ET". */
export function fullStamp(value: string | number | Date): string {
  return `${fmt(value, { dateStyle: "medium", timeStyle: "medium" })} ${TZ_LABEL}`;
}

/** Date and time without seconds, e.g. "Dec 9, 2026, 7:35 AM ET". */
export function shortStamp(value: string | number | Date): string {
  return `${fmt(value, { dateStyle: "medium", timeStyle: "short" })} ${TZ_LABEL}`;
}

/** The Eastern calendar day of an instant as "YYYY-MM-DD". */
export function dayKey(value: string | number | Date): string {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

/** Whole days between two "YYYY-MM-DD" keys (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
}

/** Label a "YYYY-MM-DD" calendar day (no time-zone shift), e.g. "Dec 9" or "Tue, Dec 9". */
export function dayLabel(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(key + "T12:00:00Z").toLocaleDateString(LOCALE, { ...options, timeZone: "UTC" });
}

/** Label an hour of the day, e.g. 0 → "12 AM", 15 → "3 PM". */
export function hourLabel(hour: number): string {
  return new Date(Date.UTC(2000, 0, 1, hour)).toLocaleTimeString(LOCALE, { hour: "numeric", timeZone: "UTC" });
}
