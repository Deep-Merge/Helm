import { Check, Loader2, Pencil, RotateCcw, Save, Trash2, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { type Suggestion, TagInput } from "@/components/ui/TagInput";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import {
  countrySuggestions,
  deletePreset,
  listPresets,
  type Preset,
  renamePreset,
  savePreset,
  skillSuggestions,
  updatePreset,
} from "@/services/projects";
import { EMPTY_FILTERS, type FindFilters } from "@/types/project";

const same = (a: FindFilters, b: FindFilters) => JSON.stringify({ ...a, sort: "" }) === JSON.stringify({ ...b, sort: "" });

/** Edits a copy of the filters; nothing changes until Apply. */
export function FilterPanel({ value, onApply, onClose }: {
  value: FindFilters;
  onApply: (f: FindFilters) => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<FindFilters>(value);
  const set = <K extends keyof FindFilters>(key: K, v: FindFilters[K]) => setF((prev) => ({ ...prev, [key]: v }));
  const [skills, setSkills] = useState<Suggestion[]>([]);
  const [countries, setCountries] = useState<Suggestion[]>([]);

  // Presets live here so saving, updating and renaming show up straight away.
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);
  /** Name of the preset the form was loaded from (names stay stable; ids change on save). */
  const [loaded, setLoaded] = useState<string | null>(null);

  const reloadPresets = useCallback(async () => {
    try {
      const list = await listPresets();
      setPresets(list);
      return list;
    } catch (e) {
      setPresetError(errorMessage(e));
      return null;
    }
  }, []);

  useEffect(() => {
    void reloadPresets().then((list) => {
      // If the current filters are exactly a preset, treat that preset as loaded.
      const match = list?.find((p) => same(p.filters, value));
      if (match) setLoaded(match.name);
    });
    skillSuggestions().then(setSkills).catch(() => undefined);
    countrySuggestions().then(setCountries).catch(() => undefined);
  }, [reloadPresets, value]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pt-1 pb-4">
        <Presets
          presets={presets}
          error={presetError}
          setError={setPresetError}
          current={f}
          loaded={loaded}
          onLoad={(p) => {
            setF({ ...p.filters, sort: f.sort });
            setLoaded(p.name);
          }}
          reload={reloadPresets}
          setLoaded={setLoaded}
        />

        <Field label={`Skills${f.skills.length ? ` (${f.skills.length})` : ""}`} help="Show projects with any of these skills. Start typing to pick from known skills.">
          <TagInput
            label="Skills"
            value={f.skills}
            onChange={(v) => set("skills", v)}
            placeholder="e.g. React, Python"
            className="max-h-44 overflow-y-auto"
            suggestions={skills}
            unit="projects"
          />
        </Field>

        <Field label="Hide countries" help="Projects from these client countries are hidden.">
          <TagInput
            label="Hide countries"
            value={f.excludeCountries}
            onChange={(v) => set("excludeCountries", v)}
            placeholder="e.g. India"
            suggestions={countries}
            unit="projects"
          />
        </Field>

        <Field label="Project type">
          <Segmented
            label="Project type"
            value={f.budgetType}
            onChange={(v) => set("budgetType", v)}
            options={[
              { value: "any", label: "Any" },
              { value: "fixed", label: "Fixed price" },
              { value: "hourly", label: "Hourly" },
            ]}
          />
        </Field>

        {f.budgetType !== "hourly" && (
          <Field label="Fixed budget (USD)" help="Matches the project's budget range.">
            <div className="flex items-center gap-2">
              <Input inputMode="numeric" placeholder="Min" value={f.minBudget} onChange={(e) => set("minBudget", e.target.value)} className="w-full" />
              <span className="text-fg-muted">–</span>
              <Input inputMode="numeric" placeholder="Max" value={f.maxBudget} onChange={(e) => set("maxBudget", e.target.value)} className="w-full" />
            </div>
          </Field>
        )}

        {f.budgetType !== "fixed" && (
          <Field label="Hourly rate (USD)">
            <div className="flex items-center gap-2">
              <Input inputMode="numeric" placeholder="Min" value={f.minHourly} onChange={(e) => set("minHourly", e.target.value)} className="w-full" />
              <span className="text-fg-muted">–</span>
              <Input inputMode="numeric" placeholder="Max" value={f.maxHourly} onChange={(e) => set("maxHourly", e.target.value)} className="w-full" />
            </div>
          </Field>
        )}

        <Field label="Posted within">
          <Select
            aria-label="Posted within"
            value={f.days || "any"}
            onValueChange={(v) => set("days", v === "any" ? "" : v)}
            options={[
              { value: "any", label: "Any time" },
              { value: "1", label: "Last 24 hours" },
              { value: "3", label: "Last 3 days" },
              { value: "7", label: "Last 7 days" },
              { value: "30", label: "Last 30 days" },
            ]}
          />
        </Field>

        <SaveAs
          filters={f}
          onSaved={async (name) => {
            await reloadPresets();
            setLoaded(name);
          }}
        />

        <p className="text-[12px] text-fg-muted">
          You get a Windows notification for new projects that match these filters while Helm is in the background.
        </p>
      </div>

      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setF({ ...EMPTY_FILTERS, sort: f.sort });
            setLoaded(null);
          }}
        >
          Clear all
        </Button>
        <div className="ml-auto flex gap-2">
          <Button size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" onClick={() => onApply(f)}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Filters saved in the account. Click one to load it. When you change a loaded preset,
 * it offers "Update" (save the changes into it) and "Revert". Each preset can be renamed or deleted.
 */
function Presets({ presets, error, setError, current, loaded, onLoad, reload, setLoaded }: {
  presets: Preset[] | null;
  error: string | null;
  setError: (e: string | null) => void;
  current: FindFilters;
  loaded: string | null;
  onLoad: (p: Preset) => void;
  reload: () => Promise<Preset[] | null>;
  setLoaded: (name: string | null) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  if (!presets || (presets.length === 0 && !error)) return null;

  const run = async (id: string, job: () => Promise<void>, after?: () => void) => {
    setBusy(id);
    setError(null);
    try {
      await job();
      await reload();
      after?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const update = (p: Preset) =>
    void run(p.id, () => updatePreset(p.name, current), () => {
      setFlash(p.name);
      window.setTimeout(() => setFlash((x) => (x === p.name ? null : x)), 1800);
    });

  const rename = (p: Preset) => {
    const name = renaming?.name.trim() ?? "";
    if (!name || name === p.name) {
      setRenaming(null);
      return;
    }
    void run(p.id, () => renamePreset(p, name), () => {
      setRenaming(null);
      if (loaded === p.name) setLoaded(name);
    });
  };

  return (
    <Field label="Saved filters" help={error ?? "Click one to load it. Change it and press Update to save the changes into it."}>
      <ul className="flex flex-col gap-1.5">
        {presets.map((p) => {
          const matches = same(p.filters, current);
          const edited = loaded === p.name && !matches;
          const isBusy = busy === p.id;

          if (renaming?.id === p.id) {
            return (
              <li key={p.id} className="flex items-center gap-1">
                <Input
                  autoFocus
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: p.id, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") rename(p);
                    else if (e.key === "Escape") {
                      e.stopPropagation();
                      setRenaming(null);
                    }
                  }}
                  aria-label={`New name for ${p.name}`}
                  className="h-8 flex-1"
                />
                <Button size="icon" variant="ghost" onClick={() => rename(p)} disabled={isBusy} aria-label="Save name" title="Save name">
                  {isBusy ? <Loader2 className="animate-spin" /> : <Check />}
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setRenaming(null)} aria-label="Cancel rename" title="Cancel">
                  <X />
                </Button>
              </li>
            );
          }

          return (
            <li
              key={p.id}
              className={cn(
                "group rounded-sm border transition-colors duration-(--duration-fast)",
                matches ? "border-accent/60 bg-accent/10" : edited ? "border-warning/50 bg-warning/[0.06]" : "border-border",
              )}
            >
              <div className="flex items-center gap-1 pr-1">
                <button
                  type="button"
                  onClick={() => onLoad(p)}
                  className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-2.5 text-left text-[13px] hover:bg-elevated/60"
                  title="Load these filters"
                >
                  {matches && <Check className="size-3.5 shrink-0 text-accent" />}
                  <span className="truncate font-medium">{p.name}</span>
                  {flash === p.name ? (
                    <span className="ml-auto shrink-0 text-[11px] text-active">Updated</span>
                  ) : edited ? (
                    <span className="ml-auto shrink-0 text-[11px] text-warning">Edited</span>
                  ) : (
                    <span className="ml-auto shrink-0 truncate text-[11px] text-fg-muted">{summary(p.filters)}</span>
                  )}
                </button>
                {confirmDelete === p.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                      Keep
                    </Button>
                    <Button
                      size="sm"
                      className="text-danger"
                      onClick={() => {
                        setConfirmDelete(null);
                        void run(p.id, () => deletePreset(p.id), () => loaded === p.name && setLoaded(null));
                      }}
                    >
                      Delete
                    </Button>
                  </>
                ) : (
                  <div className={cn("flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100", isBusy && "opacity-100")}>
                    {isBusy ? (
                      <Loader2 className="mx-2 size-3.5 animate-spin text-fg-muted" />
                    ) : (
                      <>
                        <IconButton label={`Rename ${p.name}`} onClick={() => setRenaming({ id: p.id, name: p.name })}>
                          <Pencil />
                        </IconButton>
                        {!matches && (
                          <IconButton label={`Save the current settings into ${p.name}`} onClick={() => update(p)}>
                            <Save />
                          </IconButton>
                        )}
                        <IconButton label={`Delete ${p.name}`} onClick={() => setConfirmDelete(p.id)}>
                          <Trash2 />
                        </IconButton>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* A loaded preset that was changed: save the changes into it, or go back. */}
              {edited && !isBusy && (
                <div className="flex items-center gap-2 border-t border-warning/25 px-2.5 py-1.5">
                  <span className="flex-1 text-[11.5px] text-fg-muted">You changed this preset's settings.</span>
                  <Button size="sm" variant="ghost" onClick={() => onLoad(p)} title="Undo the changes">
                    <RotateCcw />
                    Revert
                  </Button>
                  <Button size="sm" variant="accent" onClick={() => update(p)} title={`Save the changes into ${p.name}`}>
                    <Save />
                    Update
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Field>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-7 items-center justify-center rounded-sm text-fg-muted hover:bg-elevated hover:text-fg [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

function summary(f: FindFilters): string {
  const parts: string[] = [];
  if (f.skills.length) parts.push(`${f.skills.length} skills`);
  if (f.excludeCountries.length) parts.push(`${f.excludeCountries.length} hidden`);
  if (f.budgetType !== "any") parts.push(f.budgetType);
  return parts.join(" · ") || "No limits";
}

/** Saves the form as a new named preset in the account (or replaces one with the same name). */
function SaveAs({ filters, onSaved }: { filters: FindFilters; onSaved: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [state, setState] = useState<{ saving?: boolean; saved?: string; error?: string }>({});

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState({ saving: true });
    try {
      await savePreset(trimmed, filters);
      await onSaved(trimmed);
      setName("");
      setState({ saved: trimmed });
      window.setTimeout(() => setState((s) => (s.saved === trimmed ? {} : s)), 2500);
    } catch (e) {
      setState({ error: errorMessage(e) });
    }
  };

  return (
    <Field
      label="Save as a new preset"
      help={state.error ?? (state.saved ? `Saved as "${state.saved}". It's in Saved filters above.` : "Using an existing name replaces that preset.")}
    >
      <div className="flex gap-2">
        <Input
          placeholder="Preset name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()}
          className="flex-1"
        />
        <Button size="md" onClick={() => void save()} disabled={!name.trim() || state.saving}>
          {state.saving ? <Loader2 className="animate-spin" /> : <Save />}
          Save
        </Button>
      </div>
    </Field>
  );
}

/** How many filters differ from the defaults (shown on the Filters button). */
export function activeFilterCount(f: FindFilters): number {
  let n = 0;
  if (f.skills.length) n++;
  if (f.excludeCountries.length) n++;
  if (f.budgetType !== "any") n++;
  if (f.minBudget || f.maxBudget) n++;
  if (f.minHourly || f.maxHourly) n++;
  if (f.days) n++;
  return n;
}
