import { StatusDot } from "@/components/ui/StatusDot";
import { useNow } from "@/hooks/useNow";
import { shortAge } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFind } from "@/stores/find";

/** How long "+N recovered" stays next to Live after a catch-up. */
const RECOVERED_SHOWN_MS = 10 * 60_000;

/** "7 h 56 m", "12 m" */
function gapText(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h} h ${m} m` : `${Math.max(1, m)} m`;
}

/** "Live · checked 3s ago": whether Helm is watching Freelancer right now. */
export function LiveIndicator() {
  const live = useFind((s) => s.live);
  const connected = useFind((s) => s.liveConnected);
  const now = useNow(1_000);

  const checkedAgo = live?.last_check_at ? (now - Date.parse(live.last_check_at)) / 1000 : null;
  // Stale if no check for three intervals (network down, paused or stopped).
  const stale = checkedAgo == null || checkedAgo > (live?.interval_sec ?? 6) * 3;
  const problem = !connected || !!live?.last_error || !!live?.paused_until;
  const catching = connected ? live?.catching_up : null;
  const last = live?.last_catch_up;
  const recovered = last && last.recovered > 0 && now - Date.parse(last.at) < RECOVERED_SHOWN_MS ? last : null;

  const label = !connected
    ? "Connecting…"
    : catching
      ? "Catching up…"
      : live?.paused_until
        ? "Paused"
        : problem || stale
          ? "Delayed"
          : "Live";
  const detail = !connected
    ? "Waiting for the API."
    : catching
      ? `Fetching every project posted in the ${gapText(catching.gap_sec)} Helm wasn't checking (closed, asleep or offline).`
      : (live?.last_error ??
        [
          live?.last_check_at
            ? `Checks Freelancer every ${live.interval_sec}s. Last check ${shortAge(live.last_check_at, now)} ago.`
            : "Starting…",
          last && `Last catch-up: ${last.recovered} project${last.recovered === 1 ? "" : "s"} from a ${gapText(last.gap_sec)} gap, ${shortAge(last.at, now)} ago.`,
        ]
          .filter(Boolean)
          .join("\n"));

  return (
    <span title={detail} className="flex items-center gap-1.5 text-[12px] text-fg-muted">
      <span className="relative flex size-1.5">
        {(label === "Live" || catching) && (
          <span className="absolute inset-0 animate-ping rounded-full bg-active/60 [animation-duration:2s]" />
        )}
        <StatusDot status={label === "Live" || catching ? "ok" : label === "Connecting…" ? "idle" : "warn"} className="relative" />
      </span>
      <span className={cn((label === "Live" || catching) && "text-fg/80")}>{label}</span>
      {label === "Live" && checkedAgo != null && (
        <span className="text-fg-muted/70 tabular-nums">{Math.max(0, Math.round(checkedAgo))}s</span>
      )}
      {label === "Live" && recovered && (
        <span className="rounded-full border border-active/30 bg-active/10 px-1.5 text-[11px] text-active tabular-nums">
          +{recovered.recovered} recovered
        </span>
      )}
    </span>
  );
}
