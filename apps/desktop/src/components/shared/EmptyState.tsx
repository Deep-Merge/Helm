import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Shown when a page has no data yet. Says what will appear here and how to get it. */
export function EmptyState({ icon: Icon, title, description, children }: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-md border border-dashed border-border px-8 py-16 text-center">
      <div className="mb-4 flex size-10 items-center justify-center rounded-md border border-border bg-elevated">
        <Icon className="size-[18px] text-fg-muted" strokeWidth={1.75} />
      </div>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-md text-[13px] text-fg-muted">{description}</p>
      {children && <div className="mt-5 flex gap-2">{children}</div>}
    </div>
  );
}
