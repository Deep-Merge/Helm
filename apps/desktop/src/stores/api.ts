import { create } from "zustand";
import { getApiStatus, onApiStatus, type ApiStatus } from "@/services/api";

interface ApiStore {
  status: ApiStatus | null;
  init: () => void;
}

let started = false;

/** API process status, shared by the sidebar indicator and Settings. */
export const useApi = create<ApiStore>((set) => ({
  status: null,
  init: () => {
    if (started) return;
    started = true;
    void onApiStatus((status) => set({ status }));
    void getApiStatus().then((status) => set({ status }));
  },
}));
