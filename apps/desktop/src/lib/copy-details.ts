import { longAge, postedAt } from "@/lib/format";
import type { Project, ProjectDetails } from "@/types/project";

const LANGUAGES: Record<string, string> = {
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese",
  ru: "Russian", zh: "Chinese", ja: "Japanese", ar: "Arabic", el: "Greek", nl: "Dutch",
  pl: "Polish", tr: "Turkish", hi: "Hindi", id: "Indonesian", vi: "Vietnamese", ko: "Korean",
};

export function languageName(code: string | null | undefined): string | null {
  return code ? (LANGUAGES[code] ?? code.toUpperCase()) : null;
}

/**
 * Plain-text summary of a project for pasting anywhere (chat, notes, an AI prompt):
 * title, link, budget, bids, dates, client, skills and the full description.
 * Uses the fresh Freelancer details when they are loaded.
 */
export function projectDetailsText(p: Project, d: ProjectDetails | null, now = Date.now()): string {
  const sign = p.bid_currency_sign || "$";
  const client = d?.client;
  const lines: string[] = [p.title, p.url, ""];
  const add = (label: string, value: string | null | undefined | false) => {
    if (value) lines.push(`${label}: ${value}`);
  };

  const type = p.budget_type === "hourly" ? "hourly" : p.budget_type === "fixed" ? "fixed price" : null;
  const commitment = d?.hourly_commitment ? `, ${d.hourly_commitment.hours} h/${d.hourly_commitment.interval ?? "week"}` : "";
  add("Budget", p.budget_text && `${p.budget_text}${type ? ` (${type}${commitment})` : ""}`);
  add(
    "Bids",
    p.bid_count != null && `${p.bid_count}${p.bid_avg ? ` (average ${sign}${Math.round(p.bid_avg).toLocaleString("en-US")})` : ""}`,
  );

  const posted = postedAt(p);
  add("Posted", `${new Date(posted).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} (${longAge(posted, now)})`);
  if (d?.bidding_ends_at) {
    const ends = new Date(d.bidding_ends_at);
    add("Bidding ends", `${ends.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}${ends.getTime() < now ? " (ended)" : ""}`);
  }

  const city = client?.city ?? p.client_location;
  const country = client?.country ?? p.client_country;
  add("Client", [city, country].filter(Boolean).join(", "));

  const rating = client?.rating ?? p.client_rating;
  const reviews = client?.reviews ?? p.client_review_count;
  const ratingParts =
    rating && rating > 0
      ? [
          `${rating.toFixed(1)}/5${reviews ? ` from ${reviews} reviews` : ""}`,
          client?.on_time_pct != null && `${client.on_time_pct}% on time`,
          client?.on_budget_pct != null && `${client.on_budget_pct}% on budget`,
        ].filter(Boolean)
      : ["New client, no reviews"];
  add("Client rating", ratingParts.join(", "));

  add("Language", languageName(d?.language));
  add("Upgrades", d?.upgrades.length ? d.upgrades.join(", ") : null);
  add("Skills", p.skills.join(", "));

  lines.push("", "Description:", p.description.trim() || "(none)");
  return lines.join("\n");
}
