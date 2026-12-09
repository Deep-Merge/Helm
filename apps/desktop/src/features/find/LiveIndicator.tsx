import { StatusDot } from "@/components/ui/StatusDot";
import { useNow } from "@/hooks/useNow";
import { shortAge } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFind } from "@/stores/find";

/** "Live · checked 3s ago": whether Helm is watching Freelancer right now. */
export function LiveIndicator() {
  const live = useFind((s) => s.live);
  const connected = useFind((s) => s.liveConnected);
  const now = useNow(1_000);

  const checkedAgo = live?.last_check_at ? (now - Date.parse(live.last_check_at)) / 1000 : null;
  // Stale if no check for three intervals (network down, paused or stopped).
  const stale = checkedAgo == null || checkedAgo > (live?.interval_sec ?? 6) * 3;
  const problem = !connected || !!live?.last_error || !!live?.paused_until;

  const label = !connected
    ? "Connecting…"
    : live?.paused_until
      ? "Paused"
      : problem || stale
        ? "Delayed"
        : "Live";
  const detail = !connected
    ? "Waiting for the API."
    : (live?.last_error ??
      (live?.last_check_at
        ? `Checks Freelancer every ${live.interval_sec}s. Last check ${shortAge(live.last_check_at, now)} ago.`
        : "Starting…"));

  return (
    <span title={detail} className="flex items-center gap-1.5 text-[12px] text-fg-muted">
      <span className="relative flex size-1.5">
        {label === "Live" && <span className="absolute inset-0 animate-ping rounded-full bg-active/60 [animation-duration:2s]" />}
        <StatusDot status={label === "Live" ? "ok" : label === "Connecting…" ? "idle" : "warn"} className="relative" />
      </span>
      <span className={cn(label === "Live" && "text-fg/80")}>{label}</span>
      {label === "Live" && checkedAgo != null && (
        <span className="text-fg-muted/70 tabular-nums">{Math.max(0, Math.round(checkedAgo))}s</span>
      )}
    </span>
  );
}
