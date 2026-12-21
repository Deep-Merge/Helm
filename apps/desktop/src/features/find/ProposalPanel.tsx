import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AlertTriangle, Check, Copy, Settings, Sparkles, Square } from "lucide-react";
import { FIT_TONE, fitLevel, FitRing } from "@/components/shared/FitBadge";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { Kbd } from "@/components/ui/Kbd";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { type GeneratedBid, updateBid } from "@/services/projects";
import { useProposals } from "@/stores/proposals";
import { formatQuestions, useQuestionFormat } from "@/stores/questionFormat";
import type { Bid, Project } from "@/types/project";

interface Draft {
  bidId: string;
  text: string;
  amount: string;
  days: string;
  questions: string[];
  model: string | null;
}

function fromBid(b: Bid): Draft {
  return {
    bidId: b.id,
    text: b.proposal_text,
    amount: b.bid_amount != null ? String(b.bid_amount) : "",
    days: b.delivery_days != null ? String(b.delivery_days) : "",
    questions: b.questions ?? [],
    model: b.model_used ?? null,
  };
}

function fromResult(r: GeneratedBid & { bid_id: string }): Draft {
  return {
    bidId: r.bid_id,
    text: r.proposal,
    amount: r.bid_amount != null ? String(r.bid_amount) : "",
    days: r.delivery_days != null ? String(r.delivery_days) : "",
    questions: r.questions ?? [],
    model: r.model_used ?? null,
  };
}

/** Fired by the B (or P) / Q shortcuts; the matching tab's panel copies its proposal or questions. */
export const PROPOSAL_COPY_EVENT = "helm:copy-proposal";

type CopyWhat = "proposal" | "questions";

