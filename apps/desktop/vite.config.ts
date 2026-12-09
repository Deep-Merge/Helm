import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const pkg = JSON.parse(readFileSync(root("./package.json"), "utf8")) as { version: string };

export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    alias: { "@": root("./src") },
    // One React: the dashboard pins an older React at the workspace root, which
    // packages like zustand would otherwise pick up (two Reacts = invalid hook call).
    dedupe: ["react", "react-dom"],
  },

  // Tauri: keep Rust errors visible, use a fixed port, don't watch src-tauri.
  clearScreen: false,
  server: {
    port: 5180,
    strictPort: true,
    // Bind IPv4 explicitly: "localhost" may resolve to ::1 only, which Tauri's dev probe misses.
    host: "127.0.0.1",
    watch: { ignored: ["**/src-tauri/**"] },
  },
}));
