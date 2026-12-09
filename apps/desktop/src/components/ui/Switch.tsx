import { cn } from "@/lib/utils";

export function Switch({ checked, onCheckedChange, disabled, ...aria }: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-colors duration-(--duration-fast)",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "border-accent bg-accent" : "border-border bg-elevated",
      )}
      {...aria}
    >
      <span
        className={cn(
          "size-3 rounded-full bg-fg transition-transform duration-(--duration-fast)",
          checked ? "translate-x-[15px] bg-canvas" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}
