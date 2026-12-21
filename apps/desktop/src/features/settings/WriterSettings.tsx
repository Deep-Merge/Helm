import { BookOpen, Check, ExternalLink, Gauge, KeyRound, Loader2, Pencil, Plus, RotateCcw, Sparkles, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { StatusDot } from "@/components/ui/StatusDot";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { AUTO_WRITE_BURST, AUTO_WRITE_MAX_TABS, useAutoWrite } from "@/stores/autoWrite";
import { setScoreOnlyPref } from "@/stores/proposals";
import { formatQuestions, QUESTION_FORMATS, useQuestionFormat } from "@/stores/questionFormat";
import { Switch } from "@/components/ui/Switch";
import { errorMessage } from "@/services/api";
import { openExternal } from "@/services/windows";
import {
  type Effort,
  getWriter,
  type PortfolioItem,
  patchWriter,
  removeClaudeKey,
  saveClaudeKey,
  type WriterPatch,
  type WriterSettings as Settings,
} from "@/services/writer";

const DEPTHS: { value: Effort; label: string }[] = [
  { value: "low", label: "Quick" },
  { value: "medium", label: "Balanced" },
  { value: "high", label: "Thorough" },
];

/** Claude key and model, the rules Claude writes by, and the portfolio it can point to. */
export type WriterSection = "claude" | "rules" | "portfolio";

export function WriterSettings({ ready, section }: { ready: boolean; section: WriterSection }) {
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    getWriter()
      .then((w) => {
        setS(w);
        setScoreOnlyPref(w.score_only);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [ready]);

  const update = useCallback(async (patch: WriterPatch) => {
    setError(null);
    try {
      const w = await patchWriter(patch);
      setS(w);
      setScoreOnlyPref(w.score_only);
      return true;
    } catch (e) {
      setError(`Not saved: ${errorMessage(e)}`);
      return false;
    }
  }, []);

  if (!s) {
    return (
      <Panel>
        <PanelHeader title="AI writer" description={error ?? "Loading…"} />
      </Panel>
    );
  }

  return (
    <>
      {section === "claude" && <ClaudePanel s={s} setS={setS} update={update} />}
      {section === "rules" && <RulesPanel s={s} update={update} />}
      {section === "portfolio" && <PortfolioPanel s={s} update={update} />}
      {error && <p className="mt-2 text-[12px] text-danger select-text">{error}</p>}
    </>
  );
}

type Update = (patch: WriterPatch) => Promise<boolean>;

// ---- Claude: key, model, depth --------------------------------------------

function ClaudePanel({ s, setS, update }: { s: Settings; setS: (s: Settings) => void; update: Update }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const save = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setKeyError(null);
    try {
      setS(await saveClaudeKey(value));
      setValue("");
    } catch (e) {
      setKeyError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setKeyError(null);
    try {
      setS(await removeClaudeKey());
    } catch (e) {
      setKeyError(errorMessage(e));
    }
  };

  return (
    <Panel>
      <PanelHeader
        title="AI writer"
        description="Claude writes your proposal and 3 sharp strategic questions for each project. Ctrl+click a project to have it written in the background."
      />

      {/* API key */}
      <div className="px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <KeyRound className="size-3.5 text-fg-muted" />
            Claude API key
          </div>
          <div className="flex items-center gap-2 text-[12.5px] text-fg-muted">
            <StatusDot status={s.key_set ? "ok" : "warn"} />
            {s.key_set ? `Connected · key ending in ${s.key_hint}` : "Not set. Proposals can't be written until you add one."}
          </div>
        </div>
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={s.key_set ? "Paste a new key to replace it" : "sk-ant-…"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-w-0 flex-1"
          />
          <Button size="sm" type="submit" disabled={busy || !value.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            {busy ? "Checking" : "Save"}
          </Button>
          {s.key_set && (
            <Button size="sm" variant="ghost" onClick={() => void remove()} title="Remove the saved key" aria-label="Remove the saved key">
              <Trash2 />
            </Button>
          )}
        </form>
        <button
          type="button"
          onClick={() => void openExternal("https://console.anthropic.com/settings/keys")}
          className="mt-2 inline-flex items-center gap-1 text-[12px] text-accent hover:underline"
        >
          Get a key at console.anthropic.com
          <ExternalLink className="size-3" />
        </button>
      </div>
      {keyError && <p className="-mt-2 px-5 pb-3 text-[12px] text-danger select-text">{keyError}</p>}

      {/* Model */}
      <div className="border-t border-border px-5 py-4">
        <div className="text-[13px] font-medium">Model</div>
        <div className="mt-0.5 text-[13px] text-fg-muted">Which Claude writes your proposals.</div>
        <div role="radiogroup" aria-label="Model" className="mt-3 grid grid-cols-2 gap-3">
          {s.models.map((m) => {
            const on = m.id === s.model;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => !on && void update({ model: m.id })}
                className={cn(
                  "group relative flex min-h-[124px] flex-col rounded-md border p-4 text-left transition-colors duration-(--duration-fast)",
                  on ? "border-accent/60 bg-accent/[0.07]" : "border-border bg-canvas hover:border-fg-muted/40 hover:bg-elevated/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <Sparkles className={cn("size-4", on ? "text-accent" : "text-fg-muted")} />
                  <span className="text-[15px] font-semibold tracking-tight">{m.name}</span>
                  {m.recommended && (
                    <span className="rounded-full border border-accent/30 px-1.5 py-px text-[10.5px] font-medium text-accent">Recommended</span>
                  )}
                  <span
                    className={cn(
                      "ml-auto flex size-[18px] items-center justify-center rounded-full border",
                      on ? "border-accent bg-accent text-canvas" : "border-border",
                    )}
                  >
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                </div>
                <div className={cn("mt-2 text-[13px] font-medium", on ? "text-fg" : "text-fg/85")}>{m.tagline}</div>
                <div className="mt-0.5 text-[12.5px] leading-snug text-fg-muted">{m.detail}</div>
                <div className="mt-auto flex items-center gap-2 pt-3 text-[11.5px] text-fg-muted tabular-nums">
                  <span className="rounded-sm bg-elevated px-1.5 py-0.5">{m.speed}</span>
                  <span>{m.price}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Depth */}
      <div className="flex items-center justify-between gap-6 border-t border-border px-5 py-4">
        <div>
          <div className="text-[13px] font-medium">Writing depth</div>
          <div className="mt-0.5 text-[13px] text-fg-muted">How long Claude thinks before writing. Quick is fastest; Thorough is slower and costs more.</div>
        </div>
        <Segmented label="Writing depth" value={s.effort} options={DEPTHS} onChange={(effort) => void update({ effort })} />
      </div>

      <AutoWriteRow keySet={s.key_set} scoreOnly={s.score_only} model={s.models.find((m) => m.id === s.model)?.name ?? s.model} />
      <ScoreOnlyRow on={s.score_only} update={update} />
      <QuestionFormatRow />
    </Panel>
  );
}

/** Auto-write: new matching projects open in background tabs with their proposal already being written. */
function AutoWriteRow({ keySet, scoreOnly, model }: { keySet: boolean; scoreOnly: boolean; model: string }) {
  const { enabled, setEnabled } = useAutoWrite();
  const on = enabled && keySet;
  return (
    <div className={cn("border-t border-border px-5 py-4", on && "bg-accent/[0.05]")}>
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <Zap className={cn("size-3.5", on ? "text-accent" : "text-fg-muted")} />
            Auto-write proposals
            {on && <span className="rounded-full bg-accent/15 px-2 py-px text-[11px] font-medium text-accent">On</span>}
          </div>
          <div className="mt-0.5 text-[13px] text-fg-muted">
            {scoreOnly
              ? "When a new project matching your filter is posted, Helm opens it in a background tab on Find projects and scores its fit straight away, so you can see which ones are worth a bid."
              : "When a new project matching your filter is posted, Helm opens it in a background tab on Find projects and starts writing the proposal straight away, so it's ready when you look."}
          </div>
        </div>
        <Switch aria-label="Auto-write proposals" checked={on} disabled={!keySet} onCheckedChange={setEnabled} />
      </div>
      <p className="mt-2.5 text-[12px] text-fg-muted">
        {keySet
          ? `Uses the model you picked above, now ${model}; change the model and auto-write follows. ${scoreOnly ? "Every matching project costs one fit score (much cheaper than a proposal)." : "Every matching project costs one proposal."} Up to ${AUTO_WRITE_BURST} at a time and ${AUTO_WRITE_MAX_TABS} tabs open; to make room it closes its own oldest finished tabs you haven't looked at, never yours. Works while Helm is running, even in the background.`
          : "Add your Claude API key above to turn this on."}
      </p>
    </div>
  );
}

/** Fit score only: automatic writing scores the fit and skips the proposal and questions. */
function ScoreOnlyRow({ on, update }: { on: boolean; update: Update }) {
  return (
    <div className={cn("border-t border-border px-5 py-4", on && "bg-accent/[0.05]")}>
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <Gauge className={cn("size-3.5", on ? "text-accent" : "text-fg-muted")} />
            Fit score only
            {on && <span className="rounded-full bg-accent/15 px-2 py-px text-[11px] font-medium text-accent">On</span>}
          </div>
          <div className="mt-0.5 text-[13px] text-fg-muted">
            New projects (auto-write and Ctrl+click) get only Claude's fit score, with its one-line verdict, strengths and main
            risk. No proposal or questions are written, so it's faster and costs a fraction. Open a project and click Write
            proposal when you decide to bid.
          </div>
        </div>
        <Switch aria-label="Fit score only" checked={on} onCheckedChange={(score_only) => void update({ score_only })} />
      </div>
    </div>
  );
}

const SAMPLE_QUESTIONS = ["Which POS system are you on?", "Should stock sync both ways?", "How many locations?"];

/** How the strategic questions are prefixed when copied (Q or "Copy questions"). */
function QuestionFormatRow() {
  const { format, setFormat } = useQuestionFormat();
  return (
    <div className="flex items-start justify-between gap-6 border-t border-border px-5 py-4">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">Question format when copied</div>
        <div className="mt-0.5 text-[13px] text-fg-muted">The prefix added to each strategic question when you press Q or Copy questions.</div>
        <pre className="mt-2.5 rounded-sm border border-border bg-canvas px-3 py-2 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-fg/80">
          {formatQuestions(SAMPLE_QUESTIONS, format)}
        </pre>
      </div>
      <Segmented
        label="Question format"
        value={format}
        options={QUESTION_FORMATS.map(({ value, label }) => ({ value, label }))}
        onChange={setFormat}
      />
    </div>
  );
}

// ---- Rules -------------------------------------------------------------------

function RulesPanel({ s, update }: { s: Settings; update: Update }) {
  return (
    <Panel>
      <PanelHeader
        title="Writing rules"
        description="Your instructions for every proposal and its questions. Claude follows these over its own defaults."
      />
      <SignNameRow value={s.sign_name} onSave={(sign_name) => update({ sign_name })} />
      <div className="flex items-center justify-between gap-6 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <div className="text-[13px] font-medium">Strategic questions</div>
          <div className="mt-0.5 text-[13px] text-fg-muted">
            How many questions go in the questions box. The proposal also ends with one question of its own.
          </div>
        </div>
        <Segmented
          label="Number of strategic questions"
          value={s.question_count}
          options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
          onChange={(question_count) => void update({ question_count })}
        />
      </div>
      <RuleField
        label="Proposal rules"
        help="Who you are, tone, length, how to open and close, words to avoid."
        value={s.proposal_rules}
        fallback={s.defaults.proposal_rules}
        rows={12}
        onSave={(proposal_rules) => update({ proposal_rules })}
      />
      <RuleField
        label="Strategic question rules"
        help="What makes a good question for the client."
        value={s.question_rules}
        fallback={s.defaults.question_rules}
        rows={6}
        onSave={(question_rules) => update({ question_rules })}
      />
    </Panel>
  );
}

/** The name under "Thanks," at the end of every proposal; saved when the field loses focus. */
function SignNameRow({ value, onSave }: { value: string; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState(value);
  const [saved, setSaved] = useState(false);
  useEffect(() => setName(value), [value]);

  const commit = async () => {
    const next = name.trim().replace(/\s+/g, " ");
    if (next === value) return;
    if (await onSave(next)) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    }
  };

  return (
    <div className="flex items-center justify-between gap-6 border-b border-border px-5 py-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          Sign-off name
          {saved && (
            <span className="flex items-center gap-1 text-[12px] font-normal text-active">
              <Check className="size-3.5" />
              Saved
            </span>
          )}
        </div>
        <div className="mt-0.5 text-[13px] text-fg-muted">
          Proposals end with “Thanks,” and this name. Leave it empty to end with “Thanks” only.
        </div>
      </div>
      <Input
        aria-label="Sign-off name"
        value={name}
        maxLength={40}
        placeholder="Your first name"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="w-44"
      />
    </div>
  );
}

function RuleField({ label, help, value, fallback, rows, onSave }: {
  label: string;
  help: string;
  value: string;
  fallback: string;
  rows: number;
  onSave: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(false);
  useEffect(() => setText(value), [value]);

  const commit = async (next: string) => {
    if (next.trim() === value.trim()) return;
    if (await onSave(next)) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    }
  };

  return (
    <div className="px-5 py-4 [&+&]:border-t [&+&]:border-border">
      <div className="mb-2 flex items-end justify-between gap-4">
        <div>
          <div className="text-[13px] font-medium">{label}</div>
          <div className="mt-0.5 text-[13px] text-fg-muted">{help}</div>
        </div>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="flex items-center gap-1 text-[12px] text-active">
              <Check className="size-3.5" />
              Saved
            </span>
          )}
          {value.trim() !== fallback.trim() && (
            <Button size="sm" variant="ghost" onClick={() => void commit("")} title="Go back to Helm's default rules">
              <RotateCcw />
              Reset to default
            </Button>
          )}
        </div>
      </div>
      <Textarea
        aria-label={label}
        rows={rows}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit(text)}
        className="text-[13px] leading-relaxed"
      />
    </div>
  );
}

// ---- Portfolio ---------------------------------------------------------------

const EMPTY: PortfolioItem = { title: "", summary: "", stack: "", link: "" };

function PortfolioPanel({ s, update }: { s: Settings; update: Update }) {
  // null = not editing; -1 = adding a new one; otherwise the index being edited.
  const [editing, setEditing] = useState<number | null>(null);

  const save = async (item: PortfolioItem) => {
    const next = [...s.portfolio];
    if (editing === -1) next.unshift(item);
    else if (editing !== null) next[editing] = item;
    if (await update({ portfolio: next })) setEditing(null);
  };

  const remove = (i: number) => void update({ portfolio: s.portfolio.filter((_, j) => j !== i) });

  return (
    <Panel>
      <PanelHeader
        title="Portfolio"
        description="Projects you've built. When one fits, Claude mentions it in a single specific line, which makes a proposal far more convincing."
        action={
          editing === null && (
            <Button size="sm" variant="accent" onClick={() => setEditing(-1)}>
              <Plus />
              Add project
            </Button>
          )
        }
      />
      <div className="space-y-3 px-5 py-4">
        {editing === -1 && <PortfolioForm initial={EMPTY} onSave={save} onCancel={() => setEditing(null)} />}
        {s.portfolio.length === 0 && editing !== -1 && (
          <div className="flex flex-col items-center rounded-md border border-dashed border-border px-6 py-10 text-center">
            <div className="mb-3 flex size-10 items-center justify-center rounded-md border border-border bg-elevated">
              <BookOpen className="size-[18px] text-fg-muted" strokeWidth={1.75} />
            </div>
            <div className="text-[14px] font-semibold">No projects yet</div>
            <p className="mt-1 max-w-sm text-[13px] text-fg-muted">
              Add a few projects you're proud of, with what you built and the stack. The more specific, the better the proposals.
            </p>
          </div>
        )}
        {s.portfolio.map((p, i) =>
          editing === i ? (
            <PortfolioForm key={p.id ?? i} initial={p} onSave={save} onCancel={() => setEditing(null)} />
          ) : (
            <PortfolioCard key={p.id ?? i} item={p} onEdit={() => setEditing(i)} onRemove={() => remove(i)} disabled={editing !== null} />
          ),
        )}
      </div>
    </Panel>
  );
}

function PortfolioCard({ item, onEdit, onRemove, disabled }: { item: PortfolioItem; onEdit: () => void; onRemove: () => void; disabled: boolean }) {
  const stack = item.stack.split(",").map((t) => t.trim()).filter(Boolean);
  return (
    <div className="group rounded-md border border-border bg-canvas px-4 py-3.5 transition-colors hover:border-fg-muted/30">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold tracking-tight">{item.title}</div>
          {item.summary && <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-fg-muted select-text">{item.summary}</p>}
          {(stack.length > 0 || item.link) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {stack.map((t) => (
                <span key={t} className="rounded-sm bg-elevated px-1.5 py-0.5 text-[11.5px] text-fg/80">
                  {t}
                </span>
              ))}
              {item.link && (
                <button
                  type="button"
                  onClick={() => void openExternal(item.link)}
                  className="ml-1 inline-flex max-w-[280px] items-center gap-1 truncate text-[12px] text-accent hover:underline"
                  title={item.link}
                >
                  <ExternalLink className="size-3 shrink-0" />
                  <span className="truncate">{item.link.replace(/^https?:\/\//, "")}</span>
                </button>
              )}
            </div>
          )}
        </div>
        <div className={cn("flex shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100", disabled && "hidden")}>
          <Button size="icon" variant="ghost" onClick={onEdit} title="Edit" aria-label={`Edit ${item.title}`}>
            <Pencil />
          </Button>
          <Button size="icon" variant="ghost" onClick={onRemove} title="Delete" aria-label={`Delete ${item.title}`}>
            <Trash2 />
          </Button>
        </div>
      </div>
    </div>
  );
}

function PortfolioForm({ initial, onSave, onCancel }: { initial: PortfolioItem; onSave: (p: PortfolioItem) => Promise<void>; onCancel: () => void }) {
  const [p, setP] = useState<PortfolioItem>(initial);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof PortfolioItem) => (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value });

  return (
    <form
      className="space-y-3 rounded-md border border-accent/40 bg-accent/[0.04] p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!p.title.trim()) return;
        setBusy(true);
        await onSave({ ...p, title: p.title.trim() });
        setBusy(false);
      }}
    >
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-fg-muted">Project name</span>
        <Input autoFocus value={p.title} onChange={set("title")} placeholder="Multi-vendor marketplace for handmade goods" className="w-full" />
      </label>
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-fg-muted">What you built and the result</span>
        <Textarea
          rows={4}
          value={p.summary}
          onChange={set("summary")}
          placeholder="Built the full platform: vendor onboarding, Stripe Connect payouts, search. Launched in 6 weeks; 1,200 sellers in the first quarter."
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-fg-muted">Stack (comma separated)</span>
          <Input value={p.stack} onChange={set("stack")} placeholder="Next.js, Node, Postgres, Stripe" className="w-full" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-fg-muted">Link (optional)</span>
          <Input value={p.link} onChange={set("link")} placeholder="https://…" className="w-full" />
        </label>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="accent" type="submit" disabled={busy || !p.title.trim()}>
          {busy ? <Loader2 className="animate-spin" /> : <Check />}
          Save project
        </Button>
      </div>
    </form>
  );
}
