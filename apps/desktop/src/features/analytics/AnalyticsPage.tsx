import { AlertTriangle, ArrowDownRight, ArrowUpRight, RotateCw } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { type AnalyticsSummary, getAnalyticsSummary } from "@/services/analytics";
import { type Bar, BarChart } from "./BarChart";

const RANGES = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
];
const RANGE_KEY = "helm.analytics.days";

export function AnalyticsPage() {
  const [days, setDays] = useState<number>(() => Number(localStorage.getItem(RANGE_KEY)) || 30);
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getAnalyticsSummary(days));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const pickDays = (d: number) => {
    localStorage.setItem(RANGE_KEY, String(d));
    setDays(d);
  };

  return (
    <div className="mx-auto w-full max-w-[1100px] px-6 pt-5 pb-10">
      <header className="mb-6 flex items-center justify-between gap-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 text-[13px] text-fg-muted">How many bids you send, how fast, and when projects come in.</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented label="Time range" value={days} options={RANGES} onChange={pickDays} />
          <Button size="icon" onClick={load} title="Refresh" aria-label="Refresh" disabled={loading}>
            <RotateCw className={cn(loading && "animate-spin")} />
          </Button>
        </div>
      </header>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
          <AlertTriangle className="size-4 shrink-0" />
          Couldn't load analytics: {error}
        </div>
      )}

      {data ? <Summary data={data} /> : !error && <Skeleton />}
    </div>
  );
}

function Summary({ data }: { data: AnalyticsSummary }) {
  const t = data.totals;
  const rangeLabel = `last ${data.days} days`;
  const since = t.data_since ? new Date(t.data_since) : null;
  const rangeStart = new Date(data.daily[0]?.date + "T00:00:00");
  // Projects older than the stored data were deleted, so found/hours/skills cover a shorter window.
  const shortData = since && since > rangeStart;
  const sinceLabel = since?.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const projectWindow = shortData ? `since ${sinceLabel}` : rangeLabel;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        <Stat label="Bids submitted" sub={rangeLabel} value={t.submitted} delta={delta(t.submitted, t.submitted_prev)} />
        <Stat
          label="Submitted today"
          value={t.submitted_today}
          sub={`${t.matching_today.toLocaleString()} match your filter · ${t.found_today.toLocaleString()} found today`}
        />
        <Stat
          label="Bid rate"
          value={t.matching ? `${((t.submitted_of_matching / t.matching) * 100).toFixed(1)}%` : "—"}
          sub={`${t.submitted_of_matching} of ${t.matching.toLocaleString()} matching projects, ${projectWindow}`}
        />
        <Stat
          label="Time to submit"
          value={formatMinutes(data.speed.median_minutes)}
          sub={data.speed.n ? `median · ${data.speed.within_30m} of ${data.speed.n} within 30 min` : "no bids yet"}
        />
      </div>

      <Card title="Bids submitted per day" note={rangeLabel}>
        <BarChart ariaLabel="Bids submitted per day" bars={dailyBars(data)} />
      </Card>

      <div className="grid grid-cols-[3fr_2fr] gap-4">
        <PostingHours data={data} window={projectWindow} />
        <Card title="Skills you bid on most" note={projectWindow}>
          <SkillList skills={data.skills} />
        </Card>
      </div>
    </div>
  );
}

