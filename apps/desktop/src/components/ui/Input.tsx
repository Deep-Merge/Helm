import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-8 rounded-sm border border-border bg-canvas px-2.5 text-[13px] text-fg select-text",
        "placeholder:text-fg-muted/60 focus:border-accent focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
