import { create } from "zustand";

/** Auto-write: open new matching projects in background tabs and write their proposals. Kept on this PC. */
const KEY = "helm.autowrite";

/** At most this many projects are auto-opened from one live check, so a burst can't flood the tabs. */
export const AUTO_WRITE_BURST = 8;

/** Auto-write never lets the project tabs grow past this; its own oldest finished tabs make room. */
export const AUTO_WRITE_MAX_TABS = 15;

/** Projects recovered after a gap (sleep, offline) are auto-written only if posted this recently. */
export const AUTO_WRITE_MAX_AGE_MS = 30 * 60_000;

interface AutoWriteStore {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useAutoWrite = create<AutoWriteStore>((set) => ({
  enabled: localStorage.getItem(KEY) === "true",
  setEnabled: (enabled) => {
    localStorage.setItem(KEY, String(enabled));
    set({ enabled });
  },
}));
