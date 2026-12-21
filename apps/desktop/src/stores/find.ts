import { postedAt } from "@/lib/format";
import { create } from "zustand";
import { errorMessage } from "@/services/api";
import { connectLive } from "@/services/live";
import { notifyNewProjects } from "@/services/notify";
import { getProject, listFind, loadSavedFilters, saveFilters, setProjectStatus } from "@/services/projects";
import { AUTO_WRITE_BURST, AUTO_WRITE_MAX_AGE_MS, AUTO_WRITE_MAX_TABS, useAutoWrite } from "@/stores/autoWrite";
import { useTabs } from "@/stores/tabs";
import { EMPTY_FILTERS, type FindFilters, type LiveStatus, type Pipeline, type Project } from "@/types/project";
import { useProposals } from "./proposals";

type Counts = Record<Pipeline, number>;
type Bucket = Exclude<Pipeline, "all">;

/** Which list bucket a status belongs to (same rule as the API's pipeline filter). */
export function bucketOf(status: string): Bucket {
  if (status === "new") return "new";
  if (status === "submitted" || status === "won" || status === "lost") return "submitted";
  return "seen";
}

const ZERO: Counts = { all: 0, new: 0, seen: 0, submitted: 0 };

const FILTERS_ON_KEY = "helm.find.filtersOn";

/** With the filter switched off only search and sort apply; the saved filter is kept. */
function effective(filters: FindFilters, on: boolean): FindFilters {
  return on ? filters : { ...EMPTY_FILTERS, q: filters.q, sort: filters.sort };
}

interface FindStore {
  filters: FindFilters;
  /** Apply the filter (true) or show every project (false). */
  filtersOn: boolean;
  setFiltersOn: (on: boolean) => void;
  pipeline: Pipeline;
  projects: Project[];
  counts: Counts;
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  selectedId: string | null;
  /** Projects that arrived live since they were last looked at (highlighted). */
  fresh: Set<string>;
  live: LiveStatus | null;
  liveConnected: boolean;

  init: () => void;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  setPipeline: (p: Pipeline) => void;
  applyFilters: (f: FindFilters) => Promise<void>;
  /** Moves the list cursor (keyboard highlight) without opening anything. */
  select: (id: string | null) => void;
  /** Opens a project in a tab (Ctrl+click: in the background) and marks it seen. */
  open: (id: string, background?: boolean) => void;
  setStatus: (id: string, status: "viewed" | "submitted" | "ignored") => Promise<void>;
}

let started = false;
/** Tabs auto-write opened (only these may be closed to make room). */
const autoOpened = new Set<string>();
let inFlight: Promise<void> | null = null;
let again = false;