/** "claude-opus-5-5" → "Opus 5.5". */
function modelLabel(id: string | null): string | null {
  const m = id?.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
  if (!m) return null;
  const [, family = "", major = "", minor] = m;
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ""}`;
}

/** The project's proposal and strategic questions: written by Claude, editable, saved as you go. */
export function ProposalPanel({ project, bids }: { project: Project; bids: Bid[] }) {
  const latest = bids.length ? bids.reduce((a, b) => (b.version > a.version ? b : a)) : null;
  const [draft, setDraft] = useState<Draft | null>(latest ? fromBid(latest) : null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const job = useProposals((s) => s.jobs[project.id]);
  const write = useProposals((s) => s.write);
  const stop = useProposals((s) => s.stop);
  const navigate = useNavigate();
  const busy = job?.status === "writing";
  const scoring = busy && !!job?.scoreOnly;
  const questionFormat = useQuestionFormat((s) => s.format);
  const [flash, setFlash] = useState<CopyWhat | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  // A proposal written just now carries its own assessment; otherwise the one saved on the project.
  const fit: Fit | null =
    job?.status === "done" && job.result?.fit_score != null
      ? { score: job.result.fit_score, summary: job.result.fit_summary ?? null, strengths: job.result.fit_strengths ?? [], risks: job.result.risk_notes ?? null }
      : project.fit_score != null
        ? { score: project.fit_score, summary: project.fit_summary ?? null, strengths: project.fit_strengths ?? [], risks: project.risk_notes ?? null }
        : null;

  // B / Q: copy what's in the panel now, including unsaved edits.
  useEffect(() => {
    const onCopy = (e: Event) => {
      const { id, what } = (e as CustomEvent<{ id: string; what: CopyWhat }>).detail;
      if (id !== project.id) return;
      const text = what === "proposal" ? draft?.text : draft && formatQuestions(draft.questions, questionFormat);
      if (!text) {
        setCopyNote(what === "proposal" ? "No proposal to copy yet." : "No questions to copy yet.");
        setTimeout(() => setCopyNote(null), 2000);
        return;
      }
      void writeText(text).then(() => {
        setFlash(what);
        setTimeout(() => setFlash(null), 1500);
      });
    };
    window.addEventListener(PROPOSAL_COPY_EVENT, onCopy);
    return () => window.removeEventListener(PROPOSAL_COPY_EVENT, onCopy);
  }, [project.id, draft, questionFormat]);

  // A proposal written in the background (Ctrl+click) or by the button replaces the shown one.
  // A score-only result has no proposal: it only updates the fit.
  useEffect(() => {
    const result = job?.status === "done" ? job.result : undefined;
    if (result?.bid_id && result.bid_id !== draft?.bidId) setDraft(fromResult({ ...result, bid_id: result.bid_id }));
  }, [job, draft?.bidId]);

  const save = (patch: Parameters<typeof updateBid>[1]) => {
    if (!draft) return;
    setSaveError(null);
    updateBid(draft.bidId, patch).catch((e) => setSaveError(`Not saved: ${errorMessage(e)}`));
  };

  const error = job?.status === "error" ? job.error : saveError;
  const needsKey = !!error && /API key/i.test(error);
  const model = modelLabel(draft?.model ?? null);

  return (
    <Panel className="overflow-hidden">
      <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-md bg-accent/12 text-accent">
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold">Proposal</h2>
            <p className="truncate text-[12px] text-fg-muted">
              {scoring
                ? "Claude is scoring this project's fit…"
                : busy
                  ? "Claude is writing your proposal…"
                  : draft
                    ? `${model ? `Written by Claude ${model} · ` : ""}Edits are saved automatically`
                    : fit && fit.score != null
                      ? "Fit scored. Write the proposal and questions when you decide to bid."
                      : "Claude writes a proposal and 3 strategic questions from your rules and portfolio"}
            </p>
          </div>
        </div>
        {busy ? (
          <Button size="sm" onClick={() => stop(project.id)}>
            <Square />
            Stop
          </Button>
        ) : (
          <Button size="sm" variant={draft ? "secondary" : "accent"} onClick={() => write(project)}>
            <Sparkles />
            {draft ? "Write again" : "Write proposal"}
          </Button>
        )}
      </header>

      {busy && !draft && <Writing scoring={scoring} />}

      {fit && fit.score != null && !(scoring && !draft) && <FitCard fit={fit as Fit & { score: number }} />}

      {draft && (
        <div className={cn("space-y-4 px-5 py-4 transition-opacity", busy && "pointer-events-none opacity-50")}>
          <Textarea
            aria-label="Proposal text"
            value={draft.text}
            rows={12}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onBlur={() => save({ proposal_text: draft.text })}
            className="text-[14px] leading-relaxed"
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[12px] text-fg-muted">
              Bid
              <Input
                inputMode="decimal"
                value={draft.amount}
                onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                onBlur={() => Number(draft.amount) > 0 && save({ bid_amount: Number(draft.amount) })}
                className="w-24 tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 text-[12px] text-fg-muted">
              Days
              <Input
                inputMode="numeric"
                value={draft.days}
                onChange={(e) => setDraft({ ...draft, days: e.target.value })}
                onBlur={() => Number(draft.days) > 0 && save({ delivery_days: Math.round(Number(draft.days)) })}
                className="w-16 tabular-nums"
              />
            </label>
            <span
              className={cn("text-[12px] tabular-nums", draft.text.length > 1300 ? "text-danger" : "text-fg-muted")}
              title="Proposals are kept under 1,300 characters"
            >
              {draft.text.length.toLocaleString()} / 1,300 characters
            </span>
            <CopyButton text={draft.text} label="Copy proposal" shortcut="B" flash={flash === "proposal"} variant="primary" className="ml-auto" />
          </div>

          {draft.questions.length > 0 && (
            <div className="rounded-md border border-border bg-canvas">
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
                <p className="text-[12px] font-semibold tracking-wide text-fg-muted uppercase">Strategic questions</p>
                <CopyButton text={formatQuestions(draft.questions, questionFormat)} label="Copy questions" shortcut="Q" flash={flash === "questions"} size="sm" variant="ghost" />
              </div>
              <ol className="divide-y divide-border">
                {draft.questions.map((q, i) => (
                  <li key={q} className="group flex items-start gap-3 px-4 py-3">
                    <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-accent/12 text-[11px] font-semibold text-accent tabular-nums">
                      {i + 1}
                    </span>
                    <span className="flex-1 text-[13.5px] leading-relaxed select-text">{q}</span>
                    <CopyButton text={q} icon className="opacity-0 group-hover:opacity-100" />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {copyNote && <p className="border-t border-border px-5 py-2.5 text-[12px] text-fg-muted">{copyNote}</p>}

      {error && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
          <p className="text-[12px] text-danger select-text">{error}</p>
          {needsKey && (
            <Button size="sm" onClick={() => void navigate("/settings")}>
              <Settings />
              Open Settings
            </Button>
          )}
        </div>
      )}
    </Panel>
  );
}

interface Fit {
  score: number | null;
  summary: string | null;
  strengths: string[];
  risks: string | null;
}

/** Claude's verdict on the project, as a senior engineer would size it up: score, one-line reason, strengths, risk. */
function FitCard({ fit }: { fit: Fit & { score: number } }) {
  const level = fitLevel(fit.score);
  return (
    <div className="flex items-start gap-4 border-b border-border bg-canvas/40 px-5 py-4">
      <FitRing score={fit.score} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full border px-2 py-px text-[11.5px] font-semibold", FIT_TONE[level.tone])}>{level.label}</span>
          <span className="text-[11.5px] text-fg-muted">for a senior software engineer</span>
        </div>
        {fit.summary && <p className="mt-1.5 text-[13px] leading-relaxed text-fg/90 select-text">{fit.summary}</p>}
        {(fit.strengths.length > 0 || fit.risks) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {fit.strengths.map((s) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-[5px] bg-active/10 px-1.5 py-0.5 text-[11.5px] text-active">
                <Check className="size-3" />
                {s}
              </span>
            ))}
          </div>
        )}
        {fit.risks && (
          <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-warning select-text">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{fit.risks}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function Writing({ scoring = false }: { scoring?: boolean }) {
  return (
    <div className="space-y-2.5 px-5 py-5" aria-live="polite">
      {(scoring ? [70, 92, 56] : [92, 100, 84, 96, 70, 0, 88, 60]).map((w, i) =>
        w ? (
          <div key={i} className="h-3 animate-pulse rounded-full bg-elevated" style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }} />
        ) : (
          <div key={i} className="h-2" />
        ),
      )}
      <p className="pt-2 text-[12px] text-fg-muted">
        {scoring ? "Usually a few seconds." : "Usually 10–30 seconds."} You can keep browsing; it keeps going in the background.
      </p>
    </div>
  );
}

function CopyButton({ text, label, icon, shortcut, flash = false, size = "sm", variant = "secondary", className }: {
  text: string;
  label?: string;
  icon?: boolean;
  shortcut?: string;
  /** Show "Copied" because a shortcut copied it. */
  flash?: boolean;
  size?: "sm" | "icon";
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const [clicked, setClicked] = useState(false);
  const copied = clicked || flash;
  const copy = async () => {
    await writeText(text);
    setClicked(true);
    setTimeout(() => setClicked(false), 1500);
  };
  if (icon) {
    return (
      <Button size="icon" variant="ghost" onClick={() => void copy()} title="Copy" aria-label="Copy" className={cn("shrink-0", className)}>
        {copied ? <Check className="text-active" /> : <Copy />}
      </Button>
    );
  }
  return (
    <Button size={size} variant={variant} onClick={() => void copy()} className={className} title={shortcut ? `${label} (${shortcut})` : label}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </Button>
  );
}
