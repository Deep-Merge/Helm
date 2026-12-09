import { create } from "zustand";

const KEY = "helm.profile.name";

/** The user's own name, kept on this PC. Used to spot their posts on clarification boards. */
interface ProfileStore {
  name: string;
  setName: (name: string) => void;
}

export const useProfile = create<ProfileStore>((set) => ({
  name: localStorage.getItem(KEY) ?? "",
  setName: (name) => {
    const v = name.trim();
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
    set({ name: v });
  },
}));
