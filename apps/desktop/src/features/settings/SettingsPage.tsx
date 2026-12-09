import { BookOpen, Check, FolderOpen, Info, type LucideIcon, Monitor, Moon, Palette, PenLine, RotateCw, Server, Sparkles, Sun, UserRound } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader, PanelRow } from "@/components/ui/Panel";
import { StatusDot } from "@/components/ui/StatusDot";
import { cn } from "@/lib/utils";
import { api, errorMessage, openLogDir } from "@/services/api";
import { useApi } from "@/stores/api";
import { type ThemeChoice, useTheme } from "@/stores/theme";
import { FreelancerLoginPanel } from "./FreelancerLoginPanel";
import { ProfilePanel } from "./ProfilePanel";
import { WriterSettings } from "./WriterSettings";

interface Health {
  ai_configured: boolean;
  storage: string;
}

interface Me {
  user: { email: string; role: string };
}

type SectionId = "claude" | "rules" | "portfolio" | "account" | "appearance" | "connection" | "about";

interface Section {
  id: SectionId;
  label: string;
  hint: string;
  icon: LucideIcon;
}

const GROUPS: { title: string; items: Section[] }[] = [
  {
    title: "AI writer",
    items: [
      { id: "claude", label: "Claude", hint: "Key, model, depth", icon: Sparkles },
      { id: "rules", label: "Writing rules", hint: "Tone, length, questions", icon: PenLine },
      { id: "portfolio", label: "Portfolio", hint: "Projects you've built", icon: BookOpen },
    ],
  },
  {
    title: "Account",
    items: [{ id: "account", label: "You & Freelancer", hint: "Name and login", icon: UserRound }],
  },
  {
    title: "App",
    items: [
      { id: "appearance", label: "Appearance", hint: "Dark, light or Windows", icon: Palette },
      { id: "connection", label: "Connection", hint: "API and database", icon: Server },
      { id: "about", label: "About", hint: "Version and logs", icon: Info },
    ],
  },
];

const STORAGE_KEY = "helm.settings.section";
const ALL_IDS = GROUPS.flatMap((g) => g.items.map((i) => i.id));

function initialSection(): SectionId {
  const saved = localStorage.getItem(STORAGE_KEY) as SectionId | null;
  return saved && ALL_IDS.includes(saved) ? saved : "claude";
}

