import { create } from "zustand";

/** Dark, light, or follow Windows. Kept on this PC. */
export type ThemeChoice = "dark" | "light" | "system";

const KEY = "helm.theme";
const media = window.matchMedia("(prefers-color-scheme: light)");

function load(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === "dark" || v === "system" ? v : "light";
}

/** Puts the class on <html> that switches the color tokens. */
function apply(choice: ThemeChoice) {
  const light = choice === "light" || (choice === "system" && media.matches);
  document.documentElement.classList.toggle("light", light);
}

interface ThemeStore {
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
}

export const useTheme = create<ThemeStore>((set) => ({
  choice: load(),
  setChoice: (choice) => {
    localStorage.setItem(KEY, choice);
    apply(choice);
    set({ choice });
  },
}));

/** Call once before the first render so the app never flashes the wrong theme. */
export function initTheme() {
  apply(load());
  media.addEventListener("change", () => apply(useTheme.getState().choice));
  // Another Helm window (the overlay) changed it.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    const choice = load();
    apply(choice);
    useTheme.setState({ choice });
  });
}
