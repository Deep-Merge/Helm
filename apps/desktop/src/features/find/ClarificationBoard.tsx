import { KeyRound, Loader2, MessagesSquare, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/hooks/useNow";
import { longAge } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/services/api";
import { type BoardComment, type BoardUser, type ClarificationBoard as Board, getClarifications } from "@/services/freelancer";

/** The project's public Q&A, read with the Freelancer login from Settings. */
export function ClarificationBoard({ projectId }: { projectId: string }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const now = useNow(30_000);

  const load = useCallback(() => {
    setLoading(true);
    getClarifications(projectId)
      .then(setBoard)
      .catch((e) => setBoard({ error: errorMessage(e) }))
      .finally(() => setLoading(false));
  }, [projectId]);

  useEffect(load, [load]);

  const comments = board?.comments ?? [];
  const users = board?.users ?? {};
  const needsLogin = board?.error === "login_missing" || board?.error === "login_expired";

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center gap-2">
        <MessagesSquare className="size-4 text-fg-muted" />
        <h2 className="text-[14px] font-semibold">Clarification board</h2>
        {comments.length > 0 && <span className="text-[12px] text-fg-muted tabular-nums">{board?.count ?? comments.length}</span>}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={load} disabled={loading} title="Reload the board">
          {loading ? <Loader2 className="animate-spin" /> : <RotateCw />}
        </Button>
      </div>

      {loading && !board ? (
        <p className="text-[13px] text-fg-muted">Loading…</p>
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
      ) : comments.length === 0 ? (
        <p className="text-[13px] text-fg-muted">No questions yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {comments.map((c) => (
            <li key={c.id}>
              <Comment comment={c} user={users[String(c.user_id)]} now={now} />
              {c.replies.length > 0 && (
                <ul className="mt-3 ml-11 flex flex-col gap-3 border-l border-border pl-4">
                  {c.replies.map((r) => (
                    <li key={r.id}>
                      <Comment comment={r} user={users[String(r.user_id)]} now={now} small />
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

function Comment({ comment: c, user, now, small }: { comment: BoardComment; user?: BoardUser; now: number; small?: boolean }) {
  const when = new Date(c.time * 1000).toISOString();
  return (
    <div className="flex items-start gap-3">
      <Avatar user={user} small={small} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5 text-[12px]">
          <span className="font-semibold text-fg text-[13px]">{user?.name ?? "Freelancer user"}</span>
          {user?.username && <span className="text-fg-muted">@{user.username}</span>}
          {user?.is_client && (
            <span className="rounded-full bg-accent/15 px-1.5 text-[11px] font-medium text-accent">Client</span>
          )}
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
