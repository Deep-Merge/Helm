import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { currentWindow } from "@/services/windows";

/**
 * Custom title bar for the frameless main window.
 * The whole bar is a drag region (double-click maximizes); the buttons are not.
 */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const sync = () => void currentWindow.isMaximized().then(setMaximized);
    sync();
    const unlisten = currentWindow.onResized(sync);
    return () => void unlisten.then((fn) => fn());
  }, []);

  return (
    <div data-tauri-drag-region className="flex h-9 shrink-0 items-stretch justify-end">
      <WindowButton label="Minimize" onClick={currentWindow.minimize}>
        <Minus />
      </WindowButton>
      <WindowButton label={maximized ? "Restore" : "Maximize"} onClick={currentWindow.toggleMaximize}>
        {maximized ? <Copy className="-scale-x-100" /> : <Square />}
      </WindowButton>
      <WindowButton label="Close" onClick={currentWindow.close} danger>
        <X />
      </WindowButton>
    </div>
  );
}

function WindowButton({ label, onClick, danger, children }: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex w-11 items-center justify-center text-fg-muted transition-colors duration-(--duration-fast)",
        "[&_svg]:size-3.5 [&_svg]:stroke-[1.5]",
        danger ? "hover:bg-close hover:text-white" : "hover:bg-elevated hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
