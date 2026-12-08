// mount.tsx — starts a page's React part.
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { translateDom } from "../i18n/i18n";
import { ErrorBoundary } from "./ErrorBoundary";
import { watchRestartAlerts } from "./restartAlert";

/** Also puts the page's own HTML words in the chosen language, and shows the admin's restart alert. */
export function mount(page: ReactNode, into = document.getElementById("root")!) {
  translateDom();
  watchRestartAlerts();
  createRoot(into).render(<StrictMode><ErrorBoundary>{page}</ErrorBoundary></StrictMode>);
}
