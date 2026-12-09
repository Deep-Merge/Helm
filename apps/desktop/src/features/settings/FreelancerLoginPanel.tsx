import { Check, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel, PanelHeader, PanelRow } from "@/components/ui/Panel";
import { StatusDot } from "@/components/ui/StatusDot";
import { errorMessage } from "@/services/api";
import { type FreelancerLogin, getFreelancerLogin, removeFreelancerLogin, saveFreelancerLogin } from "@/services/freelancer";

/** Paste the freelancer-auth-v2 value; used only to read clarification boards. */
export function FreelancerLoginPanel({ ready }: { ready: boolean }) {
  const [login, setLogin] = useState<FreelancerLogin | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getFreelancerLogin()
      .then(setLogin)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const save = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setLogin(await saveFreelancerLogin(value));
      setValue("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setError(null);
    try {
      setLogin(await removeFreelancerLogin());
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const state = !login
    ? null
    : !login.connected
      ? { dot: "warn" as const, text: "Not set" }
      : login.valid === false
        ? { dot: "error" as const, text: "Expired: paste a new value" }
        : login.valid
          ? { dot: "ok" as const, text: `Connected as ${login.username}` }
          : { dot: "warn" as const, text: "Saved (couldn't reach Freelancer to check)" };

  return (
    <Panel>
      <PanelHeader
        title="Freelancer login"
        description="Lets Helm read project clarification boards. Helm only reads; it never posts or bids. Stored only on this PC."
      />
      <PanelRow label="Status">
        <span className="flex items-center gap-2 text-[13px] text-fg-muted">
          {state ? (
            <>
              <StatusDot status={state.dot} />
              {state.text}
            </>
          ) : (
            "—"
          )}
        </span>
      </PanelRow>
      <div className="border-t border-border px-5 py-4">
        <div className="text-[13px] font-medium">Login value</div>
        <div className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">
          In Chrome on any Freelancer project: F12 → Network → filter <Code>comment_feeds</Code> → Request Headers → copy the{" "}
          <Code>freelancer-auth-v2</Code> value.
        </div>
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={login?.connected ? "Paste a new value to replace it" : "12345678;AbCd…="}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-w-0 flex-1"
          />
          <Button size="sm" type="submit" disabled={busy || !value.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            Save
          </Button>
          {login?.connected && (
            <Button size="sm" variant="ghost" onClick={() => void remove()} title="Remove the saved login">
              <Trash2 />
            </Button>
          )}
        </form>
      </div>
      {error && <p className="border-t border-border px-5 py-3 text-[12px] text-danger select-text">{error}</p>}
    </Panel>
  );
}

function Code({ children }: { children: string }) {
  return <code className="rounded-sm border border-border bg-canvas px-1 py-px font-mono text-[12px] text-fg/85 select-text">{children}</code>;
}
