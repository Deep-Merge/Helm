import { AlertTriangle, RotateCcw } from "lucide-react";
import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router";
import { Button } from "@/components/ui/Button";

/** Shown inside the shell when a page throws while rendering. */
export function RouteError() {
  const error = useRouteError();
  const navigate = useNavigate();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : String(error);

  return (
    <div className="flex flex-col items-center rounded-md border border-border px-8 py-16 text-center">
      <AlertTriangle className="mb-4 size-5 text-danger" />
      <h2 className="text-[15px] font-semibold">This page ran into a problem</h2>
      <p className="mt-1.5 max-w-md text-[13px] text-fg-muted select-text">{message}</p>
      <div className="mt-5 flex gap-2">
        <Button onClick={() => window.location.reload()}>
          <RotateCcw />
          Reload
        </Button>
        <Button variant="ghost" onClick={() => void navigate("/")}>
          Go to Find projects
        </Button>
      </div>
    </div>
  );
}
