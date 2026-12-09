import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Check, Copy, Loader2, Sparkles, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { Textarea } from "@/components/ui/Textarea";
import { errorMessage } from "@/services/api";
import { generateBid, updateBid } from "@/services/projects";
import type { Bid, Project } from "@/types/project";

interface Draft {
  bidId: string;
  text: string;
  amount: string;
  days: string;
  questions: string[];
}

function fromBid(b: Bid): Draft {
  return {
    bidId: b.id,
    text: b.proposal_text,
    amount: b.bid_amount != null ? String(b.bid_amount) : "",
    days: b.delivery_days != null ? String(b.delivery_days) : "",
    questions: b.questions ?? [],
  };
}

/** Latest proposal for the project: generate, edit (saved when you leave a field), copy. */
export function ProposalPanel({ project, bids }: { project: Project; bids: Bid[] }) {
  const latest = bids.length ? bids.reduce((a, b) => (b.version > a.version ? b : a)) : null;
  const [draft, setDraft] = useState<Draft | null>(latest ? fromBid(latest) : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const generate = async () => {
    setBusy(true);
    setError(null);
    abort.current = new AbortController();
    try {
      const res = await generateBid(project, abort.current.signal);
      setDraft({
        bidId: res.bid_id,
        text: res.proposal,
        amount: res.bid_amount != null ? String(res.bid_amount) : "",
        days: res.delivery_days != null ? String(res.delivery_days) : "",
        questions: res.questions ?? [],
      });
    } catch (e) {
      if (!abort.current?.signal.aborted) setError(errorMessage(e));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const save = (patch: Parameters<typeof updateBid>[1]) => {
    if (!draft) return;
    updateBid(draft.bidId, patch).catch((e) => setError(`Not saved: ${errorMessage(e)}`));
  };

  const copy = async () => {
    if (!draft) return;
    await writeText(draft.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const action = busy ? (
    <Button size="sm" onClick={() => abort.current?.abort()}>
      <Square />
      Stop
    </Button>
  ) : (
    <Button size="sm" variant={draft ? "secondary" : "accent"} onClick={() => void generate()}>
      <Sparkles />
      {draft ? "Write again" : "Write proposal"}
    </Button>
  );

  return (
    <Panel>
      <PanelHeader title="Proposal" description={busy ? "Writing a proposal for this project…" : draft ? "Edits are saved automatically." : "AI writes a proposal from your profile and this project."} action={action} />
      {busy && !draft && (
        <div className="flex items-center gap-2 px-5 py-6 text-[13px] text-fg-muted">
          <Loader2 className="size-4 animate-spin" />
          Usually takes 10–20 seconds.
        </div>
      )}
      {draft && (
        <div className="space-y-3 px-5 py-4">
          <Textarea
            aria-label="Proposal text"
            value={draft.text}
            rows={10}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onBlur={() => save({ proposal_text: draft.text })}
            className="text-[14px]"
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
            <Button size="sm" variant="primary" className="ml-auto" onClick={() => void copy()}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy proposal"}
            </Button>
          </div>
          {draft.questions.length > 0 && (
            <div className="border-t border-border pt-3">
              <p className="mb-1.5 text-[12px] font-medium text-fg-muted">Questions for the client</p>
              <ul className="list-disc space-y-1 pl-5 text-[13px] select-text">
                {draft.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && <p className="border-t border-border px-5 py-3 text-[12px] text-danger select-text">{error}</p>}
    </Panel>
  );
}
