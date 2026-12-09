import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { TagInput } from "@/components/ui/TagInput";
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
        <Field label="Skills" help="Show projects with any of these skills. Leave empty for all.">
          <TagInput label="Skills" value={f.skills} onChange={(v) => set("skills", v)} placeholder="e.g. React, Python" />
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
