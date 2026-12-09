import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full resize-y rounded-sm border border-border bg-canvas px-2.5 py-2 text-[13px] leading-relaxed text-fg select-text",
        "placeholder:text-fg-muted/60 focus:border-accent focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
