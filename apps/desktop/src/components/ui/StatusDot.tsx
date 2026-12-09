import { cn } from "@/lib/utils";

export type Status = "ok" | "warn" | "error" | "idle";

const color: Record<Status, string> = {
  ok: "bg-active",
  warn: "bg-warning",
  error: "bg-danger",
  idle: "bg-fg-muted/50",
};

export function StatusDot({ status, className }: { status: Status; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full", color[status], className)} />;
}
