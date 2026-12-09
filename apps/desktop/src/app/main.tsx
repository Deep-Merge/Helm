import React from "react";
import ReactDOM from "react-dom/client";
import "@/styles/globals.css";
import { initTheme } from "@/stores/theme";
import { App } from "./App";

initTheme();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
