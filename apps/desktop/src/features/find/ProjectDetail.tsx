import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Ban, Check, ExternalLink, Link2, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Flag } from "@/components/shared/Flag";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/hooks/useNow";
import { longAge, postedAt } from "@/lib/format";
import { errorMessage } from "@/services/api";
import { getProject, getProjectLive } from "@/services/projects";
import { openExternal } from "@/services/windows";
import { useFind } from "@/stores/find";
import { useTabs } from "@/stores/tabs";
import type { Bid, Project, ProjectDetails } from "@/types/project";
import { Facts } from "./Facts";
import { ProposalPanel } from "./ProposalPanel";

/** One project's tab: facts, description and proposal. Loads as soon as the tab opens. */
export function ProjectDetail({ projectId }: { projectId: string }) {
  const listed = useFind((s) => s.projects.find((p) => p.id === projectId));
  const tabStatus = useTabs((s) => s.tabs.find((t) => t.id === projectId)?.status);
  const [data, setData] = useState<{ project: Project; bids: Bid[] } | null>(null);
  const [fresh, setFresh] = useState<{ details: ProjectDetails | null; bids?: Pick<Project, "bid_count" | "bid_avg">; error?: string; loading: boolean }>({
    details: null,
    loading: true,
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // Loading it also marks a new project as seen on the server.
    getProject(projectId)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(errorMessage(e)));
    // Current bids, client ratings and upgrades straight from Freelancer.
    getProjectLive(projectId)
      .then((r) => {
        if (!live) return;
        setFresh({
          details: r.details,
          bids: { bid_count: r.project.bid_count, bid_avg: r.project.bid_avg },
          error: r.details_error,
          loading: false,
        });
      })
      .catch((e) => live && setFresh({ details: null, error: errorMessage(e), loading: false }));
    return () => {
      live = false;
    };
  }, [projectId]);

  // Show what the list already knows straight away; the full record fills in.
  const base = data?.project ?? listed;
  const project = base ? { ...base, ...fresh.bids, status: tabStatus ?? listed?.status ?? base.status } : undefined;
  if (!project) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-fg-muted">
        {error ?? <Loader2 className="size-4 animate-spin" />}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[860px] px-8 pt-6 pb-16">
      <Header project={project} />
      {error && <p className="mt-4 text-[12px] text-danger select-text">{error}</p>}

      <Facts project={project} details={fresh.details} loading={fresh.loading} error={fresh.error} />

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

  return (
    <header>
      <h1 className="text-xl leading-snug font-semibold tracking-tight select-text">{p.title}</h1>
      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fg-muted tabular-nums">
        <Flag code={p.client_country_flag} />
        {[p.client_country, `posted ${longAge(postedAt(p), now)}`].filter(Boolean).join(" · ")}
      </p>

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
