import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Country flag from Freelancer's CDN (Windows has no flag emoji).
 * Renders nothing for an unknown code or if the image fails to load.
 */
export function Flag({ code, className }: { code: string | null | undefined; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!code || !/^[A-Za-z]{2}$/.test(code) || failed) return null;
  return (
    <img
      src={`https://cdn5.f-cdn.com/img/flags/png/${code.toLowerCase()}.png`}
      alt=""
      aria-hidden
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("inline-block h-[11px] w-auto shrink-0 rounded-[2px]", className)}
    />
  );
}
