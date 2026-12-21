import type { Suggestion } from "@/components/ui/TagInput";
import { api } from "@/services/api";
import type { Bid, FindFilters, FindPage, Pipeline, Project, ProjectDetails } from "@/types/project";

export const PAGE_SIZE = 40;

function num(value: string): string | null {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) && n > 0 ? String(n) : null;
}

function findQuery(filters: FindFilters, pipeline: Pipeline, page: number): string {
  const p = new URLSearchParams({ local_only: "true", page: String(page), list_limit: String(PAGE_SIZE) });
  const set = (key: string, value: string | null | undefined) => {
    if (value) p.set(key, value);
  };
  set("q", filters.q.trim() || null);
  set("skills", filters.skills.join(",") || null);
  set("exclude_countries", filters.excludeCountries.join(",") || null);
  set("budget_type", filters.budgetType !== "any" ? filters.budgetType : null);
  set("min_budget", num(filters.minBudget));
  set("max_budget", num(filters.maxBudget));
  set("min_hourly", num(filters.minHourly));
  set("max_hourly", num(filters.maxHourly));
  set("days", filters.days || null);
  set("sort", filters.sort !== "newest" ? filters.sort : null);
  set("pipeline", pipeline !== "all" ? pipeline : null);
  return p.toString();
}

/** One page of saved projects with the bucket counts (never calls Freelancer). */
export function listFind(filters: FindFilters, pipeline: Pipeline, page: number): Promise<FindPage> {
  return api<FindPage>(`/projects/discover?${findQuery(filters, pipeline, page)}`, { method: "POST" });
}

/** Project with its bids. Opening a "new" project marks it seen on the server. */
export function getProject(id: string): Promise<{ project: Project; bids: Bid[] }> {
  return api(`/projects/${id}`);
}

/** Current details straight from Freelancer (also refreshes the bid count). */
export function getProjectLive(
  id: string,
): Promise<{ project: Project; details: ProjectDetails | null; details_error?: string }> {
  return api(`/projects/${id}/live`);
}

export function setProjectStatus(id: string, status: "viewed" | "submitted" | "ignored"): Promise<{ project: Project }> {
  return api(`/projects/${id}/status`, { method: "PATCH", json: { status } });
}

export interface GeneratedBid {
  /** `null` for a score-only result: no bid was written. */
  bid_id: string | null;
  proposal: string;
  bid_amount: number | null;
  delivery_days: number | null;
  questions: string[];
  model_used?: string | null;
  /** The project already had a proposal and it was returned instead of writing a new one. */
  reused?: boolean;
  portfolio_used?: string | null;
  fit_score?: number | null;
  fit_summary?: string | null;
  fit_strengths?: string[];
  risk_notes?: string | null;
  /** Only the fit was scored (Settings → AI writer → Fit score only). */
  score_only?: boolean;
}

export function generateBid(
  project: Project,
  { signal, reuseLatest = false, scoreOnly = false }: { signal?: AbortSignal; reuseLatest?: boolean; scoreOnly?: boolean } = {},
): Promise<GeneratedBid> {
  return api("/bids/generate", {
    method: "POST",
    signal,
    json: {
      reuse_latest: reuseLatest,
      score_only: scoreOnly,
      project_id: project.id,
      freelancer_project_id: project.freelancer_project_id,
      url: project.url,
      title: project.title,
      description: project.description,
      budget_text: project.budget_text,
      budget_type: project.budget_type ?? "unknown",
      skills: project.skills,
    },
  });
}

export function updateBid(id: string, patch: { proposal_text?: string; bid_amount?: number; delivery_days?: number }) {
  return api<{ bid: Bid }>(`/bids/${id}`, { method: "PATCH", json: patch });
}

// ---- Filters. The Find page's current filters live on the server as the
// ---- "Desktop" preset, so the live checker knows which new projects deserve a
// ---- notification. Other saved presets (from the old dashboard or "Save as")
// ---- can be loaded into the Find page.

const CURRENT = "Desktop";

interface SavedFilter {
  id: string;
  name: string;
  q?: string | null;
  countries?: string[];
  skills?: string[];
  min_budget?: number | null;
  max_budget?: number | null;
  min_hourly?: number | null;
  max_hourly?: number | null;
  budget_type?: "fixed" | "hourly" | "any";
  days?: number | null;
}

export interface Preset {
  id: string;
  name: string;
  filters: FindFilters;
}

const toStr = (n: number | null | undefined) => (n ? String(n) : "");
const toNum = (s: string) => (num(s) ? Number(s) : null);

function fromSaved(f: SavedFilter): FindFilters {
  const days = String(f.days ?? "");
  return {
    q: f.q ?? "",
    skills: f.skills ?? [],
    excludeCountries: f.countries ?? [],
    budgetType: f.budget_type ?? "any",
    minBudget: toStr(f.min_budget),
    maxBudget: toStr(f.max_budget),
    minHourly: toStr(f.min_hourly),
    maxHourly: toStr(f.max_hourly),
    days: (["1", "3", "7", "30"].includes(days) ? days : "") as FindFilters["days"],
    sort: "newest",
  };
}

