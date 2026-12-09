import { motion } from "motion/react";
import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { NAV } from "@/app/routes";
import { cn } from "@/lib/utils";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";

/** Split-view pages: full width and height, scrolling inside their own panes. */
const FULL = new Set(["/", "/submitted"]);

export function AppShell() {
  const location = useLocation();
  useNavShortcuts();

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TitleBar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className={cn(FULL.has(location.pathname) ? "h-full" : "mx-auto w-full max-w-[920px] px-10 pt-4 pb-16")}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}

/** Ctrl+1…4 jumps to the matching sidebar entry; Ctrl+, opens Settings. */
function useNavShortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      if (e.key === ",") {
        e.preventDefault();
        void navigate("/settings");
        return;
      }
      const item = NAV[Number(e.key) - 1];
      if (/^[1-9]$/.test(e.key) && item) {
        e.preventDefault();
        void navigate(item.path);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}
