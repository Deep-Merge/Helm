import { cn } from "@/lib/utils";

export type FitLevel = { label: string; tone: "strong" | "good" | "weak" | "skip" };

/** 80+ strong · 60–79 good · 40–59 weak · under 40 skip (same rubric Claude scores by). */
export function fitLevel(score: number): FitLevel {
  if (score >= 80) return { label: "Strong fit", tone: "strong" };
  if (score >= 60) return { label: "Good fit", tone: "good" };
  if (score >= 40) return { label: "Weak fit", tone: "weak" };
  return { label: "Skip", tone: "skip" };
}

export const FIT_TONE: Record<FitLevel["tone"], string> = {
  strong: "border-active/35 bg-active/12 text-active",
  good: "border-accent/35 bg-accent/12 text-accent",
  weak: "border-warning/35 bg-warning/12 text-warning",
  skip: "border-danger/30 bg-danger/10 text-danger",
};

/** Small "Fit 82" pill, colored by level. */
export function FitBadge({ score, className, title }: { score: number; className?: string; title?: string }) {
  const level = fitLevel(score);
  return (
    <span
      title={title ?? `${level.label} (${score}/100) for a senior software engineer`}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold tabular-nums",
        FIT_TONE[level.tone],
        className,
      )}
    >
      Fit {score}
    </span>
  );
}

/** Ring with the score in the middle, for the proposal panel. */
export function FitRing({ score, size = 52 }: { score: number; size?: number }) {
  const level = fitLevel(score);
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const color = { strong: "var(--color-active)", good: "var(--color-accent)", weak: "var(--color-warning)", skip: "var(--color-danger)" }[level.tone];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`Fit ${score} of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-elevated)" strokeWidth={5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold tabular-nums">{score}</span>
    </div>
  );
}
