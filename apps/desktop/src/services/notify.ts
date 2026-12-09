import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { LiveProjects } from "@/types/project";

let allowed: boolean | null = null;

async function canNotify(): Promise<boolean> {
  if (allowed !== null) return allowed;
  allowed = (await isPermissionGranted()) || (await requestPermission()) === "granted";
  return allowed;
}

/** Windows notification for new matching projects, only while Helm isn't the active window. */
export async function notifyNewProjects(matching: LiveProjects["matching"]): Promise<void> {
  if (matching.length === 0 || document.hasFocus()) return;
  try {
    if (!(await canNotify())) return;
    const first = matching[0]!;
    const title = matching.length === 1 ? "New project" : `${matching.length} new projects`;
    const body =
      matching.length === 1
        ? [first.title, first.budget_text].filter(Boolean).join(" · ")
        : matching
            .slice(0, 3)
            .map((m) => m.title)
            .join("\n");
    sendNotification({ title, body });
  } catch {
    /* notifications are a convenience; never break the list */
  }
}
