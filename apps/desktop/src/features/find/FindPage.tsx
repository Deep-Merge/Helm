import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { openExternal } from "@/services/windows";
import { useFind } from "@/stores/find";
import type { Pipeline, SortOrder } from "@/types/project";
import { activeFilterCount, FilterPanel } from "./FilterPanel";
import { LiveIndicator } from "./LiveIndicator";
import { ProjectDetail } from "./ProjectDetail";
import { ProjectList } from "./ProjectList";

const TABS: { value: Pipeline; label: string }[] = [
  { value: "new", label: "New" },
  { value: "seen", label: "Seen" },
  { value: "submitted", label: "Submitted" },
  { value: "all", label: "All" },
];

export function FindPage() {
  const { filters, pipeline, counts, setPipeline, applyFilters, init } = useFind();
  const [showFilters, setShowFilters] = useState(false);
  const [q, setQ] = useState(filters.q);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => init(), [init]);
  useEffect(() => setQ(filters.q), [filters.q]);
  useKeyboard(search);

  // Search as you type, after a short pause.
  useEffect(() => {
    if (q === filters.q) return;
    const t = setTimeout(() => void applyFilters({ ...filters, q }), 300);
    return () => clearTimeout(t);
  }, [q, filters, applyFilters]);

  const filterCount = activeFilterCount(filters);

  return (
    <div className="flex h-full">
      <section className="flex w-[400px] shrink-0 flex-col border-r border-border">
        <div className="flex items-center justify-between px-4 pb-3">
          <h1 className="text-xl font-semibold tracking-tight">Find projects</h1>
          <LiveIndicator />
        </div>

        <div className="flex items-center gap-2 px-4 pb-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-muted" />
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setQ(""), e.currentTarget.blur())}
              placeholder="Search projects"
              aria-label="Search projects (/)"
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
            ]}
            className="w-[100px]"
          />
          <Button
            variant={showFilters || filterCount ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label="Filters"
            title={filterCount ? `Filters (${filterCount} on)` : "Filters"}
            className="relative"
          >
            <SlidersHorizontal />
            {filterCount > 0 && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent" />}
          </Button>
        </div>

        {showFilters ? (
          <FilterPanel
            value={filters}
            onClose={() => setShowFilters(false)}
            onApply={(f) => {
              setShowFilters(false);
              void applyFilters({ ...f, q });
            }}
          />
        ) : (
          <>
            <div className="px-4 pb-2">
              <div role="tablist" aria-label="Project status" className="flex gap-0.5 rounded-sm border border-border bg-canvas p-0.5">
                {TABS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    aria-selected={pipeline === t.value}
                    onClick={() => setPipeline(t.value)}
                    className={cn(
                      "flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-[12px] whitespace-nowrap transition-colors duration-(--duration-fast)",
                      pipeline === t.value ? "bg-elevated text-fg" : "text-fg-muted hover:text-fg",
                    )}
                  >
                    {t.label}
                    {t.value === "new" && counts.new > 0 && (
                      <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 font-medium text-canvas tabular-nums">
                        {counts.new > 999 ? "999+" : counts.new}
                      </span>
                    )}
                    {t.value !== "new" && counts[t.value] > 0 && (
                      <span className="text-[11px] text-fg-muted/70 tabular-nums">{counts[t.value]}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <ProjectList />
          </>
        )}
      </section>

      <section className="min-w-0 flex-1 overflow-y-auto">
        <ProjectDetail />
      </section>
    </div>
  );
}

/** ↑/↓ or J/K move, O opens on Freelancer, S marks submitted, X ignores, / searches. */
function useKeyboard(search: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const t = e.target as HTMLElement;
      // Typing in a field, or using a dropdown, keeps its own keys.
      if (t.closest("input, textarea, [contenteditable], [aria-haspopup]")) return;
      const { projects, selectedId, select, setStatus } = useFind.getState();
      const i = projects.findIndex((p) => p.id === selectedId);
      const current = i >= 0 ? projects[i] : undefined;
      const key = e.key.toLowerCase();
      if (key === "arrowdown" || key === "j") {
        const next = projects[Math.min(projects.length - 1, i + 1)];
        if (next) select(next.id);
      } else if (key === "arrowup" || key === "k") {
        const prev = projects[Math.max(0, i - 1)];
        if (prev) select(prev.id);
      } else if (key === "o" && current) {
        void openExternal(current.url);
      } else if (key === "s" && current && current.status !== "submitted") {
        void setStatus(current.id, "submitted").catch(() => undefined);
      } else if (key === "x" && current && current.status !== "ignored") {
        void setStatus(current.id, "ignored").catch(() => undefined);
      } else if (key === "/") {
        search.current?.focus();
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [search]);
}