function Card({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-md border border-border bg-surface px-5 pt-4 pb-5">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="shrink-0 text-[13px] font-semibold">{title}</h2>
          {note && <span className="truncate text-[12px] text-fg-muted">{note}</span>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Stat({ label, value, sub, delta }: { label: string; value: number | string; sub: string; delta?: number | null }) {
  return (
    <div className="rounded-md border border-border bg-surface px-4 py-3.5">
      <div className="text-[12px] text-fg-muted">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">
          {typeof value === "number" ? value.toLocaleString() : value}
        </span>
        {delta != null && (
          <span
            className={cn("flex items-center text-[12px] font-medium tabular-nums", delta >= 0 ? "text-active" : "text-danger")}
            title="Compared with the period before"
          >
            {delta >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <div className="mt-1.5 text-[12px] leading-snug text-fg-muted">
        {sub}
      </div>
    </div>
  );
}

type HourSeries = "matching" | "posted";
const HOUR_SERIES_KEY = "helm.analytics.hours";

/** Projects posted per hour of the day: only those matching the Find filter, or all of them. */
function PostingHours({ data, window }: { data: AnalyticsSummary; window: string }) {
  const [series, setSeries] = useState<HourSeries>(() =>
    localStorage.getItem(HOUR_SERIES_KEY) === "posted" ? "posted" : "matching",
  );
  const pick = (s: HourSeries) => {
    localStorage.setItem(HOUR_SERIES_KEY, s);
    setSeries(s);
  };
  return (
    <Card
      title="When projects are posted"
      note={window}
      action={
        <Segmented
          label="Which projects"
          value={series}
          onChange={pick}
          options={[
            { value: "matching", label: "Your filter" },
            { value: "posted", label: "All projects" },
          ]}
        />
      }
    >
      {series === "matching" && !data.filter_set ? (
        <p className="text-[13px] text-fg-muted">Set a filter on Find projects to see when matching projects are posted.</p>
      ) : (
        <>
          <BarChart ariaLabel="Projects posted by hour of day" height={150} bars={hourBars(data, series)} />
          <PeakHours data={data} series={series} />
        </>
      )}
    </Card>
  );
}

function PeakHours({ data, series }: { data: AnalyticsSummary; series: HourSeries }) {
  const top = [...data.hourly].filter((h) => h[series] > 0).sort((a, b) => b[series] - a[series]).slice(0, 3);
  if (!top.length) return null;
  return (
    <p className="mt-4 text-[12px] text-fg-muted">
      Busiest hours (your time):{" "}
      <span className="text-fg">{top.map((h) => hourRange(h.hour)).join(", ")}</span>
    </p>
  );
}

function SkillList({ skills }: { skills: AnalyticsSummary["skills"] }) {
  if (!skills.length) return <p className="text-[13px] text-fg-muted">No bids in this period yet.</p>;
  const max = Math.max(...skills.map((s) => s.submitted));
  return (
    <ul className="space-y-3">
      {skills.map((s) => (
        <li key={s.skill} title={`${s.submitted} bids on ${s.found} ${s.skill} projects found`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[12px]">
            <span className="truncate text-fg">{s.skill}</span>
            <span className="shrink-0 text-fg-muted tabular-nums">
              <span className="font-medium text-fg">{s.submitted}</span> of {s.found} ·{" "}
              {Math.round((s.submitted / Math.max(1, s.found)) * 100)}%
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-elevated">
            <div className="h-full rounded-full bg-accent/80" style={{ width: `${(s.submitted / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-md border border-border bg-surface" />
        ))}
      </div>
      <div className="h-[270px] animate-pulse rounded-md border border-border bg-surface" />
    </div>
  );
}

function dailyBars(data: AnalyticsSummary): Bar[] {
  const n = data.daily.length;
  const every = n <= 7 ? 1 : n <= 31 ? 5 : 15;
  return data.daily.map((d, i) => {
    const date = new Date(d.date + "T00:00:00");
    const isLast = i === n - 1;
    return {
      key: d.date,
      value: d.submitted,
      label: isLast ? "Today" : (n - 1 - i) % every === 0 && n - 1 - i > every / 2 ? date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "",
      title: isLast ? "Today" : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
      detail: `${d.submitted} ${d.submitted === 1 ? "bid" : "bids"}${d.found ? ` · ${d.matching} matching of ${d.found.toLocaleString()} found` : ""}`,
    };
  });
}

function hourBars(data: AnalyticsSummary, series: HourSeries): Bar[] {
  return data.hourly.map((h) => ({
    key: String(h.hour),
    value: h[series],
    label: h.hour % 6 === 0 ? hourLabel(h.hour) : "",
    title: hourRange(h.hour),
    detail: `${h.matching.toLocaleString()} match your filter · ${h.posted.toLocaleString()} posted in all`,
  }));
}

function hourLabel(h: number): string {
  return new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
}

function hourRange(h: number): string {
  return `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`;
}

function delta(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

function formatMinutes(m: number | null): string {
  if (m == null) return "—";
  if (m < 1) return "<1 min";
  if (m < 60) return `${Math.round(m)} min`;
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  return r ? `${h}h ${r}m` : `${h}h`;
}