export function SettingsPage() {
  const status = useApi((s) => s.status);
  const ready = status?.state === "ready";
  const [section, setSection] = useState<SectionId>(initialSection);

  const pick = (id: SectionId) => {
    setSection(id);
    localStorage.setItem(STORAGE_KEY, id);
  };

  // Up/Down arrows move through the menu while it has focus.
  const onNavKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = ALL_IDS.indexOf(section);
    const next = ALL_IDS[(i + (e.key === "ArrowDown" ? 1 : ALL_IDS.length - 1)) % ALL_IDS.length] ?? "claude";
    pick(next);
    document.getElementById(`settings-nav-${next}`)?.focus();
  };

  return (
    <>
      <PageHeader title="Settings" description="Your AI writer, account and app, each in its own place." />

      <div className="flex items-start gap-8">
        <nav aria-label="Settings sections" className="sticky top-0 w-52 shrink-0 space-y-6" onKeyDown={onNavKey}>
          {GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-2 px-3 text-[11px] font-medium tracking-[0.08em] text-fg-muted/70 uppercase">{group.title}</div>
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <NavItem item={item} active={section === item.id} onClick={() => pick(item.id)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div key={section} className="min-w-0 flex-1 animate-[settings-in_180ms_ease-out] space-y-6 pb-10">
          {(section === "claude" || section === "rules" || section === "portfolio") && (
            <WriterSettings ready={ready} section={section} />
          )}
          {section === "account" && (
            <>
              <ProfilePanel />
              <FreelancerLoginPanel ready={ready} />
            </>
          )}
          {section === "appearance" && <AppearancePanel />}
          {section === "connection" && <ConnectionPanel ready={ready} />}
          {section === "about" && <AboutPanel />}
        </div>
      </div>
      <style>{"@keyframes settings-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}"}</style>
    </>
  );
}

function NavItem({ item, active, onClick }: { item: Section; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <button
      id={`settings-nav-${item.id}`}
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      tabIndex={active ? 0 : -1}
      className={cn(
        "group relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors",
        active ? "bg-surface ring-1 ring-border" : "hover:bg-surface/60",
      )}
    >
      {active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[2px] rounded-full bg-accent" />}
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors",
          active ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-canvas text-fg-muted group-hover:text-fg",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0">
        <span className={cn("block truncate text-[13px] font-medium", active ? "text-fg" : "text-fg/85")}>{item.label}</span>
        <span className="block truncate text-[11.5px] text-fg-muted">{item.hint}</span>
      </span>
    </button>
  );
}

function ConnectionPanel({ ready }: { ready: boolean }) {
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

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const state = status?.state ?? "starting";

  return (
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
        <Value>{me?.email ?? "—"}</Value>
      </PanelRow>
      <PanelRow label="Database" help="Projects, statuses and proposals are stored here.">
        <Value>{health ? health.storage : "—"}</Value>
      </PanelRow>
      <PanelRow label="Restarts" help="How many times the API was restarted in this session.">
        <Value>{status?.restarts ?? 0}</Value>
      </PanelRow>
      {error && <p className="border-t border-border px-5 py-3 text-[12px] text-danger select-text">{error}</p>}
    </Panel>
  );
}

function AboutPanel() {
  return (
    <Panel>
      <PanelHeader title="About" description="Helm finds fresh Freelancer projects fast and helps you bid well." />
      <PanelRow label="Version">
        <Value>{__APP_VERSION__}</Value>
      </PanelRow>
      <PanelRow label="Logs" help="The API's output, useful when something goes wrong.">
        <Button size="sm" onClick={() => void openLogDir()}>
          <FolderOpen />
          Open folder
        </Button>
      </PanelRow>
    </Panel>
  );
}

function Value({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-fg-muted tabular-nums select-text">{children}</span>;
}

const THEMES: { value: ThemeChoice; label: string; hint: string; icon: LucideIcon }[] = [
  { value: "dark", label: "Dark", hint: "Easy on the eyes at night", icon: Moon },
  { value: "light", label: "Light", hint: "Bright and crisp in daylight", icon: Sun },
  { value: "system", label: "Match Windows", hint: "Follows your Windows setting", icon: Monitor },
];

/** A tiny drawing of the app in one theme (fixed colors, so each card shows its own theme). */
function ThemePreview({ light, half }: { light: boolean; half?: boolean }) {
  const c = light
    ? { canvas: "#f7f7f8", surface: "#ffffff", border: "#e1e1e6", fg: "#18181b", muted: "#c9c9d0", accent: "#6a58e0" }
    : { canvas: "#09090b", surface: "#141417", border: "#34343a", fg: "#f4f4f5", muted: "#3f3f46", accent: "#a89cf5" };
  return (
    <div className="flex h-full overflow-hidden" style={{ background: c.canvas, width: half ? "50%" : "100%" }}>
      <div className="w-[18%] border-r" style={{ borderColor: c.border, background: c.surface }}>
        <div className="mx-auto mt-2 size-2 rounded-full" style={{ background: c.accent }} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5 p-2.5">
        <div className="h-1.5 w-1/2 rounded-full" style={{ background: c.fg }} />
        {[0, 1].map((i) => (
          <div key={i} className="rounded-[4px] border p-1.5" style={{ borderColor: c.border, background: c.surface }}>
            <div className="h-1 w-3/4 rounded-full" style={{ background: i === 0 ? c.accent : c.muted }} />
            <div className="mt-1 h-1 w-1/2 rounded-full" style={{ background: c.muted }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function AppearancePanel() {
  const { choice, setChoice } = useTheme();
  return (
    <Panel>
      <PanelHeader title="Appearance" description="How Helm looks. Applies right away and is kept on this PC." />
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3 px-5 py-5">
        {THEMES.map((t) => {
          const selected = choice === t.value;
          const Icon = t.icon;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setChoice(t.value)}
              className={cn(
                "group overflow-hidden rounded-md border text-left transition-colors duration-(--duration-fast)",
                selected ? "border-accent ring-1 ring-accent" : "border-border hover:border-fg-muted/50",
              )}
            >
              <div className="flex h-24 overflow-hidden border-b border-border">
                {t.value === "system" ? (
                  <>
                    <ThemePreview light={false} half />
                    <ThemePreview light half />
                  </>
                ) : (
                  <ThemePreview light={t.value === "light"} />
                )}
              </div>
              <div className="relative flex items-start gap-2.5 bg-surface px-3 py-2.5">
                <Icon className={cn("mt-0.5 size-4 shrink-0", selected ? "text-accent" : "text-fg-muted")} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium">{t.label}</div>
                  <div className="text-[12px] text-fg-muted">{t.hint}</div>
                </div>
                {selected && (
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent text-canvas">
                    <Check className="size-3" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
