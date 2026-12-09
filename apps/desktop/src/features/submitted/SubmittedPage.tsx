import { AlertTriangle, ArrowLeft, ChevronRight, Clock, FileText, MessagesSquare, RotateCw, Search, Send, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { FitBadge } from "@/components/shared/FitBadge";
import { Flag } from "@/components/shared/Flag";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { Segmented } from "@/components/ui/Segmented";
import { ProjectDetail } from "@/features/find/ProjectDetail";
import { ClientRating } from "@/features/find/ProjectList";
import { PROPOSAL_COPY_EVENT } from "@/features/find/ProposalPanel";
import { type DockSection, ScrollDock } from "@/features/find/ScrollDock";
import { exactTime, postedAt, shortBudget } from "@/lib/format";
import { dayKey, dayLabel, daysBetween, fmt, TZ_LABEL } from "@/lib/time";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { listSubmitted, type SubmittedItem, type SubmittedList } from "@/services/submitted";

const RANGES = [
  { value: 1, label: "Today" },
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 0, label: "All" },
];
const RANGE_KEY = "helm.submitted.days";
const MAX_TAGS = 6;

const DETAIL_SECTIONS: DockSection[] = [
  { key: "proposal", label: "Proposal & questions", icon: Sparkles },
  { key: "board", label: "Clarification board", icon: MessagesSquare },
];

/** List of submitted projects; opening one shows the full project page with its proposal. */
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
  const [cursor, setCursor] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(query), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await listSubmitted(days || null, q));
      setError(null);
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
  const opened = items.find((x) => x.project.id === openId) ?? null;

  const open = (id: string) => {
    setCursor(id);
    setOpenId(id);
  };
  const back = useCallback(() => {
    setOpenId(null);
    void load(); // the submitted mark may have been taken off on the project page
  }, [load]);

  useKeys({ items, cursor, setCursor, openId, open, back });

  return (
    <div className="relative h-full">
      {/* List (kept mounted so its scroll position survives opening a project) */}
      <div ref={listRef} className={cn("h-full overflow-y-auto", openId && "hidden")}>
        <div className="mx-auto w-full max-w-[1100px] px-6 pt-5 pb-12">
          <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Submitted</h1>
              <p className="mt-1 text-[13px] text-fg-muted">Every project you bid on. Open one to see your proposal and questions.</p>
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
            <SubmittedGroups items={items} cursor={cursor} onOpen={open} matching={data?.matching ?? 0} />
          )}
        </div>
        {!openId && <ScrollDock container={listRef} />}
      </div>

      {/* Detail */}
      {openId && <DetailView key={openId} id={openId} item={opened} onBack={back} />}
    </div>
  );
}

// ---- Keyboard ------------------------------------------------------------------

