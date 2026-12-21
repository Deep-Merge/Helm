import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Ban, Check, ClipboardList, ExternalLink, Link2, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Flag } from "@/components/shared/Flag";
import { FIT_TONE, fitLevel } from "@/components/shared/FitBadge";
import { cn } from "@/lib/utils";
import { useProposals } from "@/stores/proposals";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { projectDetailsText } from "@/lib/copy-details";
import { useNow } from "@/hooks/useNow";
import { exactTime, longAge, postedAt } from "@/lib/format";
import { errorMessage } from "@/services/api";
import { getProject, getProjectLive } from "@/services/projects";
import { openExternal } from "@/services/windows";
import { useFind } from "@/stores/find";
import { useTabs } from "@/stores/tabs";
import type { Bid, Project, ProjectDetails } from "@/types/project";
import { ClarificationBoard } from "./ClarificationBoard";
import { Facts } from "./Facts";
import { ProposalPanel } from "./ProposalPanel";
import { fullStamp } from "@/lib/time";

/** One project's tab: facts and description, then proposal and questions, then the clarification board. */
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
    <div className="mx-auto w-full max-w-[1000px] px-8 pt-6 pb-16">
      <Header project={project} details={fresh.details} />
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

      <div className="mt-8 scroll-mt-5" data-section="proposal">
        {data ? (
          <ProposalPanel key={project.id} project={project} bids={data.bids} />
        ) : (
          <div className="flex h-24 items-center justify-center text-fg-muted">
            <Loader2 className="size-4 animate-spin" />
          </div>
        )}
      </div>

      <div data-section="board">
        <ClarificationBoard projectId={project.id} title={project.title} />
      </div>
    </div>
  );
}

type CopyWhat = "details" | "link";

/** Fired by the C / D shortcuts; the matching tab's header copies and shows "Copied". */
export const COPY_EVENT = "helm:copy";

/** Exact time Freelancer says the project was posted, e.g. "Today 11:40:15 PM". */
function PostedStamp({ p, now }: { p: Project; now: number }) {
  const exact = Boolean(p.freelancer_posted_at);
  const at = new Date(postedAt(p));
  const fresh = now - at.getTime() < 3_600_000;
  return (
    <span
      className={`mt-[3px] shrink-0 rounded-md border px-2 py-1 text-[12px] leading-none font-medium whitespace-nowrap tabular-nums select-text ${
        fresh ? "border-active/30 bg-active/10 text-active" : "border-border text-fg-muted"
      }`}
      title={exact ? `Posted on Freelancer: ${fullStamp(at)}` : `Freelancer gave no post time; first seen by Helm: ${fullStamp(at)}`}
    >
      {exactTime(postedAt(p), now)}
      {!exact && " (seen)"}
    </span>
  );
}

/** Fit score next to the title: the latest proposal's score, else the one saved on the project.
 *  Clicking it jumps to the fit card in the proposal section. */
function HeaderFit({ project }: { project: Project }) {
  const job = useProposals((s) => s.jobs[project.id]);
  const listedScore = useFind((s) => s.projects.find((x) => x.id === project.id)?.fit_score);
  const score = (job?.status === "done" ? job.result?.fit_score : null) ?? listedScore ?? project.fit_score ?? null;

  if (score == null) {
    const writing = job?.status === "writing";
    return (
      <span
        className="mt-[3px] inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[12px] leading-none whitespace-nowrap text-fg-muted"
        title="Claude scores the fit when it writes the proposal, or on its own with Fit score only (Settings → AI writer)"
      >
        {writing && <Loader2 className="size-3 animate-spin" />}
        {writing ? "Scoring fit…" : "Fit: not scored"}
      </span>
    );
  }

  const level = fitLevel(score);
  return (
    <button
      type="button"
      onClick={() => document.querySelector('[data-section="proposal"]')?.scrollIntoView({ behavior: "smooth", block: "start" })}
      className={cn(
        "mt-[3px] inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] leading-none font-semibold whitespace-nowrap tabular-nums transition-opacity hover:opacity-80",
        FIT_TONE[level.tone],
      )}
      title={`${level.label} (${score}/100) for a senior software engineer. Click for the details.`}
    >
      Fit {score}
      <span className="font-medium opacity-80">· {level.label}</span>
    </button>
  );
}

