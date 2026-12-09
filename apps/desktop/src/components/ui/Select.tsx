import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  value: T;
  options: readonly Option<T>[];
  onValueChange: (value: T) => void;
  id?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

/** Popup placement, in viewport pixels. */
interface Place {
  /** One of `left`/`right`: lists near the right edge line up with the trigger's right side. */
  left?: number;
  right?: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const GAP = 6;
const MARGIN = 8;
const MAX_HEIGHT = 288;

/**
 * A dropdown that looks like the rest of the app (a native `<select>` opens
 * the plain Windows list). Same keyboard as a native one: arrows, Home/End,
 * Enter/Space, Escape, Tab, and typing a label's first letters.
 */
export function Select<T extends string>({
  value,
  options,
  onValueChange,
  id,
  className,
  disabled,
  "aria-label": ariaLabel,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const listId = useId();
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const current = options.find((o) => o.value === value);

  const measure = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - GAP - MARGIN;
    const above = r.top - GAP - MARGIN;
    const up = below < 160 && above > below;
    const width = Math.max(r.width, 160);
    const side =
      r.left + r.width / 2 > window.innerWidth / 2
        ? { right: Math.max(MARGIN, window.innerWidth - r.right) }
        : { left: Math.max(MARGIN, r.left) };
    setPlace(
      up
        ? { ...side, width, bottom: window.innerHeight - r.top + GAP, maxHeight: Math.min(MAX_HEIGHT, above) }
        : { ...side, width, top: r.bottom + GAP, maxHeight: Math.min(MAX_HEIGHT, below) },
    );
  }, []);

  const show = (at: number) => {
    if (disabled || options.length === 0) return;
    setActive(at);
    measure();
    setOpen(true);
  };
  const close = (focus = true) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  };
  const choose = (i: number) => {
    const o = options[i];
    if (o && o.value !== value) onValueChange(o.value);
    close();
  };

  // Follow the trigger while open; close on a click elsewhere.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) close(false);
    };
    const onMove = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) measure();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, measure]);

  // Keep the highlighted option in view.
  useLayoutEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // Jump to the option whose label starts with what was just typed.
  const typeAhead = (key: string) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 700 ? key : t.text + key;
    t.at = now;
    const q = t.text.toLowerCase();
    const from = open ? active : selected;
    const order = options.map((_, i) => (from + (t.text.length === 1 ? 1 : 0) + i) % options.length);
    const hit = order.find((i) => options[i]!.label.toLowerCase().startsWith(q));
    if (hit === undefined) return;
    if (open) setActive(hit);
    else if (options[hit]!.value !== value) onValueChange(options[hit]!.value);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = options.length - 1;
    const move = (i: number) => {
      e.preventDefault();
      if (open) setActive(Math.min(last, Math.max(0, i)));
      else show(selected);
    };
    switch (e.key) {
      case "ArrowDown":
        if (e.altKey && !open) return show(selected);
        return move(active + 1);
      case "ArrowUp":
        return move(active - 1);
      case "Home":
        return open ? move(0) : undefined;
      case "End":
        return open ? move(last) : undefined;
      case "Enter":
      case " ":
        e.preventDefault();
        if (open) choose(active);
        else show(selected);
        return;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        return;
      case "Tab":
        if (open) close(false);
        return;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeAhead(e.key);
    }
  };

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : show(selected))}
        onKeyDown={onKeyDown}
        className={cn(
          "group inline-flex h-8 min-w-0 items-center justify-between gap-2 rounded-sm border border-border bg-canvas pr-2 pl-2.5 text-left text-[13px] text-fg",
          "transition-[border-color,background-color,box-shadow] duration-(--duration-fast) ease-(--ease-standard)",
          "hover:border-fg-muted/50 hover:bg-surface focus-visible:border-accent focus-visible:outline-none",
          "focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_20%,transparent)]",
          "disabled:pointer-events-none disabled:opacity-50",
          open &&
            "border-accent bg-surface shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_20%,transparent)]",
          className,
        )}
      >
        <span className={cn("truncate", !current && "text-fg-muted")}>{current?.label ?? "Select…"}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-fg-muted transition-transform duration-(--duration-base) ease-(--ease-standard) group-hover:text-fg",
            open && "rotate-180 text-accent group-hover:text-accent",
          )}
        />
      </button>
      {open &&
        place &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()} // keep focus on the trigger
            style={{
              left: place.left,
              right: place.right,
              minWidth: place.width,
              top: place.top,
              bottom: place.bottom,
              maxHeight: place.maxHeight,
            }}
            className={cn(
              "fixed z-50 max-w-[min(28rem,calc(100vw-16px))] overflow-y-auto rounded-md border border-border bg-elevated p-1",
              "shadow-[0_12px_32px_-8px_color-mix(in_srgb,var(--color-canvas)_80%,transparent),0_2px_6px_color-mix(in_srgb,var(--color-canvas)_50%,transparent)]",
              place.bottom !== undefined ? "origin-bottom animate-select-up" : "origin-top animate-select-down",
            )}
          >
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  onPointerMove={() => active !== i && setActive(i)}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex h-8 cursor-default items-center gap-2 rounded-[6px] pr-2.5 pl-2 text-[13px] whitespace-nowrap",
                    "transition-colors duration-(--duration-fast)",
                    i === active ? "bg-accent/15 text-fg" : "text-fg/85",
                    isSelected && "font-medium text-fg",
                  )}
                >
                  <Check
                    aria-hidden
                    className={cn("size-3.5 shrink-0 text-accent", isSelected ? "opacity-100" : "opacity-0")}
                  />
                  <span className="truncate">{o.label}</span>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
