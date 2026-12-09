import { Plus, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface Suggestion {
  value: string;
  /** Shown on the right, e.g. how many projects have this skill. */
  count?: number;
}

const MAX_SHOWN = 8;

/** Best matches first: starts with the text, then a word starts with it, then contains it; ties by count. */
function rank(suggestions: Suggestion[], text: string, taken: string[]): Suggestion[] {
  const q = text.trim().toLowerCase();
  const used = new Set(taken.map((t) => t.toLowerCase()));
  const scored: { s: Suggestion; score: number }[] = [];
  for (const s of suggestions) {
    const v = s.value.toLowerCase();
    if (used.has(v)) continue;
    let score: number;
    if (!q) score = 3;
    else if (v === q) score = 0;
    else if (v.startsWith(q)) score = 1;
    else if (v.split(/[\s/().,&+-]+/).some((w) => w.startsWith(q))) score = 2;
    else if (v.includes(q)) score = 3;
    else continue;
    scored.push({ s, score });
  }
  scored.sort((a, b) => a.score - b.score || (b.s.count ?? 0) - (a.s.count ?? 0) || a.s.value.localeCompare(b.s.value));
  return scored.slice(0, MAX_SHOWN).map((x) => x.s);
}

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span className="font-semibold text-fg">{text.slice(i, i + q.length)}</span>
      {text.slice(i + q.length)}
    </>
  );
}

/**
 * A list of short values as chips. Typing shows matching suggestions below: ↑/↓ to move,
 * Enter or Tab to pick, Esc to close. Enter with no suggestion adds the typed text; a comma
 * (or pasting a comma-separated list) adds several; Backspace on empty removes the last chip.
 */
export function TagInput({ value, onChange, placeholder, label, className, suggestions = [], unit }: {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  label: string;
  className?: string;
  suggestions?: Suggestion[];
  /** Word after the count in the list, e.g. "projects". */
  unit?: string;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const matches = useMemo(() => (open ? rank(suggestions, text, value) : []), [open, suggestions, text, value]);
  const showList = open && matches.length > 0 && text.trim() !== "";
  const exact = matches.some((m) => m.value.toLowerCase() === text.trim().toLowerCase());

  const add = (raw: string) => {
    const next = [...value];
    for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
      // Use the suggestion's spelling when the typed text matches one exactly.
      const known = suggestions.find((s) => s.value.toLowerCase() === part.toLowerCase())?.value ?? part;
      if (!next.some((x) => x.toLowerCase() === known.toLowerCase())) next.push(known);
    }
    if (next.length !== value.length) onChange(next);
    setText("");
    setActive(0);
  };

  const pick = (s: Suggestion) => {
    add(s.value);
    setOpen(true);
    inputRef.current?.focus();
  };

  return (
    <div className="relative">
      <div
        onMouseDown={(e) => {
          // Clicking the box (not a chip button) focuses the input.
          if (e.target === e.currentTarget) {
            e.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className={cn(
          "flex min-h-8 flex-wrap items-center gap-1.5 rounded-sm border border-border bg-canvas px-1.5 py-1 focus-within:border-accent",
          className,
        )}
      >
        {value.map((tag) => (
          <span key={tag} className="flex h-6 items-center gap-1 rounded-[5px] bg-elevated pr-1 pl-2 text-[12px]">
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter((x) => x !== tag))}
              className="rounded-[3px] text-fg-muted hover:text-fg"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          aria-label={label}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          value={text}
          placeholder={value.length === 0 ? placeholder : "Add…"}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const v = e.target.value;
            setOpen(true);
            setActive(0);
            if (v.includes(",")) add(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((i) => (matches.length ? (i + 1) % matches.length : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (matches.length ? (i - 1 + matches.length) % matches.length : 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const chosen = showList ? matches[active] : undefined;
              if (chosen) pick(chosen);
              else if (text.trim()) add(text);
            } else if (e.key === "Tab" && showList && matches[active]) {
              e.preventDefault();
              pick(matches[active]!);
            } else if (e.key === "Escape") {
              if (showList || text) {
                e.preventDefault();
                e.stopPropagation();
                if (showList) setOpen(false);
                else setText("");
              }
            } else if (e.key === "Backspace" && text === "" && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => {
            setOpen(false);
            // Keep what was typed only if it's a known value, so a half-typed word doesn't become a chip.
            if (text.trim() && (exact || suggestions.length === 0)) add(text);
          }}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-fg-muted/60"
        />
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-elevated p-1 shadow-xl shadow-black/40"
        >
          {matches.map((s, i) => (
            <li
              key={s.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                pick(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex h-8 cursor-default items-center gap-2 rounded-sm px-2.5 text-[13px]",
                i === active ? "bg-accent/15 text-fg" : "text-fg/80",
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                <Highlight text={s.value} query={text} />
              </span>
              {s.count != null && s.count > 0 && (
                <span className="shrink-0 text-[11px] text-fg-muted tabular-nums">
                  {s.count.toLocaleString("en-US")}
                  {unit ? ` ${unit}` : ""}
                </span>
              )}
            </li>
          ))}
          {!exact && (
            <li
              role="option"
              aria-selected={false}
              onMouseDown={(e) => {
                e.preventDefault();
                add(text);
              }}
              className="mt-1 flex h-8 cursor-default items-center gap-2 rounded-sm border-t border-border px-2.5 pt-px text-[12px] text-fg-muted hover:bg-border/40 hover:text-fg"
            >
              <Plus className="size-3.5" />
              Add “{text.trim()}” as typed
            </li>
          )}
          <li aria-hidden className="px-2.5 pt-1.5 pb-1 text-[11px] text-fg-muted/70">
            ↑↓ to move · Enter to add · Esc to close
          </li>
        </ul>
      )}

      {open && text.trim() !== "" && matches.length === 0 && suggestions.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-md border border-border bg-elevated px-3 py-2.5 text-[12px] text-fg-muted shadow-xl shadow-black/40">
          No match. Press Enter to add “{text.trim()}” as typed.
        </div>
      )}
    </div>
  );
}
