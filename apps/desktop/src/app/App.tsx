import { useEffect } from "react";
import { createHashRouter, RouterProvider } from "react-router";
import { AppShell } from "@/components/layout/AppShell";
import { RouteError } from "@/components/shared/RouteError";
import { useApi } from "@/stores/api";
import { NAV } from "./routes";

// Hash routing: the webview loads a static file, so there is no server to resolve paths.
const router = createHashRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      {
        // Pathless layout route: a crashing page shows the error inside the shell, keeping navigation usable.
        errorElement: <RouteError />,
        children: NAV.map((item) =>
          item.path === "/"
            ? { index: true, element: <item.page /> }
            : { path: item.path.slice(1), element: <item.page /> },
        ),
      },
    ],
  },
]);

export function App() {
  const init = useApi((s) => s.init);
  useEffect(() => init(), [init]);
  return <RouterProvider router={router} />;
}
