import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Check, Copy, Download, KeyRound, Loader2, MessagesSquare, RotateCw } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { useNow } from "@/hooks/useNow";
import { longAge } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { type BoardComment, type BoardUser, type ClarificationBoard as Board, getClarifications } from "@/services/freelancer";
import { useProfile } from "@/stores/profile";

type View = "all" | "answered";
const VIEW_KEY = "helm.board.view";

/** Boards already loaded this session, so tabs and reopened projects keep them. */
const cache = new Map<string, { board: Board; at: number }>();

/** The project's public Q&A. Loads only when asked, with the Freelancer login from Settings. */
export function ClarificationBoard({ projectId, title }: { projectId: string; title?: string }) {
  const [entry, setEntry] = useState(() => cache.get(projectId) ?? null);
  const [loading, setLoading] = useState(false);
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "answered" ? "answered" : "all"));
  const [copied, setCopied] = useState(false);
  const myName = useProfile((s) => s.name);
  const navigate = useNavigate();
  const now = useNow(30_000);

  const setView = (v: View) => {
    localStorage.setItem(VIEW_KEY, v);
    setViewState(v);
  };

  const load = () => {
    setLoading(true);
    getClarifications(projectId)
      .catch((e): Board => ({ error: errorMessage(e) }))
      .then((board) => {
        const next = { board, at: Date.now() };
        if (!board.error) cache.set(projectId, next);
        setEntry(next);
      })
      .finally(() => setLoading(false));
  };

  const board = entry?.board;
  const users = board?.users ?? {};
  const isClient = (userId: number) => !!users[String(userId)]?.is_client;
  // Yours: posted from the logged-in account, or under the name set in Settings.
  const isMine = (userId: number) => {
    if (board?.me && String(userId) === String(board.me)) return true;
    const u = users[String(userId)];
    const n = myName.toLowerCase();
    if (!n || !u) return false;
    return [u.name, u.username].some((x) => {
      const v = (x ?? "").trim().toLowerCase();
      return v === n || v.startsWith(`${n} `);
    });
  };
  const threadIsMine = (c: BoardComment) => isMine(c.user_id) || c.replies.some((r) => isMine(r.user_id));
  const answered = (c: BoardComment) => c.replies.some((r) => isClient(r.user_id));

  const all = board?.comments ?? [];
  const answeredCount = all.filter(answered).length;
  // Your threads first; otherwise newest first.
  const shown = all
    .filter((c) => view === "all" || answered(c))
    .sort((a, b) => Number(threadIsMine(b)) - Number(threadIsMine(a)));
  const needsLogin = board?.error === "login_missing" || board?.error === "login_expired";

  const copy = () => {
    const nameOf = (id: number) => {
      if (isMine(id) && myName) return `${myName} (you)`;
      const u = users[String(id)];
      const who = u ? `${u.name}${u.username ? ` @${u.username}` : ""}` : "Freelancer user";
      return isClient(id) ? `${who} (client)` : who;
    };
    const stamp = (t: number) => new Date(t * 1000).toLocaleString();
    const lines = [
      `Clarification board${title ? `: ${title}` : ""}`,
      view === "answered" ? `${shown.length} answered question${shown.length === 1 ? "" : "s"}` : `${shown.length} question${shown.length === 1 ? "" : "s"}`,
      "",
    ];
    shown.forEach((c, i) => {
      lines.push(`Q${i + 1}. ${nameOf(c.user_id)} · ${stamp(c.time)}`, c.message.trim());
      for (const r of c.replies) lines.push("", `  ↳ ${nameOf(r.user_id)} · ${stamp(r.time)}`, ...r.message.trim().split("\n").map((l) => `    ${l}`));
      lines.push("");
    });
    void writeText(lines.join("\n").trim()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <MessagesSquare className="size-4 text-fg-muted" />
        <h2 className="text-[14px] font-semibold">Clarification board</h2>
        {board && !board.error && <span className="text-[12px] text-fg-muted tabular-nums">{all.length}</span>}
        {entry && !board?.error && (
          <span className="text-[12px] text-fg-muted/70" title={new Date(entry.at).toLocaleString()}>
            · loaded {longAge(new Date(entry.at).toISOString(), now)}
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          {board && !board.error && all.length > 0 && (
            <>
              <Segmented
                label="Which questions to show"
                value={view}
                onChange={setView}
                options={[
                  { value: "all", label: `All ${all.length}` },
                  { value: "answered", label: `Answered ${answeredCount}` },
                ]}
              />
              <Button size="sm" onClick={copy} disabled={shown.length === 0} title="Copy the questions shown, with replies">
                {copied ? <Check className="text-active" /> : <Copy />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </>
          )}
          {entry ? (
            <Button size="sm" variant="ghost" onClick={load} disabled={loading} title="Load the board again">
              {loading ? <Loader2 className="animate-spin" /> : <RotateCw />}
            </Button>
          ) : (
            <Button size="sm" onClick={load} disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <Download />}
              Load board
            </Button>
          )}
        </div>
      </div>

      {!entry ? (
        <p className="text-[13px] text-fg-muted">{loading ? "Loading…" : "Not loaded. Click Load board to read the questions from Freelancer."}</p>
      ) : needsLogin ? (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface px-4 py-3 text-[13px] text-fg-muted">
          <KeyRound className="size-4 shrink-0" />
          <span className="flex-1">
            {board?.error === "login_expired"
              ? "Your Freelancer login has expired. Paste a fresh value in Settings to see the questions."
              : "Freelancer only shows this board to logged-in users. Add your Freelancer login in Settings."}
          </span>
          <Button size="sm" onClick={() => navigate("/settings")}>
            Open Settings
          </Button>
        </div>
      ) : board?.error ? (
        <p className="text-[13px] text-danger select-text">Couldn't load the board: {board.error}</p>
      ) : all.length === 0 ? (
        <p className="text-[13px] text-fg-muted">No questions yet.</p>
      ) : shown.length === 0 ? (
        <p className="text-[13px] text-fg-muted">The client hasn't answered any questions yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {shown.map((c) => (
            <li key={c.id} className={cn(threadIsMine(c) && "-mx-3 rounded-md border border-accent/30 bg-accent/[0.06] px-3 py-3")}>
              <Comment comment={c} user={users[String(c.user_id)]} now={now} mine={isMine(c.user_id)} myName={myName} />
              {c.replies.length > 0 && (
                <ul className="mt-3 ml-11 flex flex-col gap-3 border-l border-border pl-4">
                  {c.replies.map((r) => (
                    <li key={r.id}>
                      <Comment comment={r} user={users[String(r.user_id)]} now={now} small mine={isMine(r.user_id)} myName={myName} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Comment({ comment: c, user, now, small, mine, myName }: {
  comment: BoardComment;
  user?: BoardUser;
  now: number;
  small?: boolean;
  mine?: boolean;
  myName?: string;
}) {
  const when = new Date(c.time * 1000).toISOString();
  return (
    <div className="flex items-start gap-3">
      <Avatar user={user} small={small} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5 text-[12px]">
          <span className="text-[13px] font-semibold text-fg">{(mine && myName) || user?.name || "Freelancer user"}</span>
          {user?.username && <span className="text-fg-muted">@{user.username}</span>}
          {mine && <span className="rounded-full bg-accent px-1.5 text-[11px] font-medium text-canvas">You</span>}
          {user?.is_client && <span className="rounded-full bg-accent/15 px-1.5 text-[11px] font-medium text-accent">Client</span>}
          <span className="text-fg-muted" title={new Date(when).toLocaleString()}>
            · {longAge(when, now)}
          </span>
        </div>
        <p className={cn("mt-1 leading-relaxed whitespace-pre-wrap text-fg/90 select-text", small ? "text-[13px]" : "text-[14px]")}>
          {c.message}
        </p>
      </div>
    </div>
  );
}

function Avatar({ user, small }: { user?: BoardUser; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  const size = small ? "size-6" : "size-8";
  if (!user?.avatar || broken) {
    return (
      <span className={cn(size, "flex shrink-0 items-center justify-center rounded-full bg-elevated text-[11px] font-medium text-fg-muted")}>
        {(user?.name ?? "?").slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return <img src={user.avatar} alt="" onError={() => setBroken(true)} className={cn(size, "shrink-0 rounded-full object-cover")} />;
}
