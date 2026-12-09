import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Ban, Check, ExternalLink, Link2, Loader2, MousePointerClick, RotateCcw, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/hooks/useNow";
import { longAge, postedAt } from "@/lib/format";
import { errorMessage } from "@/services/api";
import { getProject } from "@/services/projects";
import { openExternal } from "@/services/windows";
import { useFind } from "@/stores/find";
import type { Bid, Project } from "@/types/project";
import { ProposalPanel } from "./ProposalPanel";

export function ProjectDetail() {
  const selectedId = useFind((s) => s.selectedId);
  const listed = useFind((s) => s.projects.find((p) => p.id === s.selectedId));
  const [data, setData] = useState<{ project: Project; bids: Bid[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!selectedId) return;
    let live = true;
    // Loading it also marks a new project as seen on the server.
    getProject(selectedId)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [selectedId]);

  if (!selectedId) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <MousePointerClick className="mb-3 size-5 text-fg-muted" strokeWidth={1.75} />
        <p className="text-[13px] font-medium">Select a project</p>
        <p className="mt-1 text-[12px] text-fg-muted">Use ↑ ↓ to move through the list, O to open it on Freelancer.</p>
      </div>
    );
  }

  // Show what the list already knows straight away; the full record fills in.
  const project = data?.project ? { ...data.project, status: listed?.status ?? data.project.status } : listed;
  if (!project) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-fg-muted">
        {error ?? <Loader2 className="size-4 animate-spin" />}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[860px] px-8 pt-2 pb-16">
      <Header project={project} />
      {error && <p className="mt-4 text-[12px] text-danger select-text">{error}</p>}

      {project.skills.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5">
          {project.skills.map((s) => (
            <span key={s} className="rounded-[5px] border border-border bg-elevated px-2 py-0.5 text-[12px] text-fg-muted">
              {s}
            </span>
          ))}
        </div>
      )}

      <div className="mt-6 text-[14px] leading-relaxed whitespace-pre-wrap text-fg/90 select-text">
        {project.description || <span className="text-fg-muted">No description.</span>}
      </div>

      <div className="mt-8">
        {data ? (
          <ProposalPanel key={project.id} project={project} bids={data.bids} />
        ) : (
          <div className="flex h-24 items-center justify-center text-fg-muted">
            <Loader2 className="size-4 animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}

function Header({ project: p }: { project: Project }) {
  const now = useNow(5_000);
  const setStatus = useFind((s) => s.setStatus);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const change = (status: "viewed" | "submitted" | "ignored") => {
    setError(null);
    setStatus(p.id, status).catch((e) => setError(errorMessage(e)));
  };

  const sign = p.bid_currency_sign || "$";
  const meta = [
    p.budget_text,
    `posted ${longAge(postedAt(p), now)}`,
    p.bid_count != null ? `${p.bid_count} bids${p.bid_avg ? ` · avg ${sign}${Math.round(p.bid_avg).toLocaleString("en-US")}` : ""}` : null,
  ].filter(Boolean);

  return (
    <header>
      <h1 className="text-xl leading-snug font-semibold tracking-tight select-text">{p.title}</h1>
      <p className="mt-1.5 text-[13px] text-fg-muted tabular-nums">{meta.join(" · ")}</p>
      {(p.client_country || p.client_rating != null) && (
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-muted">
          {p.client_country && (
            <span>
              {[p.client_location, p.client_country].filter(Boolean).join(", ")}
            </span>
          )}
          {p.client_rating != null && p.client_rating > 0 && (
            <span className="flex items-center gap-1">
              · <Star className="size-3 fill-warning text-warning" /> {p.client_rating.toFixed(1)}
              {p.client_review_count ? ` (${p.client_review_count} reviews)` : ""}
            </span>
          )}
          {!p.client_review_count && <span>· New client</span>}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => void openExternal(p.url)} title="Open on Freelancer (O)">
          <ExternalLink />
          Open on Freelancer
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy link"
          title={copied ? "Copied" : "Copy link"}
          onClick={() => {
            void writeText(p.url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check /> : <Link2 />}
        </Button>
        <div className="ml-auto flex gap-2">
          {p.status === "submitted" ? (
            <Button onClick={() => change("viewed")} title="Move back to Seen">
              <RotateCcw />
              Not submitted
            </Button>
          ) : (
            <Button onClick={() => change("submitted")} title="I placed a bid (S)">
              <Check />
              Mark submitted
            </Button>
          )}
          {p.status === "ignored" ? (
            <Button variant="ghost" onClick={() => change("viewed")}>
              <RotateCcw />
              Restore
            </Button>
          ) : (
            p.status !== "submitted" && (
              <Button variant="ghost" onClick={() => change("ignored")} title="Not interested (X)">
                <Ban />
                Ignore
              </Button>
            )
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-[12px] text-danger select-text">{error}</p>}
    </header>
  );
}
