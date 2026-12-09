import { FolderOpen, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader, PanelRow } from "@/components/ui/Panel";
import { StatusDot } from "@/components/ui/StatusDot";
import { api, errorMessage, openLogDir } from "@/services/api";
import { useApi } from "@/stores/api";
import { FreelancerLoginPanel } from "./FreelancerLoginPanel";
import { ProfilePanel } from "./ProfilePanel";

interface Health {
  ai_configured: boolean;
  storage: string;
}

interface Me {
  user: { email: string; role: string };
}

export function SettingsPage() {
  const status = useApi((s) => s.status);
  const [health, setHealth] = useState<Health | null>(null);
  const [me, setMe] = useState<Me["user"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [h, m] = await Promise.all([api<Health>("/health"), api<Me>("/auth/me")]);
      setHealth(h);
      setMe(m.user);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  const ready = status?.state === "ready";
  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const state = status?.state ?? "starting";

  return (
    <>
      <PageHeader title="Settings" description="Connection and app information." />

      <Panel>
        <PanelHeader
          title="Connection"
          description="Helm runs its own API in the background and restarts it if it stops."
          action={
            <Button size="sm" variant="ghost" onClick={() => void load()} disabled={!ready}>
              <RotateCw />
              Check again
            </Button>
          }
        />
        <PanelRow label="API" help={status?.message ?? (ready ? "Running and answering." : "Starting up…")}>
          <span className="flex items-center gap-2 text-[13px] text-fg-muted">
            <StatusDot status={state === "ready" ? "ok" : state === "down" ? "error" : "warn"} />
            {state === "ready" ? "Connected" : state === "down" ? "Stopped" : "Starting"}
          </span>
        </PanelRow>
        <PanelRow label="Account" help="All data shown in Helm belongs to this account.">
          <span className="text-[13px] text-fg-muted select-text">{me?.email ?? "—"}</span>
        </PanelRow>
        <PanelRow label="Database" help="Projects, statuses and proposals are stored here.">
          <span className="text-[13px] text-fg-muted">{health ? health.storage : "—"}</span>
        </PanelRow>
        <PanelRow label="AI proposals" help="Needs an OpenAI key in apps/api/.env.">
          <span className="flex items-center gap-2 text-[13px] text-fg-muted">
            {health && <StatusDot status={health.ai_configured ? "ok" : "warn"} />}
            {health ? (health.ai_configured ? "Configured" : "No key") : "—"}
          </span>
        </PanelRow>
        <PanelRow label="Restarts" help="How many times the API was restarted in this session.">
          <span className="text-[13px] text-fg-muted tabular-nums">{status?.restarts ?? 0}</span>
        </PanelRow>
        {error && <p className="border-t border-border px-5 py-3 text-[12px] text-danger select-text">{error}</p>}
      </Panel>

      <ProfilePanel />
      <FreelancerLoginPanel ready={ready} />

      <Panel className="mt-6">
        <PanelHeader title="About" />
        <PanelRow label="Version">
          <span className="text-[13px] text-fg-muted tabular-nums">{__APP_VERSION__}</span>
        </PanelRow>
        <PanelRow label="Logs" help="The API's output, useful when something goes wrong.">
          <Button size="sm" onClick={() => void openLogDir()}>
            <FolderOpen />
            Open folder
          </Button>
        </PanelRow>
      </Panel>
    </>
  );
}
