import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";

/** Controls for the window this code runs in (custom title bar). */
export const currentWindow = {
  minimize: () => getCurrentWindow().minimize(),
  toggleMaximize: () => getCurrentWindow().toggleMaximize(),
  close: () => getCurrentWindow().close(),
  isMaximized: () => getCurrentWindow().isMaximized(),
  onResized: (handler: () => void) => getCurrentWindow().onResized(handler),
};

/** Opens a link (e.g. a Freelancer project) in the default browser. */
export function openExternal(url: string): Promise<void> {
  return openUrl(url);
}
