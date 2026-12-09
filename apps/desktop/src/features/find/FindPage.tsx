import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { CheckCheck, CheckCircle2, Zap, List, Loader2, MessagesSquare, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { projectDetailsText } from "@/lib/copy-details";
import { cn } from "@/lib/utils";
import { markAllSeen } from "@/services/projects";
import { getWriter } from "@/services/writer";
import { openExternal } from "@/services/windows";
import { bucketOf, useFind } from "@/stores/find";
import { useProposals } from "@/stores/proposals";
import { useAutoWrite } from "@/stores/autoWrite";
import { useTabs } from "@/stores/tabs";
import type { Pipeline, SortOrder } from "@/types/project";
import { activeFilterCount, FilterPanel } from "./FilterPanel";
import { LiveIndicator } from "./LiveIndicator";
import { COPY_EVENT, ProjectDetail } from "./ProjectDetail";
import { PROPOSAL_COPY_EVENT } from "./ProposalPanel";
import { ProjectList } from "./ProjectList";
import { type DockSection, ScrollDock } from "./ScrollDock";

const PIPELINES: { value: Pipeline; label: string }[] = [
  { value: "new", label: "New" },
  { value: "seen", label: "Seen" },
  { value: "submitted", label: "Submitted" },
  { value: "all", label: "All" },
];

export function FindPage() {
  const init = useFind((s) => s.init);
  const { tabs, active } = useTabs();

  useEffect(() => init(), [init]);
  useKeyboard();

  return (
    <div className="flex h-full flex-col">
      <TabStrip />
      <div className="relative min-h-0 flex-1">
        <div className={cn("h-full", active !== null && "hidden")}>
          <ListView />
        </div>
        {/* Project tabs stay mounted, so background tabs load while you keep browsing. */}
        {tabs.map((t) => (
          <DetailPane key={t.id} id={t.id} hidden={active !== t.id} />
        ))}
      </div>
    </div>
  );
}

const DETAIL_SECTIONS: DockSection[] = [
  { key: "proposal", label: "Proposal & questions", icon: Sparkles },
  { key: "board", label: "Clarification board", icon: MessagesSquare },
];

/** One project tab's scrolling page, with the floating jump buttons. */
function DetailPane({ id, hidden }: { id: string; hidden: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className={cn("h-full overflow-y-auto", hidden && "hidden")}>
      <ProjectDetail projectId={id} />
      {!hidden && <ScrollDock container={ref} sections={DETAIL_SECTIONS} />}
    </div>
  );
}

/** Browser-style tabs: the project list first, then one tab per opened project. */
function TabStrip() {
  const { tabs, active, activate, close } = useTabs();
  const newCount = useFind((s) => s.counts.new);
  const jobs = useProposals((s) => s.jobs);

  return (
    <div role="tablist" aria-label="Open projects" className="flex h-10 shrink-0 items-end gap-1 overflow-x-auto border-b border-border px-4">
      <button
        type="button"
        role="tab"
        aria-selected={active === null}
        onClick={() => activate(null)}
        className={tabClass(active === null)}
      >
        <List className="size-3.5 shrink-0" />
        Projects
        {newCount > 0 && (
          <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 font-medium text-canvas tabular-nums">
            {newCount > 999 ? "999+" : newCount}
          </span>
        )}
      </button>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          title={t.title}
          onClick={() => activate(t.id)}
          onAuxClick={(e) => e.button === 1 && close(t.id)}
          onMouseDown={(e) => e.button === 1 && e.preventDefault()}
          className={cn(tabClass(active === t.id), "group max-w-[220px] pr-1.5")}
        >
          {jobs[t.id]?.status === "writing" ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" aria-label="Writing proposal" />
          ) : bucketOf(t.status) === "submitted" ? (
            <CheckCircle2 className="size-3.5 shrink-0 text-active" aria-label="Submitted" />
          ) : jobs[t.id]?.status === "done" ? (
            <Sparkles className="size-3.5 shrink-0 text-accent" aria-label="Proposal ready" />
          ) : (
            <span className="size-1.5 shrink-0" />
          )}
          <span className="truncate">{t.title}</span>
          <button
            type="button"
            aria-label={`Close ${t.title}`}
            title="Close (Ctrl+W)"
            onClick={(e) => {
              e.stopPropagation();
              close(t.id);
            }}
            className={cn(
              "ml-auto flex size-5 shrink-0 items-center justify-center rounded-[4px] text-fg-muted hover:bg-border hover:text-fg",
              active === t.id ? "opacity-100" : "opacity-0 group-hover:opacity-100",
            )}
          >
            <X className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

function tabClass(selected: boolean) {
  return cn(
    "-mb-px flex h-8 shrink-0 cursor-default items-center gap-2 rounded-t-sm border px-3 text-[12px] whitespace-nowrap transition-colors duration-(--duration-fast)",
    selected
      ? "border-border border-b-canvas bg-canvas text-fg"
      : "border-transparent text-fg-muted hover:bg-elevated/60 hover:text-fg",
  );
}

function ListView() {
  const { filters, filtersOn, setFiltersOn, pipeline, counts, setPipeline, applyFilters } = useFind();
  const [showFilters, setShowFilters] = useState(false);
  const [q, setQ] = useState(filters.q);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => setQ(filters.q), [filters.q]);

  // Search as you type, after a short pause.
  useEffect(() => {
    if (q === filters.q) return;
    const t = setTimeout(() => void applyFilters({ ...filters, q }), 300);
    return () => clearTimeout(t);
  }, [q, filters, applyFilters]);

  // "/" focuses search (from the keyboard handler).
  useEffect(() => {
    const focus = () => search.current?.focus();
    window.addEventListener("helm:focus-search", focus);
    return () => window.removeEventListener("helm:focus-search", focus);
  }, []);

  const filterCount = activeFilterCount(filters);

  return (
    <div className="relative flex h-full flex-col">
      <div className="mx-auto w-full max-w-[1100px] px-6 pt-5">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-semibold tracking-tight whitespace-nowrap">Find projects</h1>
          <LiveIndicator />
          <AutoWriteBadge />
        </div>

        <div className="mt-4 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-muted" />
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
              placeholder="Search projects  /"
              aria-label="Search projects"
              className="h-8 w-full rounded-sm border border-border bg-canvas pr-7 pl-8 text-[13px] select-text placeholder:text-fg-muted/60 focus:border-accent focus:outline-none"
            />
            {q && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQ("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-fg-muted hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <Select<SortOrder>
            aria-label="Sort"
            value={filters.sort}
            onValueChange={(sort) => void applyFilters({ ...filters, q, sort })}
            options={[
              { value: "newest", label: "Newest" },
              { value: "price_desc", label: "Budget ↓" },
              { value: "price_asc", label: "Budget ↑" },
              { value: "fit_desc", label: "Best fit" },
            ]}
            className="w-[110px]"
          />
          <label
            className="flex h-8 cursor-pointer items-center gap-2 rounded-sm px-2 text-[12px] whitespace-nowrap text-fg-muted select-none hover:text-fg"
            title={filtersOn ? "Showing only projects that match your filters" : "Showing all projects"}
          >
            <Switch aria-label="Use filters" checked={filtersOn} onCheckedChange={setFiltersOn} />
            {filtersOn ? "Filtered" : "All"}
          </label>
          <Button
            variant={showFilters || (filtersOn && filterCount) ? "secondary" : "ghost"}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={cn(!filtersOn && "opacity-60")}
            title={filtersOn ? undefined : "Filter is switched off; edits apply when you switch it back on"}
          >
            <SlidersHorizontal />
            Filters
            {filtersOn && filterCount > 0 && <span className="text-[11px] text-accent tabular-nums">{filterCount}</span>}
          </Button>
        </div>

        <div role="tablist" aria-label="Project status" className="mt-4 mb-3 flex gap-1">
          {PIPELINES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={pipeline === t.value}
              onClick={() => setPipeline(t.value)}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-sm px-3 text-[12px] transition-colors duration-(--duration-fast)",
                pipeline === t.value ? "bg-elevated text-fg" : "text-fg-muted hover:bg-elevated/50 hover:text-fg",
              )}
            >
              {t.label}
              <span className={cn("text-[11px] tabular-nums", t.value === "new" && counts.new > 0 ? "text-accent" : "text-fg-muted/70")}>
                {counts[t.value]}
              </span>
            </button>
          ))}
          {pipeline === "new" && <MarkAllSeen count={counts.new} />}
        </div>
      </div>

      <ProjectList />

      {showFilters && (
        <aside className="absolute inset-y-0 right-0 z-10 flex w-[380px] flex-col border-l border-border bg-surface shadow-2xl shadow-black/40">
          <div className="flex h-12 shrink-0 items-center justify-between px-4">
            <h2 className="text-[13px] font-semibold">Filters</h2>
            <Button variant="ghost" size="icon" aria-label="Close filters" onClick={() => setShowFilters(false)}>
              <X />
            </Button>
          </div>
          <FilterPanel
            value={filters}
            onClose={() => setShowFilters(false)}
            onApply={(f) => {
              setShowFilters(false);
              void applyFilters({ ...f, q });
            }}
          />
        </aside>
      )}
    </div>
  );
}

