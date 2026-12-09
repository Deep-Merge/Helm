import { ArrowUp, type LucideIcon } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface DockSection {
  /** Matches a `data-section` attribute inside the scroll container. */
  key: string;
  label: string;
  icon: LucideIcon;
}

const TOP_AFTER_PX = 320;

function sectionTop(container: HTMLElement, el: HTMLElement): number {
  return el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
}

/**
 * Floating buttons in the bottom-right corner of a scrolling page: jump to a section,
 * or back to the top once you've scrolled down.
 */
export function ScrollDock({ container, sections = [] }: { container: RefObject<HTMLElement | null>; sections?: DockSection[] }) {
  const [scrolled, setScrolled] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const onScroll = () => {
      setScrolled(el.scrollTop > TOP_AFTER_PX);
      // The section whose top has passed the upper third of the view is the one being read.
      const line = el.scrollTop + el.clientHeight / 3;
      let at: string | null = null;
      for (const s of sections) {
        const target = el.querySelector<HTMLElement>(`[data-section="${s.key}"]`);
        if (target && sectionTop(el, target) <= line) at = s.key;
      }
      setCurrent(at);
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [container, sections]);

  const go = (key: string | null) => {
    const el = container.current;
    if (!el) return;
    const target = key ? el.querySelector<HTMLElement>(`[data-section="${key}"]`) : null;
    el.scrollTo({ top: target ? Math.max(0, sectionTop(el, target) - 20) : 0, behavior: "smooth" });
  };

  if (!sections.length && !scrolled) return null;

  return (
    <div
      className={cn(
        "fixed right-7 bottom-7 z-30 flex flex-col items-center gap-1 rounded-full border border-border bg-elevated/85 p-1 shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md",
      )}
      role="toolbar"
      aria-label="Jump to"
    >
      {sections.map((s) => (
        <DockButton key={s.key} label={s.label} icon={s.icon} active={current === s.key} onClick={() => go(s.key)} />
      ))}
      {sections.length > 0 && <span className="my-0.5 h-px w-5 bg-border" />}
      <DockButton label="Back to top" icon={ArrowUp} disabled={!scrolled} onClick={() => go(null)} />
    </div>
  );
}

function DockButton({ label, icon: Icon, active, disabled, onClick }: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "group relative flex size-9 items-center justify-center rounded-full transition-colors duration-(--duration-fast)",
        active ? "bg-accent/15 text-accent" : "text-fg-muted hover:bg-border/70 hover:text-fg",
        disabled && "pointer-events-none opacity-35",
      )}
    >
      <Icon className="size-[17px]" strokeWidth={1.9} />
      {/* Label slides out to the left on hover. */}
      <span className="pointer-events-none absolute right-full mr-2.5 translate-x-1 rounded-md border border-border bg-elevated px-2 py-1 text-[12px] font-medium whitespace-nowrap text-fg opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100">
        {label}
      </span>
    </button>
  );
}
