import { cn } from "@/lib/utils";

/** A keyboard shortcut hint inside a button or label. */
export function Kbd({ children, className }: { children: string; className?: string }) {
  return (
    <kbd
      className={cn(
        "ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-current/25 px-1 font-sans text-[10px] font-medium opacity-70",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
