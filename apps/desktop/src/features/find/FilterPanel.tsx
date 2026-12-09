import { Check, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { TagInput } from "@/components/ui/TagInput";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { deletePreset, listPresets, savePreset, type Preset } from "@/services/projects";
import { EMPTY_FILTERS, type FindFilters } from "@/types/project";

/** Edits a copy of the filters; nothing changes until Apply. */
export function FilterPanel({ value, onApply, onClose }: {
  value: FindFilters;
  onApply: (f: FindFilters) => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<FindFilters>(value);
  const set = <K extends keyof FindFilters>(key: K, v: FindFilters[K]) => setF((prev) => ({ ...prev, [key]: v }));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pt-1 pb-4">
        <Presets current={f} onLoad={(p) => setF({ ...p, sort: f.sort })} />

        <Field label={`Skills${f.skills.length ? ` (${f.skills.length})` : ""}`} help="Show projects with any of these skills. Leave empty for all.">
          <TagInput
            label="Skills"
            value={f.skills}
            onChange={(v) => set("skills", v)}
            placeholder="e.g. React, Python"
            className="max-h-44 overflow-y-auto"
          />
        </Field>

        <Field label="Hide countries" help="Projects from these client countries are hidden.">
          <TagInput
            label="Hide countries"
            value={f.excludeCountries}
            onChange={(v) => set("excludeCountries", v)}
            placeholder="e.g. India"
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

        <SaveAs filters={f} />

        <p className="text-[12px] text-fg-muted">
          You get a Windows notification for new projects that match these filters while Helm is in the background.
        </p>
      </div>

      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        <Button variant="ghost" size="sm" onClick={() => setF({ ...EMPTY_FILTERS, sort: f.sort })}>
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

const same = (a: FindFilters, b: FindFilters) => JSON.stringify({ ...a, sort: "" }) === JSON.stringify({ ...b, sort: "" });

/** Filters saved in the account: click one to load it into the form. */
function Presets({ current, onLoad }: { current: FindFilters; onLoad: (f: FindFilters) => void }) {
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    listPresets()
      .then(setPresets)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="text-[12px] text-danger">{error}</p>;
  if (!presets || presets.length === 0) return null;

  return (
    <Field label="Saved filters" help="Click one to load it, then Apply.">
      <ul className="flex flex-col gap-1">
        {presets.map((p) => {
          const active = same(p.filters, current);
          return (
            <li key={p.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onLoad(p.filters)}
                className={cn(
                  "flex h-8 flex-1 items-center gap-2 rounded-sm border px-2.5 text-left text-[13px] transition-colors duration-(--duration-fast)",
                  active ? "border-accent/60 bg-accent/10" : "border-border hover:bg-elevated",
                )}
              >
                {active && <Check className="size-3.5 text-accent" />}
                <span className="truncate font-medium">{p.name}</span>
                <span className="ml-auto shrink-0 text-[11px] text-fg-muted">{summary(p.filters)}</span>
              </button>
              {confirm === p.id ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                    Keep
                  </Button>
                  <Button
                    size="sm"
                    className="text-danger"
                    onClick={() => {
                      setConfirm(null);
                      deletePreset(p.id)
                        .then(() => setPresets(presets.filter((x) => x.id !== p.id)))
                        .catch((e) => setError(errorMessage(e)));
                    }}
                  >
                    Delete
                  </Button>
                </>
              ) : (
                <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setConfirm(p.id)}>
                  <Trash2 />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Field>
  );
}

function summary(f: FindFilters): string {
  const parts: string[] = [];
  if (f.skills.length) parts.push(`${f.skills.length} skills`);
  if (f.excludeCountries.length) parts.push(`${f.excludeCountries.length} hidden`);
  if (f.budgetType !== "any") parts.push(f.budgetType);
  return parts.join(" · ") || "No limits";
}

/** Saves the form as a named preset in the account. */
function SaveAs({ filters }: { filters: FindFilters }) {
  const [name, setName] = useState("");
  const [state, setState] = useState<{ saving?: boolean; saved?: boolean; error?: string }>({});

  const save = async () => {
    setState({ saving: true });
    try {
      await savePreset(name, filters);
      setName("");
      setState({ saved: true });
    } catch (e) {
      setState({ error: errorMessage(e) });
    }
  };

  return (
    <Field label="Save as a preset" help={state.error ?? (state.saved ? "Saved. It appears in Saved filters next time." : undefined)}>
      <div className="flex gap-2">
        <Input
          placeholder="Preset name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()}
          className="flex-1"
        />
        <Button size="md" onClick={() => void save()} disabled={!name.trim() || state.saving}>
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