function toSaved(name: string, f: FindFilters) {
  return {
    name,
    q: f.q.trim() || null,
    countries: f.excludeCountries,
    skills: f.skills,
    min_budget: toNum(f.minBudget),
    max_budget: toNum(f.maxBudget),
    min_hourly: toNum(f.minHourly),
    max_hourly: toNum(f.maxHourly),
    budget_type: f.budgetType,
    days: f.days ? Number(f.days) : null,
  };
}

async function listSaved(): Promise<SavedFilter[]> {
  return (await api<{ filters: SavedFilter[] }>("/filters")).filters;
}

/** Presets saved in the account (everything except the Find page's current filters). */
export async function listPresets(): Promise<Preset[]> {
  return (await listSaved())
    .filter((f) => f.name !== CURRENT)
    .map((f) => ({ id: f.id, name: f.name, filters: fromSaved(f) }));
}

/**
 * The Find page's filters. On first use there are none yet, so the account's
 * most recent saved preset is imported (and becomes the current filters).
 */
export async function loadSavedFilters(): Promise<{ filters: FindFilters; importedFrom?: string } | null> {
  const saved = await listSaved();
  const current = saved.find((f) => f.name === CURRENT);
  if (current) return { filters: fromSaved(current) };
  const preset = saved.at(-1);
  if (!preset) return null;
  const filters = fromSaved(preset);
  await saveFilters(filters);
  return { filters, importedFrom: preset.name };
}

/** Replaces a named preset (create, or overwrite one with the same name). */
async function replacePreset(name: string, f: FindFilters): Promise<void> {
  // Replace rather than PATCH: the update endpoint ignores nulls, so a cleared field would stick.
  const saved = await listSaved();
  await api("/filters", { method: "POST", json: toSaved(name, f) });
  for (const old of saved.filter((x) => x.name === name)) {
    await api(`/filters/${old.id}`, { method: "DELETE" });
  }
}

export function saveFilters(f: FindFilters): Promise<void> {
  return replacePreset(CURRENT, f);
}

export function savePreset(name: string, f: FindFilters): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed || trimmed === CURRENT) throw new Error("Choose another name.");
  return replacePreset(trimmed, f);
}

export async function deletePreset(id: string): Promise<void> {
  await api(`/filters/${id}`, { method: "DELETE" });
}

/** Moves every project in the New tab to Seen. */
export function markAllSeen(): Promise<{ moved: number }> {
  return api("/projects/mark-all-seen", { method: "POST" });
}

// ---- Suggestions for the skill and country fields ----------------------------


let skillCache: Promise<Suggestion[]> | null = null;
let countryCache: Promise<Suggestion[]> | null = null;

/** Every skill seen on stored projects, with how many projects had it. */
export function skillSuggestions(): Promise<Suggestion[]> {
  skillCache ??= api<{ skills: { skill: string; count: number }[] }>("/projects/skills")
    .then((r) => r.skills.map((s) => ({ value: s.skill, count: s.count })))
    .catch((e) => {
      skillCache = null;
      throw e;
    });
  return skillCache;
}

/** Region codes that aren't countries. */
const NOT_COUNTRIES = new Set(["AC", "CP", "CQ", "DG", "EA", "IC", "TA", "EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "AA", "QM", "QN", "QP", "QQ", "QR", "QS", "QT", "QU", "QV", "QW", "QX", "QY", "QZ"]);

function worldCountries(): string[] {
  const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });
  const out = new Set<string>();
  const A = "A".charCodeAt(0);
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i, A + j);
      if (NOT_COUNTRIES.has(code)) continue;
      const name = names.of(code);
      if (name && name !== code) out.add(name);
    }
  }
  return [...out];
}

/** Countries clients come from (with project counts), plus every other country by name. */
export function countrySuggestions(): Promise<Suggestion[]> {
  countryCache ??= api<{ countries: { country: string; count: number }[] }>("/projects/countries")
    .then((r) => {
      const seen = new Map(r.countries.map((c) => [c.country.toLowerCase(), c] as const));
      const list: Suggestion[] = r.countries.map((c) => ({ value: c.country, count: c.count }));
      for (const name of worldCountries()) if (!seen.has(name.toLowerCase())) list.push({ value: name });
      return list;
    })
    .catch((e) => {
      countryCache = null;
      throw e;
    });
  return countryCache;
}

/** Saves new settings into an existing preset (keeps its name). */
export function updatePreset(name: string, f: FindFilters): Promise<void> {
  return replacePreset(name, f);
}

/** Gives a preset a new name, keeping its settings. */
export async function renamePreset(preset: Preset, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed || trimmed === CURRENT) throw new Error("Choose another name.");
  if (trimmed === preset.name) return;
  const saved = await listSaved();
  if (saved.some((s) => s.name === trimmed)) throw new Error(`There's already a preset called "${trimmed}".`);
  await api("/filters", { method: "POST", json: toSaved(trimmed, preset.filters) });
  await api(`/filters/${preset.id}`, { method: "DELETE" });
}
