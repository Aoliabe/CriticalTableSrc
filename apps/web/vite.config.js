import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
// where /api and /socket.io go in development (the smoke test points it at its own backend)
const API = process.env.API_TARGET ?? "http://localhost:3000";

// Homolog (testers' copy): VITE_APP_ENV=homolog in apps/web/.env puts a "HOMOLOG" mark on every page and
// "[HOMOLOG]" before every tab title (also titles the pages set later). Production and dev build without it.
function homologMark() {
  const script = `(function(){var p="[HOMOLOG] ";` +
    `var t=document.querySelector("title")||document.head.appendChild(document.createElement("title"));` +
    `function f(){if(document.title.indexOf(p)!==0)document.title=p+document.title}f();` +
    `new MutationObserver(f).observe(t,{childList:true,characterData:true,subtree:true})})();`;
  const style = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;" +
    "background:#e65100;color:#fff;font:700 11px/1 system-ui,sans-serif;letter-spacing:.12em;padding:3px 10px;" +
    "border-radius:0 0 6px 6px;opacity:.9";
  return {
    name: "homolog-mark",
    transformIndexHtml: () => [
      { tag: "div", attrs: { id: "homologMark", style }, children: "HOMOLOG", injectTo: "body" },
      { tag: "script", children: script, injectTo: "body" },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(loadEnv(mode, root).VITE_APP_ENV === "homolog" ? [homologMark()] : [])],
  build: {
    rollupOptions: {
      // Multi-page app: every HTML entry must be listed or it is left out of the build.
      input: {
        index: resolve(root, "index.html"),
        login: resolve(root, "login.html"),
        register: resolve(root, "register.html"),
        reset: resolve(root, "reset.html"),
        profile: resolve(root, "profile.html"),
        session: resolve(root, "session.html"),
        admin: resolve(root, "admin.html"),
        sheetWorkshop: resolve(root, "sheet-workshop.html"),
        systemWorkshop: resolve(root, "system-workshop.html"),
        bestiaryWorkshop: resolve(root, "bestiary-workshop.html")
      }
    }
  },
  server: {
    proxy: {
      "/api": {
        target: API,
        changeOrigin: true,
        secure: false
      },
      "/socket.io": {
        target: API,
        ws: true
      }
    }
  }
}));

