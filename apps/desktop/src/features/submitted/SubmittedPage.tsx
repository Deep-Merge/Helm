import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  FileText,
  PanelTop,
  RotateCw,
  Search,
  Send,
  Sparkles,
  Undo2,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { EmptyState } from "@/components/shared/EmptyState";
import { Flag } from "@/components/shared/Flag";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { Segmented } from "@/components/ui/Segmented";
import { exactTime, postedAt, shortBudget } from "@/lib/format";
import { dayKey, dayLabel, daysBetween, fmt, TZ_LABEL } from "@/lib/time";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { setProjectStatus } from "@/services/projects";
import { listSubmitted, type SubmittedItem, type SubmittedList } from "@/services/submitted";
import { openExternal } from "@/services/windows";
import { formatQuestions, useQuestionFormat } from "@/stores/questionFormat";
import { useTabs } from "@/stores/tabs";

const RANGES = [
  { value: 1, label: "Today" },
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 0, label: "All" },
];
const RANGE_KEY = "helm.submitted.days";

export function SubmittedPage() {
  const [days, setDays] = useState<number>(() => {
    const saved = localStorage.getItem(RANGE_KEY);
    return saved === null ? 7 : Number(saved) || 0;
  });
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<SubmittedList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(query), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await listSubmitted(days || null, q);
      setData(next);
      setError(null);
      setSelectedId((id) => (id && next.items.some((x) => x.project.id === id) ? id : (next.items[0]?.project.id ?? null)));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [days, q]);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const pickDays = (d: number) => {
    localStorage.setItem(RANGE_KEY, String(d));
    setDays(d);
  };

  const items = data?.items ?? [];
  const selected = items.find((x) => x.project.id === selectedId) ?? null;

  const unsubmit = async (id: string) => {
    try {
      await setProjectStatus(id, "viewed");
      useTabs.getState().setStatus(id, "viewed");
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  useListKeys(items, selectedId, setSelectedId);

  return (
    <div className="mx-auto w-full max-w-[1320px] px-6 pt-5 pb-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Submitted</h1>
          <p className="mt-1 text-[13px] text-fg-muted">Every project you bid on, with the proposal you sent.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              placeholder="Search title, description, proposal"
              spellCheck={false}
              className="w-64 pl-8"
            />
          </div>
          <Segmented label="Time range" value={days} options={RANGES} onChange={pickDays} />
          <Button size="icon" onClick={() => void load()} title="Refresh" aria-label="Refresh" disabled={loading}>
            <RotateCw className={cn(loading && "animate-spin")} />
          </Button>
        </div>
      </header>

      {data && <StatsStrip stats={data.stats} />}

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
          <AlertTriangle className="size-4 shrink-0" />
          {error}
        </div>
      )}

      {!data && !error ? (
        <LoadingSkeleton />
      ) : items.length === 0 ? (
        <div className="pt-10">
          <EmptyState
            icon={Send}
            title={q ? "No submitted projects match" : "Nothing submitted in this range"}
            description={
              q
                ? "Try another word, or widen the time range."
                : "Mark a project as submitted on Find projects (S, or the Submitted button) and it shows up here with its proposal."
            }
          />
        </div>
      ) : (
        <div className="flex items-start gap-5">
          <SubmittedListPane items={items} selectedId={selectedId} onSelect={setSelectedId} matching={data?.matching ?? 0} />
          <div className="sticky top-0 min-w-0 flex-1">
            {selected && <SubmissionDetail key={selected.project.id} item={selected} onUnsubmit={unsubmit} />}
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Keyboard: ↑/↓ (or J/K) move through the list ---------------------------

function useListKeys(items: SubmittedItem[], selectedId: string | null, select: (id: string) => void) {
  const ref = useRef({ items, selectedId });
  ref.current = { items, selectedId };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable], [aria-haspopup]")) return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const { items, selectedId } = ref.current;
      const i = items.findIndex((x) => x.project.id === selectedId);
      const key = e.key.toLowerCase();
      let next: SubmittedItem | undefined;
      if (key === "arrowdown" || key === "j") next = items[Math.min(items.length - 1, i + 1)];
      else if (key === "arrowup" || key === "k") next = items[Math.max(0, i - 1)];
      else return;
      e.preventDefault();
      if (next) {
        select(next.project.id);
        document.querySelector(`[data-submitted-id="${next.project.id}"]`)?.scrollIntoView({ block: "nearest" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);
}

// ---- Stats ---------------------------------------------------------------------

function StatsStrip({ stats }: { stats: SubmittedList["stats"] }) {
  const tiles = [
    { label: "Today", value: stats.today },
    { label: "Last 7 days", value: stats.week },
    { label: "All time", value: stats.total },
    {
      label: "With a saved proposal",
      value: stats.with_proposal,
      note: stats.total ? `${Math.round((stats.with_proposal / stats.total) * 100)}%` : undefined,
    },
  ];
  return (
    <div className="mb-5 grid grid-cols-4 divide-x divide-border overflow-hidden rounded-md border border-border bg-surface">
      {tiles.map((t) => (
        <div key={t.label} className="px-5 py-3.5">
          <div className="text-[12px] text-fg-muted">{t.label}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-semibold tracking-tight tabular-nums">{t.value.toLocaleString("en-US")}</span>
            {t.note && <span className="text-[12px] text-fg-muted tabular-nums">{t.note}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- List ----------------------------------------------------------------------

function submittedAt(item: SubmittedItem): string {
  return item.project.submitted_at || item.project.first_seen_at;
}

function dayHeading(key: string): string {
  const diff = daysBetween(key, dayKey(Date.now()));
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return dayLabel(key, { weekday: "long", month: "short", day: "numeric" });
}

function SubmittedListPane({ items, selectedId, onSelect, matching }: {
  items: SubmittedItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  matching: number;
}) {
  const groups = useMemo(() => {
    const out: { key: string; items: SubmittedItem[] }[] = [];
    for (const item of items) {
      const key = dayKey(submittedAt(item));
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(item);
      else out.push({ key, items: [item] });
    }
    return out;
  }, [items]);

  return (
    <div className="w-[44%] max-w-[560px] shrink-0">
      {groups.map((g) => (
        <section key={g.key} className="mb-4">
          <div className="sticky top-0 z-10 mb-1 flex items-baseline justify-between bg-canvas/95 px-1 py-1.5 backdrop-blur">
            <h2 className="text-[11px] font-medium tracking-[0.08em] text-fg-muted uppercase">{dayHeading(g.key)}</h2>
            <span className="text-[11px] text-fg-muted tabular-nums">{g.items.length}</span>
          </div>
          <ul className="space-y-1" role="listbox" aria-label={dayHeading(g.key)}>
            {g.items.map((item) => (
              <SubmittedRow
                key={item.project.id}
                item={item}
                active={item.project.id === selectedId}
                onSelect={() => onSelect(item.project.id)}
              />
            ))}
          </ul>
        </section>
      ))}
      {matching > items.length && (
        <p className="px-1 text-[12px] text-fg-muted">Showing the latest {items.length} of {matching}. Search or narrow the range to find older ones.</p>
      )}
    </div>
  );
}

function SubmittedRow({ item, active, onSelect }: { item: SubmittedItem; active: boolean; onSelect: () => void }) {
  const p = item.project;
  const budget = shortBudget(p);
  const sign = p.bid_currency_sign || "$";
  return (
    <li
      data-submitted-id={p.id}
      role="option"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "relative cursor-default rounded-md border px-3.5 py-2.5 transition-colors",
        active ? "border-accent/35 bg-accent/[0.07]" : "border-transparent hover:border-border hover:bg-surface",
      )}
    >
      {active && <span aria-hidden className="absolute top-2.5 bottom-2.5 left-0 w-[2px] rounded-full bg-accent" />}
      <div className="flex items-baseline gap-3">
        <p className={cn("flex-1 truncate text-[13.5px]", active ? "font-medium text-fg" : "text-fg/90")}>{p.title}</p>
        <span className="shrink-0 text-[12px] text-fg-muted tabular-nums">{fmt(submittedAt(item), { hour: "numeric", minute: "2-digit" })}</span>
      </div>
      <div className="mt-1 flex items-center gap-x-3 text-[12px] text-fg-muted">
        {budget && <span className="tabular-nums text-fg/75">{budget}</span>}
        {p.client_country && (
          <span className="flex min-w-0 items-center gap-1.5">
            <Flag code={p.client_country_flag} />
            <span className="truncate">{p.client_country}</span>
          </span>
        )}
        <span className="ml-auto shrink-0">
          {item.bid ? (
            <span className="inline-flex items-center gap-1 rounded-[5px] bg-active/10 px-1.5 py-px text-[11px] font-medium text-active tabular-nums">
              <FileText className="size-3" />
              {item.bid.bid_amount != null ? `${sign}${item.bid.bid_amount.toLocaleString("en-US")}` : "Proposal"}
              {item.bid.delivery_days != null && ` · ${item.bid.delivery_days}d`}
            </span>
          ) : (
            <span className="text-[11px] text-fg-muted/60">No proposal saved</span>
          )}
        </span>
      </div>
    </li>
  );
}

// ---- Detail --------------------------------------------------------------------

/** "4m", "1h 12m", "2d 3h" between two timestamps. */
function gap(fromIso: string, toIso: string): string | null {
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const m = Math.round(ms / 60000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function SubmissionDetail({ item, onUnsubmit }: { item: SubmittedItem; onUnsubmit: (id: string) => void }) {
  const p = item.project;
  const bid = item.bid;
  const navigate = useNavigate();
  const format = useQuestionFormat((s) => s.format);
  const [copied, setCopied] = useState<"proposal" | "questions" | number | null>(null);
  const [showDescription, setShowDescription] = useState(false);
  const now = Date.now();
  const sign = p.bid_currency_sign || "$";
  const posted = postedAt(p);
  const sent = submittedAt(item);
  const speed = p.submitted_at ? gap(posted, p.submitted_at) : null;
  const questions = bid?.questions ?? [];

  const copy = useCallback(async (what: "proposal" | "questions" | number) => {
    if (!bid) return;
    const text =
      what === "proposal" ? bid.proposal_text : what === "questions" ? formatQuestions(questions, format) : (questions[what] ?? "");
    if (!text) return;
    await writeText(text);
    setCopied(what);
    window.setTimeout(() => setCopied((c) => (c === what ? null : c)), 1400);
  }, [bid, questions, format]);

  // B (or P) copies the proposal, Q the questions — same keys as on a project tab.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable], [aria-haspopup]")) return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === "b" || key === "p") void copy("proposal");
      else if (key === "q") void copy("questions");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copy]);

  const openTab = () => {
    useTabs.getState().open({ id: p.id, title: p.title, url: p.url, status: p.status });
    navigate("/");
  };

  return (
    <article className="max-h-[calc(100vh-140px)] overflow-y-auto rounded-md border border-border bg-surface animate-[submitted-in_160ms_ease-out]">
      <style>{"@keyframes submitted-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}"}</style>

      {/* Header */}
      <header className="border-b border-border px-6 pt-5 pb-4">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-[16px] leading-snug font-semibold tracking-tight select-text">{p.title}</h2>
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="ghost" onClick={openTab} title="Open the full project in a Find tab">
              <PanelTop />
              Open
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void openExternal(p.url)} title="Open on Freelancer.com">
              <ArrowUpRight />
              Freelancer
            </Button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-fg-muted">
          {shortBudget(p) && <span className="font-medium text-fg/85 tabular-nums">{shortBudget(p)}</span>}
          {p.client_country && (
            <span className="flex items-center gap-1.5">
              <Flag code={p.client_country_flag} />
              {p.client_country}
            </span>
          )}
          {p.bid_count != null && <span className="tabular-nums">{p.bid_count} {p.bid_count === 1 ? "bid" : "bids"}</span>}
        </div>

        {/* Timeline */}
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Fact label={`Posted · ${shortDay(posted)}`} value={`${clock(posted)} ${TZ_LABEL}`} />
          <Fact label={`You submitted · ${shortDay(sent)}`} value={`${clock(sent)} ${TZ_LABEL}`} />
          <Fact
            label="Response time"
            value={speed ?? "—"}
            icon={<Clock className="size-3" />}
            tone={speed && Date.parse(sent) - Date.parse(posted) <= 30 * 60000 ? "good" : undefined}
          />
        </div>
      </header>

      {/* Proposal */}
      <section className="px-6 py-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold">
            <Sparkles className="size-3.5 text-accent" />
            Your proposal
          </h3>
          {bid && (
            <Button size="sm" onClick={() => void copy("proposal")}>
              {copied === "proposal" ? <Check className="text-active" /> : <Copy />}
              {copied === "proposal" ? "Copied" : "Copy"}
              <Kbd>B</Kbd>
            </Button>
          )}
        </div>

        {bid ? (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              {bid.bid_amount != null && <Chip label="Bid" value={`${sign}${bid.bid_amount.toLocaleString("en-US")}${p.budget_type === "hourly" ? "/h" : ""}`} />}
              {bid.delivery_days != null && <Chip label="Delivery" value={`${bid.delivery_days} ${bid.delivery_days === 1 ? "day" : "days"}`} />}
              <Chip label="Words" value={String(bid.proposal_text.trim().split(/\s+/).filter(Boolean).length)} />
            </div>
            <div className="rounded-md border border-border bg-canvas px-4 py-3.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-fg/90 select-text">
              {bid.proposal_text || <span className="text-fg-muted">Empty proposal.</span>}
            </div>

            {questions.length > 0 && (
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold">Strategic questions</h3>
                  <Button size="sm" variant="ghost" onClick={() => void copy("questions")}>
                    {copied === "questions" ? <Check className="text-active" /> : <Copy />}
                    {copied === "questions" ? "Copied" : "Copy questions"}
                    <Kbd>Q</Kbd>
                  </Button>
                </div>
                <ol className="space-y-1.5">
                  {questions.map((question, i) => (
                    <li key={i} className="group flex items-start gap-3 rounded-md border border-border bg-canvas px-3.5 py-2.5">
                      <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-accent/12 text-[11px] font-semibold text-accent tabular-nums">
                        {i + 1}
                      </span>
                      <p className="flex-1 text-[13px] leading-relaxed text-fg/90 select-text">{question}</p>
                      <button
                        type="button"
                        onClick={() => void copy(i)}
                        className="shrink-0 rounded p-1 text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-fg"
                        title="Copy this question"
                        aria-label="Copy this question"
                      >
                        {copied === i ? <Check className="size-3.5 text-active" /> : <Copy className="size-3.5" />}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {bid.created_at && (
              <p className="mt-3 text-[11.5px] text-fg-muted">
                Written {exactTime(bid.created_at, now)}
                {bid.model_used && ` by ${modelName(bid.model_used)}`}
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center rounded-md border border-dashed border-border px-6 py-8 text-center">
            <FileText className="size-5 text-fg-muted" />
            <p className="mt-2 text-[13px] font-medium">No proposal saved in Helm</p>
            <p className="mt-1 max-w-sm text-[12.5px] text-fg-muted">
              This bid was sent without a proposal written in Helm. Proposals you write here (Ctrl+click a project) are kept with the bid.
            </p>
          </div>
        )}
      </section>

      {/* Description */}
      {p.description && (
        <section className="border-t border-border px-6 py-5">
          <h3 className="mb-2 text-[13px] font-semibold">Project description</h3>
          <p
            className={cn(
              "text-[13px] leading-relaxed whitespace-pre-wrap text-fg-muted select-text",
              !showDescription && "line-clamp-5",
            )}
          >
            {p.description}
          </p>
          {p.description.length > 400 && (
            <button type="button" onClick={() => setShowDescription((v) => !v)} className="mt-1.5 text-[12px] text-accent hover:underline">
              {showDescription ? "Show less" : "Show full description"}
            </button>
          )}
        </section>
      )}

      <footer className="flex items-center justify-between border-t border-border px-6 py-3">
        <span className="text-[11.5px] text-fg-muted">Times in {TZ_LABEL} · ↑/↓ to move</span>
        <Button size="sm" variant="ghost" onClick={() => onUnsubmit(p.id)} title="Take the submitted mark off this project">
          <Undo2 />
          Not submitted
        </Button>
      </footer>
    </article>
  );
}

function shortDay(iso: string): string {
  const key = dayKey(iso);
  const diff = daysBetween(key, dayKey(Date.now()));
  return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : dayLabel(key, { month: "short", day: "numeric" });
}

function clock(iso: string): string {
  return fmt(iso, { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

function modelName(id: string): string {
  const m = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
  if (!m) return id;
  const [, family = "", major = "", minor] = m;
  return `Claude ${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ""}`;
}

function Fact({ label, value, icon, tone }: { label: string; value: string; icon?: ReactNode; tone?: "good" }) {
  return (
    <div className="rounded-md border border-border bg-canvas px-3 py-2">
      <div className="flex items-center gap-1 text-[11px] text-fg-muted">
        {icon}
        {label}
      </div>
      <div className={cn("mt-0.5 truncate text-[12.5px] font-medium tabular-nums", tone === "good" ? "text-active" : "text-fg/90")} title={value}>
        {value}
      </div>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1 text-[12px]">
      <span className="text-fg-muted">{label}</span>
      <span className="font-semibold text-fg tabular-nums">{value}</span>
    </span>
  );
}

function LoadingSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="mb-5 h-[74px] rounded-md bg-surface" />
      <div className="flex gap-5">
        <div className="w-[44%] space-y-2">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="h-[58px] rounded-md bg-surface" />
          ))}
        </div>
        <div className="h-[480px] flex-1 rounded-md bg-surface" />
      </div>
    </div>
  );
}
