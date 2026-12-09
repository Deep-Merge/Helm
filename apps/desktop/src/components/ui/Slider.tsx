import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "value"> {
  value: number;
  onValueChange: (value: number) => void;
}

/** Native range input styled with design tokens; keyboard accessible by default. */
export function Slider({ value, onValueChange, min = 0, max = 1, step = 0.01, className, ...props }: SliderProps) {
  const pct = ((value - Number(min)) / (Number(max) - Number(min))) * 100;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onValueChange(Number(e.target.value))}
      style={{ background: `linear-gradient(to right, var(--color-accent) ${pct}%, var(--color-elevated) ${pct}%)` }}
      className={cn(
        "h-1.5 w-44 cursor-pointer appearance-none rounded-full",
        "[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full",
        "[&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-border [&::-webkit-slider-thumb]:bg-fg",
        className,
      )}
      {...props}
    />
  );
}
