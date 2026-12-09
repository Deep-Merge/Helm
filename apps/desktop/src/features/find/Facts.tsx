import { Loader2, Star } from "lucide-react";
import type { ReactNode } from "react";
import { Flag } from "@/components/shared/Flag";
import { useNow } from "@/hooks/useNow";
import { longAge, postedAt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project, ProjectDetails } from "@/types/project";

const LANGUAGES: Record<string, string> = {
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese",
  ru: "Russian", zh: "Chinese", ja: "Japanese", ar: "Arabic", el: "Greek", nl: "Dutch",
  pl: "Polish", tr: "Turkish", hi: "Hindi", id: "Indonesian", vi: "Vietnamese", ko: "Korean",
};

/** Key facts in a grid: budget, bids, posting time, bidding deadline, client. */
export function Facts({ project: p, details: d, loading, error }: {
  project: Project;
  details: ProjectDetails | null;
  loading: boolean;
  error?: string;
}) {
  const now = useNow(10_000);
  const sign = p.bid_currency_sign || "$";
  const posted = postedAt(p);
  const client = d?.client;
  const rating = client?.rating ?? p.client_rating;
  const reviews = client?.reviews ?? p.client_review_count;
  const commitment = d?.hourly_commitment;
  const endsIn = d?.bidding_ends_at ? Date.parse(d.bidding_ends_at) - now : null;

  return (
    <section className="mt-5 rounded-md border border-border bg-surface">
      {d && (d.upgrades.length > 0 || (d.status && d.status !== "open")) && (
        <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2.5">
          {d.status && d.status !== "open" && (
            <span className="rounded-[5px] bg-danger/15 px-2 py-0.5 text-[12px] text-danger">
              {d.status === "frozen" || d.status === "closed" ? "Closed for bids" : d.status}
            </span>
          )}
          {d.upgrades.map((u) => (
            <span
              key={u}
              className={cn(
                "rounded-[5px] px-2 py-0.5 text-[12px]",
                u === "Urgent" ? "bg-warning/15 text-warning" : "bg-accent/12 text-accent",
              )}
            >
              {u}
            </span>
          ))}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-3.5 lg:grid-cols-3">
        <Fact label="Budget">
          {p.budget_text ?? "—"}
          {commitment && (
            <span className="block text-fg-muted">
              {commitment.hours} h/{commitment.interval ?? "week"}
            </span>
          )}
        </Fact>
        <Fact label="Bids">
          {p.bid_count ?? "—"}
          {p.bid_avg ? <span className="text-fg-muted"> · avg {sign}{Math.round(p.bid_avg).toLocaleString("en-US")}</span> : null}
        </Fact>
        <Fact label="Posted">
          <span title={new Date(posted).toLocaleString()}>{longAge(posted, now)}</span>
          <span className="block text-fg-muted">{new Date(posted).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
        </Fact>
        <Fact label="Client">
          <span className="flex items-center gap-1.5">
            <Flag code={client?.country_code ?? p.client_country_flag} />
            {client?.country ?? p.client_country ?? "—"}
          </span>
          {(client?.city ?? p.client_location) && <span className="block text-fg-muted">{client?.city ?? p.client_location}</span>}
        </Fact>
        <Fact label="Client rating">
          {rating && rating > 0 ? (
            <span className="flex items-center gap-1">
              <Star className="size-3 fill-warning text-warning" />
              {rating.toFixed(1)}
              <span className="text-fg-muted">{reviews ? ` · ${reviews} reviews` : ""}</span>
            </span>
          ) : (
            <span className="text-fg-muted">New client, no reviews</span>
          )}
          {client && (client.on_time_pct != null || client.on_budget_pct != null) && (
            <span className="block text-fg-muted">
              {[
                client.on_time_pct != null && `${client.on_time_pct}% on time`,
                client.on_budget_pct != null && `${client.on_budget_pct}% on budget`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </Fact>
        <Fact label="Bidding">
          {endsIn == null ? (
            <span className="text-fg-muted">{loading ? "…" : "—"}</span>
          ) : endsIn > 0 ? (
            <>
              Ends in {formatLeft(endsIn)}
              {d?.language && <span className="block text-fg-muted">{LANGUAGES[d.language] ?? d.language.toUpperCase()}</span>}
            </>
          ) : (
            <span className="text-danger">Ended</span>
          )}
        </Fact>
      </dl>

      {(loading || error) && (
        <p className="flex items-center gap-2 border-t border-border px-4 py-2 text-[12px] text-fg-muted">
          {loading ? (
            <>
              <Loader2 className="size-3 animate-spin" /> Getting current details from Freelancer…
            </>
          ) : (
            <>Showing saved details. {error}</>
          )}
        </p>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium tracking-[0.06em] text-fg-muted/80 uppercase">{label}</dt>
      <dd className="mt-0.5 text-[13px] tabular-nums select-text">{children}</dd>
    </div>
  );
}

function formatLeft(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  if (h >= 1) return `${h} h`;
  return `${Math.max(1, Math.floor(ms / 60_000))} min`;
}
