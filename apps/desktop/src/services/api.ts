import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type ApiState = "starting" | "ready" | "down";

export interface ApiStatus {
  state: ApiState;
  baseUrl: string;
  token: string;
  message: string | null;
  restarts: number;
  logPath: string;
}

/** Current API process status from the native side. */
export function getApiStatus(): Promise<ApiStatus> {
  return invoke<ApiStatus>("api_status");
}

/** Called on every API state change; resolves to an unsubscribe. */
export function onApiStatus(handler: (s: ApiStatus) => void) {
  return listen<ApiStatus>("api:status", (e) => handler(e.payload));
}

/** Opens the folder holding api.log in Explorer. */
export function openLogDir(): Promise<void> {
  return invoke<void>("open_log_dir");
}

/** An API error in the user's terms, with the HTTP status when there was one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

let connection: Promise<ApiStatus> | null = null;

/** Resolves once the API is ready (waits through startup and restarts). */
function ready(): Promise<ApiStatus> {
  connection ??= new Promise<ApiStatus>((resolve) => {
    const check = (s: ApiStatus) => {
      if (s.state === "ready") {
        resolve(s);
        return true;
      }
      return false;
    };
    void getApiStatus().then((s) => {
      if (check(s)) return;
      const unlisten = onApiStatus((next) => {
        if (check(next)) void unlisten.then((fn) => fn());
      });
    });
  }).finally(() => {
    // Re-check on the next call: the API may restart on another attempt.
    setTimeout(() => (connection = null), 0);
  });
  return connection;
}

/** Calls the Helm API as the desktop user. Paths are API paths, e.g. `/projects`. */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { baseUrl, token } = await ready();
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...rest,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError("Can't reach the Helm API. It may be restarting — try again in a moment.");
  }
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Readable message for anything thrown. */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
