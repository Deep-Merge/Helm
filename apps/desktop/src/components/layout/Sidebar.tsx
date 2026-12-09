import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router";
import { NAV, type NavItem } from "@/app/routes";
import { StatusDot, type Status } from "@/components/ui/StatusDot";
import { cn } from "@/lib/utils";
import { useApi } from "@/stores/api";
import { useFind } from "@/stores/find";

const COLLAPSED_KEY = "helm.sidebarCollapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      /* per-window convenience only */
    }
  };

  const workspace = NAV.filter((n) => n.group === "workspace");
  const system = NAV.filter((n) => n.group === "system");

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-(--duration-base) ease-(--ease-standard)",
        collapsed ? "w-[60px]" : "w-[232px]",
      )}
    >
      {/* Wordmark row doubles as a drag region, continuing the title bar. */}
      <div data-tauri-drag-region className="flex h-14 items-center justify-between px-4">
        {!collapsed && (
          <span data-tauri-drag-region className="text-[17px] font-semibold tracking-tight">
            helm<span className="text-accent">.</span>
          </span>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex size-7 items-center justify-center rounded-sm text-fg-muted hover:bg-elevated hover:text-fg [&_svg]:size-4"
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </div>

      <nav className="flex flex-1 flex-col overflow-y-auto px-2.5 py-2">
        {!collapsed && (
          <div className="mb-1.5 px-2.5 text-[11px] font-medium tracking-[0.08em] text-fg-muted/70 uppercase">
            Workspace
          </div>
        )}
        <ul className="flex flex-col gap-0.5">
          {workspace.map((item) => (
            <NavEntry key={item.path} item={item} collapsed={collapsed} />
          ))}
        </ul>
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-border px-2.5 py-2.5">
        <ul>
          {system.map((item) => (
            <NavEntry key={item.path} item={item} collapsed={collapsed} />
          ))}
        </ul>
        <ApiIndicator collapsed={collapsed} />
      </div>
    </aside>
  );
}

function NavEntry({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const index = NAV.indexOf(item) + 1;
  // Find projects shows how many new projects haven't been opened yet.
  const unread = useFind((s) => (item.path === "/" ? s.counts.new : 0));
  return (
    <li>
      <NavLink
        to={item.path}
        end={item.path === "/"}
        title={collapsed ? `${item.label}  (Ctrl+${index})` : `Ctrl+${index}`}
        className={({ isActive }) =>
          cn(
            "flex h-8 items-center gap-2.5 rounded-sm px-2.5 text-[13px] transition-colors duration-(--duration-fast)",
            "[&_svg]:size-4 [&_svg]:shrink-0",
            collapsed && "justify-center px-0",
            isActive ? "bg-elevated text-fg" : "text-fg-muted hover:bg-elevated/60 hover:text-fg",
          )
        }
      >
        <span className="relative flex">
          <item.icon strokeWidth={1.75} />
          {collapsed && unread > 0 && <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-accent" />}
        </span>
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {!collapsed && unread > 0 && (
          <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 font-medium text-canvas tabular-nums">
            {unread > 999 ? "999+" : unread}
          </span>
        )}
      </NavLink>
    </li>
  );
}

function ApiIndicator({ collapsed }: { collapsed: boolean }) {
  const status = useApi((s) => s.status);
  const state = status?.state ?? "starting";
  const dot: Status = state === "ready" ? "ok" : state === "down" ? "error" : "warn";
  const label = state === "ready" ? "Connected" : state === "down" ? "API stopped" : "Starting…";
  return (
    <NavLink
      to="/settings"
      title={status?.message ?? label}
      className={cn(
        "mt-1 flex h-7 items-center gap-2 rounded-sm px-2.5 text-[12px] text-fg-muted hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      <StatusDot status={dot} />
      {!collapsed && label}
    </NavLink>
  );
}