function useKeys(s: {
  items: SubmittedItem[];
  cursor: string | null;
  setCursor: (id: string) => void;
  openId: string | null;
  open: (id: string) => void;
  back: () => void;
}) {
  const ref = useRef(s);
  ref.current = s;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable], [aria-haspopup]")) return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const { items, cursor, setCursor, openId, open, back } = ref.current;
      const key = e.key.toLowerCase();

      if (openId) {
        if (key === "escape" || key === "backspace") back();
        else if (key === "b" || key === "p" || key === "q")
          window.dispatchEvent(new CustomEvent(PROPOSAL_COPY_EVENT, { detail: { id: openId, what: key === "q" ? "questions" : "proposal" } }));
        else return;
        e.preventDefault();
        return;
      }

      const i = items.findIndex((x) => x.project.id === cursor);
      let next: SubmittedItem | undefined;
      if (key === "arrowdown" || key === "j") next = items[Math.min(items.length - 1, i + 1)];
      else if (key === "arrowup" || key === "k") next = items[Math.max(0, i - 1)];
      else if (key === "enter" && cursor) {
        e.preventDefault();
        open(cursor);
        return;
      } else return;
      e.preventDefault();
      if (next) {
        setCursor(next.project.id);
        document.querySelector(`[data-submitted-id="${next.project.id}"]`)?.scrollIntoView({ block: "nearest" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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
    <div className="mb-6 grid grid-cols-4 divide-x divide-border overflow-hidden rounded-md border border-border bg-surface">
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

/** "4m", "1h 12m", "2d 3h" from posting to submitting. */
function responseTime(item: SubmittedItem): { text: string; fast: boolean } | null {
  if (!item.project.submitted_at) return null;
  const ms = Date.parse(item.project.submitted_at) - Date.parse(postedAt(item.project));
  if (!Number.isFinite(ms) || ms < 0) return null;
  const m = Math.round(ms / 60000);
  const h = Math.floor(m / 60);
  const text = m < 1 ? "<1m" : m < 60 ? `${m}m` : h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
  return { text, fast: m <= 30 };
}

function SubmittedGroups({ items, cursor, onOpen, matching }: {
  items: SubmittedItem[];
  cursor: string | null;
  onOpen: (id: string) => void;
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
    <>
      {groups.map((g) => (
        <section key={g.key} className="mb-5">
          <div className="sticky top-0 z-10 -mx-1 mb-1 flex items-baseline gap-2 bg-canvas/95 px-1 py-2 backdrop-blur">
            <h2 className="text-[11px] font-medium tracking-[0.08em] text-fg-muted uppercase">{dayHeading(g.key)}</h2>
            <span className="text-[11px] text-fg-muted/70 tabular-nums">{g.items.length}</span>
          </div>
          <ul className="space-y-1" role="listbox" aria-label={dayHeading(g.key)}>
            {g.items.map((item) => (
              <SubmittedRow key={item.project.id} item={item} cursor={item.project.id === cursor} onOpen={() => onOpen(item.project.id)} />
            ))}
          </ul>
        </section>
      ))}
      {matching > items.length && (
        <p className="text-[12px] text-fg-muted">Showing the latest {items.length} of {matching}. Search or narrow the range to find older ones.</p>
      )}
    </>
  );
}

function SubmittedRow({ item, cursor, onOpen }: { item: SubmittedItem; cursor: boolean; onOpen: () => void }) {
  const p = item.project;
  const bid = item.bid;
  const budget = shortBudget(p);
  const sign = p.bid_currency_sign || "$";
  const snippet = p.description.replace(/\s+/g, " ").trim();
  const extraTags = p.skills.length - MAX_TAGS;
  const speed = responseTime(item);

  return (
    <li
      data-submitted-id={p.id}
      role="option"
      aria-selected={cursor}
      onClick={onOpen}
      title="Open to see the proposal and full project"
      className={cn(
        "group relative cursor-default rounded-md border px-4 py-3 transition-colors duration-(--duration-fast)",
        cursor ? "border-accent/35 bg-accent/[0.06]" : "border-transparent hover:border-border hover:bg-surface",
      )}
    >
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {/* Title and submitted time */}
          <div className="flex items-baseline gap-4">
            <p className="flex-1 truncate text-[14px] font-medium text-fg">{p.title}</p>
            {p.fit_score != null && <FitBadge score={p.fit_score} title={p.fit_summary ?? undefined} />}
            <span className="shrink-0 text-[12px] whitespace-nowrap text-fg-muted tabular-nums" title="When you submitted">
              Submitted {fmt(submittedAt(item), { hour: "numeric", minute: "2-digit", second: "2-digit" })} {TZ_LABEL}
            </span>
          </div>

          {/* Basic stats */}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-muted">
            {budget && <span className="font-medium text-fg/85 tabular-nums">{budget}</span>}
            {p.client_country && (
              <span className="flex items-center gap-1.5">
                <Flag code={p.client_country_flag} />
                {p.client_country}
              </span>
            )}
            <ClientRating rating={p.client_rating} reviews={p.client_review_count} />
            {p.bid_count != null && <span className="tabular-nums">{p.bid_count} {p.bid_count === 1 ? "bid" : "bids"}</span>}
            {speed && (
              <span className={cn("flex items-center gap-1 tabular-nums", speed.fast && "text-active")} title="Time from posting to your bid">
                <Clock className="size-3" />
                {speed.text}
              </span>
            )}
          </div>

          {/* Description */}
          {snippet && <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-fg-muted">{snippet}</p>}

          {/* Tags and your bid */}
          <div className="mt-2 flex items-start gap-3">
            <div className="flex flex-1 flex-wrap gap-1">
              {p.skills.slice(0, MAX_TAGS).map((s) => (
                <span key={s} className="rounded-[5px] bg-elevated px-1.5 py-px text-[11px] text-fg-muted">
                  {s}
                </span>
              ))}
              {extraTags > 0 && <span className="px-1 py-px text-[11px] text-fg-muted/70">+{extraTags}</span>}
            </div>
            {bid ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-active/25 bg-active/10 px-2 py-0.5 text-[11.5px] font-medium text-active tabular-nums">
                <FileText className="size-3" />
                {bid.bid_amount != null ? `Bid ${sign}${bid.bid_amount.toLocaleString("en-US")}${p.budget_type === "hourly" ? "/h" : ""}` : "Proposal"}
                {bid.delivery_days != null && <span className="text-active/75">· {bid.delivery_days}d</span>}
              </span>
            ) : (
              <span className="shrink-0 py-0.5 text-[11.5px] text-fg-muted/60">No proposal saved</span>
            )}
          </div>
        </div>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-fg-muted/40 transition-colors group-hover:text-fg-muted" />
      </div>
    </li>
  );
}

// ---- Detail --------------------------------------------------------------------

function DetailView({ id, item, onBack }: { id: string; item: SubmittedItem | null; onBack: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const speed = item ? responseTime(item) : null;
  const now = Date.now();

  return (
    <div ref={ref} className="h-full overflow-y-auto animate-[submitted-in_160ms_ease-out]">
      <style>{"@keyframes submitted-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}"}</style>

      {/* Back bar */}
      <div className="sticky top-0 z-20 border-b border-border bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1000px] items-center gap-4 px-8 py-2.5">
          <Button size="sm" variant="ghost" onClick={onBack} className="-ml-2.5">
            <ArrowLeft />
            Submitted
            <Kbd>Esc</Kbd>
          </Button>
          {item && (
            <div className="ml-auto flex items-center gap-4 text-[12px] text-fg-muted tabular-nums">
              <span className="flex items-center gap-1.5">
                <Send className="size-3 text-active" />
                Submitted {exactTime(submittedAt(item), now)}
              </span>
              {speed && (
                <span className={cn("flex items-center gap-1", speed.fast && "text-active")}>
                  <Clock className="size-3" />
                  {speed.text} after posting
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <ProjectDetail projectId={id} />
      <ScrollDock container={ref} sections={DETAIL_SECTIONS} />
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="animate-pulse space-y-2">
      <div className="mb-6 h-[74px] rounded-md bg-surface" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-[112px] rounded-md bg-surface" />
      ))}
    </div>
  );
}