/**
 * List: ↑/↓ or J/K move, Enter opens (Ctrl+Enter in the background).
 * Anywhere: O opens on Freelancer, C copies the details, D copies the link,
 * S marks submitted, X ignores, / searches.
 * Project tab: B (or P) copies the proposal, Q copies the strategic questions.
 * Ctrl+W closes the tab, Ctrl+Tab / Ctrl+Shift+Tab switch tabs, Esc returns to the list.
 */
function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tabs = useTabs.getState();
      const key = e.key.toLowerCase();

      if (e.ctrlKey && key === "tab") {
        tabs.cycle(e.shiftKey ? -1 : 1);
        e.preventDefault();
        return;
      }
      if (e.ctrlKey && key === "w") {
        if (tabs.active) tabs.close(tabs.active);
        e.preventDefault();
        return;
      }

      const t = e.target as HTMLElement;
      // Typing in a field, or using a dropdown, keeps its own keys.
      if (t.closest("input, textarea, [contenteditable], [aria-haspopup]")) return;
      if (e.altKey || e.metaKey || (e.ctrlKey && key !== "enter")) return;

      const find = useFind.getState();
      // The project the keys act on: the open tab, or the list cursor.
      const tab = tabs.tabs.find((x) => x.id === tabs.active);
      const i = find.projects.findIndex((p) => p.id === find.selectedId);
      const cursor = i >= 0 ? find.projects[i] : undefined;
      const target = tab ?? cursor;

      if (!tab && (key === "arrowdown" || key === "j")) {
        const next = find.projects[Math.min(find.projects.length - 1, i + 1)];
        if (next) find.select(next.id);
      } else if (!tab && (key === "arrowup" || key === "k")) {
        const prev = find.projects[Math.max(0, i - 1)];
        if (prev) find.select(prev.id);
      } else if (!tab && key === "enter" && cursor) {
        find.open(cursor.id, e.ctrlKey);
      } else if (tab && key === "escape") {
        tabs.activate(null);
      } else if (key === "o" && target) {
        void openExternal(target.url);
      } else if ((key === "c" || key === "d") && target) {
        const what = key === "c" ? "details" : "link";
        if (tab) window.dispatchEvent(new CustomEvent(COPY_EVENT, { detail: { id: tab.id, what } }));
        else if (cursor) void writeText(what === "link" ? cursor.url : projectDetailsText(cursor, null));
      } else if ((key === "b" || key === "p" || key === "q") && tab) {
        window.dispatchEvent(
          new CustomEvent(PROPOSAL_COPY_EVENT, { detail: { id: tab.id, what: key === "q" ? "questions" : "proposal" } }),
        );
      } else if (key === "s" && target) {
        // S toggles: marks submitted, or takes the mark off again.
        const on = bucketOf(target.status) === "submitted";
        void find.setStatus(target.id, on ? "viewed" : "submitted").catch(() => undefined);
      } else if (key === "x" && target && target.status !== "ignored") {
        void find.setStatus(target.id, "ignored").catch(() => undefined);
      } else if (key === "/" && !tab) {
        window.dispatchEvent(new Event("helm:focus-search"));
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** "Mark all as seen" on the New tab: first click asks, second click moves every New project to Seen. */
function MarkAllSeen({ count }: { count: number }) {
  const refresh = useFind((s) => s.refresh);
  const [step, setStep] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [moved, setMoved] = useState(0);

  useEffect(() => {
    if (step !== "confirm" && step !== "done") return;
    const t = window.setTimeout(() => setStep("idle"), step === "confirm" ? 4000 : 2500);
    return () => window.clearTimeout(t);
  }, [step]);

  const run = async () => {
    setStep("busy");
    try {
      const r = await markAllSeen();
      setMoved(r.moved);
      await refresh();
      setStep("done");
    } catch {
      setStep("idle");
    }
  };

  if (step === "done") {
    return (
      <span className="ml-auto flex h-7 items-center gap-1.5 px-2 text-[12px] text-active">
        <CheckCheck className="size-3.5" />
        {moved.toLocaleString("en-US")} moved to Seen
      </span>
    );
  }
  if (count === 0) return null;
  if (step === "confirm" || step === "busy") {
    return (
      <div className="ml-auto flex items-center gap-1.5">
        <span className="text-[12px] text-fg-muted">Move all {count.toLocaleString("en-US")} to Seen?</span>
        <Button size="sm" variant="accent" onClick={() => void run()} disabled={step === "busy"}>
          {step === "busy" ? <Loader2 className="animate-spin" /> : <CheckCheck />}
          Yes, mark seen
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setStep("idle")} disabled={step === "busy"}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setStep("confirm")} title="Move every New project to Seen">
      <CheckCheck />
      Mark all as seen
    </Button>
  );
}

/** Auto-write on/off right next to Live: new matching projects open in tabs with their proposal being written. */
function AutoWriteBadge() {
  const { enabled, setEnabled } = useAutoWrite();
  const [keySet, setKeySet] = useState<boolean | null>(null);

  useEffect(() => {
    getWriter()
      .then((w) => setKeySet(w.key_set))
      .catch(() => setKeySet(null));
  }, []);

  const noKey = keySet === false;
  const on = enabled && !noKey;
  return (
    <label
      title={
        noKey
          ? "Add your Claude API key in Settings to use auto-write"
          : on
            ? "Auto-write is on: new matching projects open in background tabs with their proposal being written"
            : "Turn on to open new matching projects in background tabs and write their proposals automatically"
      }
      className={cn(
        "flex cursor-pointer items-center gap-1.5 text-[12px] whitespace-nowrap select-none",
        noKey ? "cursor-not-allowed opacity-50" : on ? "text-fg/85" : "text-fg-muted hover:text-fg",
      )}
    >
      <Zap className={cn("size-3", on ? "fill-accent text-accent" : "text-fg-muted")} />
      Auto-write
      <Switch aria-label="Auto-write proposals" checked={on} disabled={noKey} onCheckedChange={setEnabled} />
    </label>
  );
}
