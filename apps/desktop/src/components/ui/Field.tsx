import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A labeled form control with optional help text. */
export function Field({ label, help, htmlFor, className, children }: {
  label: string;
  help?: ReactNode;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
      {help && <p className="text-[12px] text-fg-muted">{help}</p>}
    </div>
  );
}

/** Save button row with the last error or a saved confirmation. */
export function FormFooter({ error, saved, children }: { error: string | null; saved?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center justify-end gap-3 border-t border-border px-5 py-3">
      {error ? (
        <p className="mr-auto text-[12px] text-danger">{error}</p>
      ) : (
        saved && <p className="mr-auto text-[12px] text-active">Saved</p>
      )}
      {children}
    </div>
  );
}
