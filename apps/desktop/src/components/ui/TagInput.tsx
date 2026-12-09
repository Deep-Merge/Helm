import { X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** A list of short values as chips. Enter or a comma adds (pasting a
 *  comma-separated list adds them all), Backspace on empty removes the last. */
export function TagInput({ value, onChange, placeholder, label, className }: {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState("");

  const add = (raw: string) => {
    const next = [...value];
    for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (!next.some((x) => x.toLowerCase() === part.toLowerCase())) next.push(part);
    }
    if (next.length !== value.length) onChange(next);
    setText("");
  };

  return (
    <div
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
        aria-label={label}
        value={text}
        placeholder={value.length === 0 ? placeholder : "Add…"}
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) add(v);
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(text);
          } else if (e.key === "Backspace" && text === "" && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => add(text)}
        className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-fg-muted/60"
      />
    </div>
  );
}
