import { useId, useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TabOption<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
  /** Small status after the label: a count, a dot, a word. */
  badge?: ReactNode;
}

/**
 * A tab bar with icons and live badges, and the selected tab's content below.
 * Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern).
 */
export function Tabs<T extends string>({
  value,
  options,
  onChange,
  label,
  children,
}: {
  value: T;
  options: TabOption<T>[];
  onChange: (value: T) => void;
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (to: number) => {
    const i = (to + options.length) % options.length;
    onChange(options[i]!.value);
    refs.current[i]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: options.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(to);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto rounded-md border border-border bg-surface p-1 [&::-webkit-scrollbar]:hidden"
      >
        {options.map((o, i) => {
          const selected = o.value === value;
          const Icon = o.icon;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${o.value}`}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "flex h-9 min-w-fit flex-1 items-center justify-center gap-2 rounded-sm px-3 text-[13px] whitespace-nowrap",
                "transition-colors duration-(--duration-fast)",
                selected ? "bg-elevated text-fg" : "text-fg-muted hover:bg-elevated/50 hover:text-fg",
              )}
            >
              <Icon className={cn("size-4", selected ? "text-accent" : "text-fg-muted")} strokeWidth={1.75} />
              <span className="font-medium">{o.label}</span>
              {o.badge}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${value}`}>
        {children}
      </div>
    </div>
  );
}

/** A small pill for a tab badge. */
export function TabBadge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "active" | "warning" }) {
  return (
    <span
      className={cn(
        "flex h-5 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium tabular-nums",
        tone === "active" && "bg-active/15 text-active",
        tone === "warning" && "bg-warning/15 text-warning",
        tone === "muted" && "bg-canvas text-fg-muted",
      )}
    >
      {tone !== "muted" && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
