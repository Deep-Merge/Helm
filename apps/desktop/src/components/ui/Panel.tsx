import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Bordered surface section. Use sparingly: group related content, don't wrap everything. */
export function Panel({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cn("rounded-md border border-border bg-surface", className)} {...props} />;
}

export function PanelHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
      <div>
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}

/** One labeled row inside a panel: label + help on the left, control on the right. */
export function PanelRow({ label, help, children }: { label: ReactNode; help?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4 [&+&]:border-t [&+&]:border-border">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{label}</div>
        {help && <div className="mt-0.5 text-[13px] text-fg-muted">{help}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
