import { CheckCircle2, Inbox, Loader2, Star } from "lucide-react";
import { FitBadge } from "@/components/shared/FitBadge";
import { useEffect, useRef } from "react";
import { Flag } from "@/components/shared/Flag";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/hooks/useNow";
import { exactTime, postedAt, shortAge, shortBudget } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFind } from "@/stores/find";
import { useTabs } from "@/stores/tabs";
import type { Project } from "@/types/project";
import { fullStamp } from "@/lib/time";
import { ScrollDock } from "./ScrollDock";

const MAX_TAGS = 6;

/** Full-width project list. Click opens a tab; Ctrl+click or middle-click opens it in the background. */
export function ProjectList() {
  const { projects, loading, loadingMore, page, totalPages, selectedId, fresh, pipeline, open, loadMore } = useFind();
  const openTabs = useTabs((s) => s.tabs);
  const now = useNow(5_000);
  const listRef = useRef<HTMLUListElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the keyboard cursor visible.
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
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
      <ScrollDock container={scrollRef} />
      <ul ref={listRef} role="listbox" aria-label="Projects" className="mx-auto flex max-w-[1100px] flex-col gap-1 px-6 pb-6">
        {projects.map((p) => (
          <ProjectRow
            key={p.id}
            project={p}
            now={now}
            cursor={p.id === selectedId}
            fresh={fresh.has(p.id)}
            inTab={openTabs.some((t) => t.id === p.id)}
            onOpen={(background) => open(p.id, background)}
          />
        ))}
      </ul>
      {page < totalPages && (
        <div className="flex justify-center pb-6">
          <Button size="sm" variant="ghost" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore && <Loader2 className="animate-spin" />}
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}

function ProjectRow({ project: p, now, cursor, fresh, inTab, onOpen }: {
  project: Project;
  now: number;
  cursor: boolean;
  fresh: boolean;
  inTab: boolean;
  onOpen: (background: boolean) => void;
}) {
  const unread = p.status === "new";
  const submitted = p.status === "submitted" || p.status === "won" || p.status === "lost";
  // Three looks: new = bright with a dot, seen = faded, submitted = green tint.
  // Only hover brings a faded row back to full strength; clicking doesn't highlight it.
  const dim = !unread;
  const budget = shortBudget(p);
  const age = shortAge(postedAt(p), now);
  const recent = age === "now" || age.endsWith("s");
  const snippet = p.description.replace(/\s+/g, " ").trim();
  const extraTags = p.skills.length - MAX_TAGS;

  return (
    <li
      data-id={p.id}
      role="option"
      aria-selected={cursor}
      title="Click to open · Ctrl+click to open in the background and write the proposal"
      onClick={(e) => onOpen(e.ctrlKey || e.metaKey)}
      onAuxClick={(e) => e.button === 1 && onOpen(true)}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()} // no autoscroll on middle-click
      className={cn(
        "group relative cursor-default rounded-md border px-4 py-3 transition-colors duration-(--duration-fast)",
        submitted
            ? "border-active/20 bg-active/[0.06] hover:border-active/35 hover:bg-active/10"
            : fresh
              ? "border-accent/25 bg-accent/6 hover:bg-accent/10"
              : "border-transparent hover:border-border hover:bg-surface",
      )}
    >
      <div
        className={cn(
          "flex items-start gap-3 transition-opacity duration-(--duration-fast)",
          dim &&
            (p.status === "ignored"
              ? "opacity-40 group-hover:opacity-90"
              : submitted
                ? "opacity-80 group-hover:opacity-100"
                : "opacity-55 group-hover:opacity-100"),
        )}
      >
        <span
          aria-label={unread ? "Not opened yet" : undefined}
          className={cn("mt-[6px] size-2 shrink-0 rounded-full", unread ? "bg-accent" : "bg-transparent")}
        />
        <div className="min-w-0 flex-1">
          {/* Title and age */}
          <div className="flex items-baseline gap-4">
            <p className={cn("flex-1 truncate text-[14px]", unread ? "font-semibold text-fg" : "font-normal text-fg/80")}>
              {p.title}
            </p>
            {inTab && <span className="shrink-0 text-[11px] text-accent">Open in tab</span>}
            {p.fit_score != null && <FitBadge score={p.fit_score} title={p.fit_summary ?? undefined} />}
            {p.status === "ignored" && <span className="shrink-0 text-[11px] text-fg-muted">Ignored</span>}
            <SubmitToggle id={p.id} status={p.status} visible={false} />
            <span
              className="shrink-0 text-[12px] whitespace-nowrap text-fg-muted tabular-nums"
              title={p.freelancer_posted_at ? "Posted on Freelancer" : "First seen by Helm (Freelancer gave no post time)"}
            >
              {exactTime(postedAt(p), now)}
            </span>
            <span
              className={cn("w-9 shrink-0 text-right text-[12px] tabular-nums", recent ? "font-medium text-active" : "text-fg-muted")}
              title={fullStamp(postedAt(p))}
            >
              {age}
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
          </div>

          {/* Description */}
          {snippet && <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-fg-muted">{snippet}</p>}

          {/* Skill tags */}
          {p.skills.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {p.skills.slice(0, MAX_TAGS).map((s) => (
                <span key={s} className="rounded-[5px] bg-elevated px-1.5 py-px text-[11px] text-fg-muted">
                  {s}
                </span>
              ))}
              {extraTags > 0 && <span className="px-1 py-px text-[11px] text-fg-muted/70">+{extraTags}</span>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Submitted toggle on each row (S does the same). Not submitted: a "Mark submitted" button that shows
 * on hover. Submitted: a green "Submitted" badge; clicking it again takes the mark off.
 */
function SubmitToggle({ id, status, visible }: { id: string; status: string; visible: boolean }) {
  const setStatus = useFind((s) => s.setStatus);
  const submitted = status === "submitted" || status === "won" || status === "lost";
  const label = status === "won" ? "Won" : status === "lost" ? "Lost" : "Submitted";
  return (
    <button
      type="button"
      title={submitted ? "Click to remove the Submitted mark (S)" : "Mark submitted (S)"}
      onClick={(e) => {
        e.stopPropagation();
        void setStatus(id, submitted ? "viewed" : "submitted").catch(() => undefined);
      }}
      onAuxClick={(e) => e.stopPropagation()}
      className={cn(
        "flex shrink-0 items-center gap-1 self-center rounded-sm border px-2 py-0.5 text-[11px] font-medium",
        "transition-[opacity,color,border-color,background-color] duration-(--duration-fast)",
        submitted
          ? "border-active/30 bg-active/15 text-active hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
          : cn(
              "border-border bg-elevated text-fg-muted hover:border-active/40 hover:text-active",
              visible ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
            ),
      )}
    >
      <CheckCircle2 className="size-3" />
      {submitted ? label : "Mark submitted"}
    </button>
  );
}

export function ClientRating({ rating, reviews }: { rating?: number | null; reviews?: number | null }) {
  if (!rating || rating <= 0) return <span className="text-fg-muted/70">New client</span>;
  return (
    <span className="flex items-center gap-1 tabular-nums" title={reviews ? `${reviews} reviews` : undefined}>
      <Star className="size-3 fill-warning text-warning" />
      <span className="text-fg/85">{rating.toFixed(1)}</span>
      {reviews ? <span>({reviews})</span> : null}
    </span>
  );
}
