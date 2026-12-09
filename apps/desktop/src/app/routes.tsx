import { BarChart3, Search, Send, Settings, type LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import { AnalyticsPage } from "@/features/analytics/AnalyticsPage";
import { FindPage } from "@/features/find/FindPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { SubmittedPage } from "@/features/submitted/SubmittedPage";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  page: ComponentType;
  group: "workspace" | "system";
}

/** Single source of truth for pages, sidebar entries and Ctrl+1…4 shortcuts (in order). */
export const NAV: NavItem[] = [
  { path: "/", label: "Find projects", icon: Search, page: FindPage, group: "workspace" },
  { path: "/submitted", label: "Submitted", icon: Send, page: SubmittedPage, group: "workspace" },
  { path: "/analytics", label: "Analytics", icon: BarChart3, page: AnalyticsPage, group: "workspace" },
  { path: "/settings", label: "Settings", icon: Settings, page: SettingsPage, group: "system" },
];