function Header({ project: p, details }: { project: Project; details: ProjectDetails | null }) {
  const now = useNow(5_000);
  const setStatus = useFind((s) => s.setStatus);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<CopyWhat | null>(null);

  const change = (status: "viewed" | "submitted" | "ignored") => {
    setError(null);
    setStatus(p.id, status).catch((e) => setError(errorMessage(e)));
  };

  const copy = (what: CopyWhat) => {
    const text = what === "link" ? p.url : projectDetailsText(p, details);
    writeText(text)
      .then(() => {
        setCopied(what);
        setTimeout(() => setCopied((c) => (c === what ? null : c)), 1600);
      })
      .catch((e) => setError(`Couldn't copy: ${errorMessage(e)}`));
  };

  // Keyboard shortcuts (C, D) reach the open tab through this event.
  const copyRef = useRef(copy);
  copyRef.current = copy;
  useEffect(() => {
    const onCopy = (e: Event) => {
      const { id, what } = (e as CustomEvent<{ id: string; what: CopyWhat }>).detail;
      if (id === p.id) copyRef.current(what);
    };
    window.addEventListener(COPY_EVENT, onCopy);
    return () => window.removeEventListener(COPY_EVENT, onCopy);
  }, [p.id]);

  return (
    <header>
      <div className="flex items-start gap-2">
        <h1 className="min-w-0 text-xl leading-snug font-semibold tracking-tight select-text">{p.title}</h1>
        <Button
          size="icon"
          className="mt-[-1px] shrink-0"
          onClick={() => copy("details")}
          title="Copy project details: title, budget, client, rating, dates, description (C)"
          aria-label="Copy project details"
        >
          {copied === "details" ? <Check className="text-active" /> : <ClipboardList />}
        </Button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <HeaderFit project={p} />
          <PostedStamp p={p} now={now} />
        </div>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fg-muted tabular-nums">
        <Flag code={p.client_country_flag} />
        {[p.client_country, `posted ${longAge(postedAt(p), now)}`].filter(Boolean).join(" · ")}
      </p>

      <div className="mt-3 flex items-center gap-2">
        {p.status === "submitted" ? (
          <Button size="sm" onClick={() => change("viewed")} title="Remove the Submitted mark (S)">
            <RotateCcw />
            Not submitted
            <Kbd>S</Kbd>
          </Button>
        ) : (
          <Button size="sm" onClick={() => change("submitted")} title="I placed a bid (S)">
            <Check />
            Mark submitted
            <Kbd>S</Kbd>
          </Button>
        )}
        {p.status === "ignored" ? (
          <Button size="sm" variant="ghost" onClick={() => change("viewed")}>
            <RotateCcw />
            Restore
          </Button>
        ) : (
          p.status !== "submitted" && (
            <Button size="sm" variant="ghost" onClick={() => change("ignored")} title="Not interested (X)">
              <Ban />
              Ignore
              <Kbd>X</Kbd>
            </Button>
          )
        )}
        {p.status === "submitted" && <span className="text-[12px] text-active">You bid on this project</span>}

        <div className="ml-auto flex items-center gap-2">
          <Button size="icon" onClick={() => copy("link")} title="Copy link (D)" aria-label="Copy link">
            {copied === "link" ? <Check className="text-active" /> : <Link2 />}
          </Button>
          <Button size="icon" variant="accent" onClick={() => void openExternal(p.url)} title="Open on Freelancer (O)" aria-label="Open on Freelancer">
            <ExternalLink />
          </Button>
        </div>
      </div>
      {error && <p className="mt-2 text-[12px] text-danger select-text">{error}</p>}
    </header>
  );
}
