import { create } from "zustand";

export interface ProjectTab {
  id: string;
  title: string;
  url: string;
  /** Latest known status, so a tab stays right even after the project leaves the list. */
  status: string;
}

interface TabsStore {
  tabs: ProjectTab[];
  /** Open project tab, or null for the project list. */
  active: string | null;
  open: (tab: ProjectTab, background?: boolean) => void;
  close: (id: string) => void;
  activate: (id: string | null) => void;
  /** Ctrl+Tab / Ctrl+Shift+Tab: next or previous tab (newest first), the list counting as the first. */
  cycle: (step: 1 | -1) => void;
  setStatus: (id: string, status: string) => void;
}

export const useTabs = create<TabsStore>((set, get) => ({
  tabs: [],
  active: null,

  open: (tab, background = false) => {
    const { tabs } = get();
    // Newest first, like a stack: a new tab goes to the front, right after the project list.
    if (!tabs.some((t) => t.id === tab.id)) set({ tabs: [tab, ...tabs] });
    if (!background) set({ active: tab.id });
  },

  close: (id) => {
    const { tabs, active } = get();
    const i = tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    const rest = tabs.filter((t) => t.id !== id);
    // Closing the open tab shows the next newest one (its right neighbour), else the left one, else the list.
    const next = active === id ? (rest[i]?.id ?? rest[i - 1]?.id ?? null) : active;
    set({ tabs: rest, active: next });
  },

  activate: (active) => set({ active }),

  cycle: (step) => {
    const { tabs, active } = get();
    const order = [null, ...tabs.map((t) => t.id)];
    const i = order.indexOf(active);
    set({ active: order[(i + step + order.length) % order.length] ?? null });
  },

  setStatus: (id, status) => set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, status } : t)) }),
}));
