import { Inbox, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/hooks/useNow";
import { postedAt, shortAge, shortBudget } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFind } from "@/stores/find";
import type { Project } from "@/types/project";

export function ProjectList() {
  const { projects, loading, loadingMore, page, totalPages, selectedId, fresh, pipeline, select, loadMore } = useFind();
  const now = useNow(5_000);
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the selected row visible when moving with the keyboard.
  useEffect(() => {
    if (!selectedId) return;
    listRef.current?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-fg-muted">
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <Inbox className="mb-3 size-5 text-fg-muted" strokeWidth={1.75} />
        <p className="text-[13px] font-medium">{pipeline === "new" ? "You're all caught up" : "Nothing here"}</p>
        <p className="mt-1 text-[12px] text-fg-muted">
          {pipeline === "new"
            ? "New projects that match your filters appear here within seconds of being posted."
            : "No projects match these filters."}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul ref={listRef} role="listbox" aria-label="Projects" className="flex flex-col px-2 pb-3">
        {projects.map((p) => (
          <ProjectRow
            key={p.id}
            project={p}
            now={now}
            selected={p.id === selectedId}
            fresh={fresh.has(p.id)}
            onSelect={() => select(p.id)}
          />
        ))}
      </ul>
      {page < totalPages && (
        <div className="flex justify-center pb-4">
          <Button size="sm" variant="ghost" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore && <Loader2 className="animate-spin" />}
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}

function ProjectRow({ project: p, now, selected, fresh, onSelect }: {
  project: Project;
  now: number;
  selected: boolean;
  fresh: boolean;
  onSelect: () => void;
}) {
  const unread = p.status === "new";
  const budget = shortBudget(p);
  const age = shortAge(postedAt(p), now);
  return (
    <li
      data-id={p.id}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cn(
        "group relative cursor-default rounded-sm px-3 py-2.5 transition-colors duration-(--duration-fast)",
        selected ? "bg-elevated" : fresh ? "bg-accent/8 hover:bg-accent/12" : "hover:bg-elevated/50",
      )}
    >
      {fresh && !selected && <span aria-hidden className="absolute top-2.5 bottom-2.5 left-0 w-0.5 rounded-full bg-accent" />}
      <div className="flex items-start gap-2">
        <span
          aria-label={unread ? "Not opened yet" : undefined}
          className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", unread ? "bg-accent" : "bg-transparent")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <p className={cn("line-clamp-2 flex-1 text-[13px] leading-snug", unread ? "font-medium text-fg" : "text-fg/85")}>
              {p.title}
            </p>
            <span
              className={cn(
                "shrink-0 text-[11px] tabular-nums",
                age === "now" || age.endsWith("s") ? "text-active" : "text-fg-muted",
              )}
              title={new Date(postedAt(p)).toLocaleString()}
            >
              {age}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[12px] text-fg-muted">
            {budget && <span className="text-fg/80 tabular-nums">{budget}</span>}
            {p.client_country && (
              <span className="truncate">
                {p.client_country}
              </span>
            )}
            {p.bid_count != null && <span className="ml-auto shrink-0 tabular-nums">{p.bid_count} bids</span>}
            {p.status === "submitted" && <span className="shrink-0 text-active">Submitted</span>}
            {p.status === "ignored" && <span className="shrink-0">Ignored</span>}
          </div>
        </div>
      </div>
    </li>
  );
}
