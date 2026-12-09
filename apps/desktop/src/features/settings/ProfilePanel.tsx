import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel, PanelHeader, PanelRow } from "@/components/ui/Panel";
import { useProfile } from "@/stores/profile";

export function ProfilePanel() {
  const { name, setName } = useProfile();
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(false);
  const dirty = value.trim() !== name;

  return (
    <Panel className="mt-6">
      <PanelHeader title="You" description="Stored only on this PC." />
      <PanelRow label="Your name" help="Your own questions on clarification boards are shown first and marked with this name.">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setName(value);
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }}
        >
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. Nazmul"
            spellCheck={false}
            className="w-56"
          />
          <Button size="sm" type="submit" disabled={!dirty && !saved}>
            <Check className={saved ? "text-active" : undefined} />
            {saved ? "Saved" : "Save"}
          </Button>
        </form>
      </PanelRow>
    </Panel>
  );
}