export const useFind = create<FindStore>((set, get) => {
  /** Applies a status change to the list and counts locally, before any refetch. */
  const applyLocalStatus = (id: string, status: string) => {
    const { projects, counts } = get();
    const before = projects.find((p) => p.id === id);
    if (!before || before.status === status) return;
    const from = bucketOf(before.status);
    const to = bucketOf(status);
    const next = { ...counts };
    if (from !== to) {
      next[from] = Math.max(0, next[from] - 1);
      next[to] += 1;
    }
    set({ projects: projects.map((p) => (p.id === id ? { ...p, status } : p)), counts: next });
  };

  const fetchFirstPage = async () => {
    const { filters, filtersOn, pipeline, selectedId, projects: shown, page: loadedPages } = get();
    const res = await listFind(effective(filters, filtersOn), pipeline, 1);
    let projects = res.projects;
    // Keep what was already loaded below page 1 (new arrivals push items down).
    if (loadedPages > 1) {
      const ids = new Set(projects.map((p) => p.id));
      projects = [...projects, ...shown.filter((p) => !ids.has(p.id))];
    }
    // The open project stays in the list even after it leaves this bucket
    // (e.g. it was new and is now seen), so it doesn't vanish while being read.
    const open = selectedId ? shown.find((p) => p.id === selectedId) : undefined;
    if (open && !projects.some((p) => p.id === open.id)) {
      const at = shown.indexOf(open);
      projects = [...projects.slice(0, at), open, ...projects.slice(at)];
    }
    set({
      projects,
      counts: { ...ZERO, ...res.pipeline_counts },
      total: res.total,
      totalPages: res.total_pages,
      page: Math.max(1, loadedPages),
      error: null,
    });
  };

  const refresh = async (): Promise<void> => {
    if (inFlight) {
      again = true; // run once more after the current one, never drop a request
      return inFlight;
    }
    set({ loading: get().projects.length === 0 });
    inFlight = (async () => {
      try {
        do {
          again = false;
          await fetchFirstPage();
        } while (again);
      } catch (e) {
        set({ error: errorMessage(e) });
      } finally {
        set({ loading: false });
        inFlight = null;
      }
    })();
    return inFlight;
  };

  /**
   * Room for one more auto-written tab: at the limit, close the oldest tab auto-write opened
   * whose proposal is finished and that you're not looking at. Tabs you opened yourself are never closed.
   */
  const makeRoom = (): boolean => {
    const tabs = useTabs.getState();
    if (tabs.tabs.length < AUTO_WRITE_MAX_TABS) return true;
    const jobs = useProposals.getState().jobs;
    // Tabs are newest first, so the oldest is the last one that qualifies.
    const oldest = [...tabs.tabs].reverse().find((t) => autoOpened.has(t.id) && t.id !== tabs.active && jobs[t.id]?.status !== "writing");
    if (!oldest) return false;
    autoOpened.delete(oldest.id);
    tabs.close(oldest.id);
    return true;
  };

  /** Opens projects in background tabs and writes their proposals (the Ctrl+click flow, done for you). */
  const autoWrite = async (ids: string[]) => {
    // Open oldest first so the newest project ends up as the first tab.
    const posted = (id: string) => {
      const p = get().projects.find((x) => x.id === id);
      return p ? Date.parse(postedAt(p)) || 0 : 0;
    };
    for (const id of [...ids].sort((a, b) => posted(a) - posted(b))) {
      if (useTabs.getState().tabs.some((t) => t.id === id)) continue;
      if (!makeRoom()) return; // every tab is yours or still writing: leave the rest as New
      // From the list when it's there; otherwise (another page of the list, filters off) load it.
      let project = get().projects.find((p) => p.id === id);
      if (!project) {
        try {
          project = (await getProject(id)).project;
        } catch {
          continue; // the project may have been removed
        }
      }
      // The tab loads the project, which marks it seen; the list cursor stays where you are.
      if (project.status === "new") applyLocalStatus(id, "viewed");
      const status = project.status === "new" ? "viewed" : project.status;
      useTabs.getState().open({ id, title: project.title, url: project.url, status }, true);
      autoOpened.add(id);
      useProposals.getState().write(project, { reuse: true, auto: true });
    }
  };

  return {
    filters: EMPTY_FILTERS,
    filtersOn: localStorage.getItem(FILTERS_ON_KEY) !== "false",
    setFiltersOn: (filtersOn) => {
      if (filtersOn === get().filtersOn) return;
      localStorage.setItem(FILTERS_ON_KEY, String(filtersOn));
      set({ filtersOn, projects: [], page: 1, selectedId: null, loading: true });
      void refresh();
    },
    pipeline: "new",
    projects: [],
    counts: ZERO,
    total: 0,
    page: 1,
    totalPages: 1,
    loading: true,
    loadingMore: false,
    error: null,
    selectedId: null,
    fresh: new Set(),
    live: null,
    liveConnected: false,

    init: () => {
      if (started) return;
      started = true;
      // A tab you've looked at is yours: auto-write won't close it to make room.
      useTabs.subscribe((t) => {
        if (t.active) autoOpened.delete(t.active);
      });
      void (async () => {
        try {
          const saved = await loadSavedFilters();
          if (saved) set({ filters: saved.filters });
        } catch {
          /* first run: no saved filters yet */
        }
        await refresh();
      })();
      connectLive({
        onConnected: (liveConnected) => set({ liveConnected }),
        onStatus: (live) => set({ live }),
        onProjects: (p) => {
          if (p.matching.length > 0) {
            const fresh = new Set(get().fresh);
            for (const m of p.matching) fresh.add(m.id);
            set({ fresh });
            void notifyNewProjects(p.matching);
          }
          const done = refresh();
          // Auto-write: open each new matching project in a background tab and start its proposal.
          // Projects recovered after a gap only qualify if they're still fresh, so waking the PC
          // doesn't open a burst of tabs for hours-old work (they wait in New instead).
          const recent = p.matching.filter(
            (m) => !p.recovered || (m.posted_at != null && Date.now() - Date.parse(m.posted_at) < AUTO_WRITE_MAX_AGE_MS),
          );
          if (recent.length > 0 && useAutoWrite.getState().enabled) {
            void done.then(() => autoWrite(recent.slice(0, AUTO_WRITE_BURST).map((m) => m.id)));
          }
        },
      });
    },

    refresh,

    loadMore: async () => {
      const { page, totalPages, filters, filtersOn, pipeline, loadingMore } = get();
      if (loadingMore || page >= totalPages) return;
      set({ loadingMore: true });
      try {
        const res = await listFind(effective(filters, filtersOn), pipeline, page + 1);
        const ids = new Set(get().projects.map((p) => p.id));
        set({
          projects: [...get().projects, ...res.projects.filter((p) => !ids.has(p.id))],
          page: page + 1,
          totalPages: res.total_pages,
          error: null,
        });
      } catch (e) {
        set({ error: errorMessage(e) });
      } finally {
        set({ loadingMore: false });
      }
    },

    setPipeline: (pipeline) => {
      if (pipeline === get().pipeline) return;
      set({ pipeline, projects: [], page: 1, selectedId: null, loading: true });
      void refresh();
    },

    applyFilters: async (filters) => {
      set({ filters, projects: [], page: 1, selectedId: null, loading: true });
      await Promise.all([refresh(), saveFilters(filters).catch(() => undefined)]);
    },

    select: (id) => set({ selectedId: id }),

    open: (id, background = false) => {
      const project = get().projects.find((p) => p.id === id);
      if (!project) return;
      set({ selectedId: id });
      if (get().fresh.has(id)) {
        const fresh = new Set(get().fresh);
        fresh.delete(id);
        set({ fresh });
      }
      // The tab loads the project, which marks a new one seen on the server.
      if (project.status === "new") applyLocalStatus(id, "viewed");
      const status = project.status === "new" ? "viewed" : project.status;
      useTabs.getState().open({ id, title: project.title, url: project.url, status }, background);
      // Ctrl+click: have the proposal ready by the time the tab is opened.
      if (background) useProposals.getState().write(project, { reuse: true, auto: true });
    },

    setStatus: async (id, status) => {
      const tabs = useTabs.getState();
      const previous = get().projects.find((p) => p.id === id)?.status ?? tabs.tabs.find((t) => t.id === id)?.status;
      applyLocalStatus(id, status);
      tabs.setStatus(id, status);
      try {
        const { project } = await setProjectStatus(id, status);
        set({ projects: get().projects.map((p) => (p.id === id ? { ...p, ...project } : p)) });
      } catch (e) {
        if (previous) {
          applyLocalStatus(id, previous);
          tabs.setStatus(id, previous);
        }
        throw e;
      }
    },
  };
});
