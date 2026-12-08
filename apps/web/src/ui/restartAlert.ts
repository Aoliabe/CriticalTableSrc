// restartAlert.ts — on every page: the admin's "the server will restart" alert, a bar on top of everything, its %time
// counting down to the time the server gave (by the server's clock, so a page whose clock is off still shows it right).
import { fillRestartMessage, type RestartAlertEvent } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { pageSocket } from "../shared/pageSocket";

let watching = false;

/** Call once per page; whatever the page is, the alert shows while one is in force. */
export function watchRestartAlerts() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  let shown: { id: string; at: number; message: string; offset: number } | null = null;
  let closed = "";                                          // the alert this page's reader closed
  let tick: ReturnType<typeof setInterval> | undefined;
  let bar: HTMLElement | null = null, text: HTMLElement | null = null;

  const hide = () => { clearInterval(tick); tick = undefined; bar?.remove(); bar = null; };
  const draw = () => {
    if (!shown || !text) return;
    const left = shown.at - (Date.now() + shown.offset);
    if (left <= 0) { shown = null; hide(); return; }
    text.textContent = fillRestartMessage(shown.message || t("restart.default"), left);
  };
  const show = () => {
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "restartAlert";
      bar.setAttribute("role", "alert");
      text = document.createElement("span");
      const close = Object.assign(document.createElement("button"), { type: "button", textContent: "×", title: t("common.close") });
      close.setAttribute("aria-label", t("common.close"));
      close.addEventListener("click", () => { closed = shown?.id ?? ""; hide(); });
      bar.append(text, close);
      document.body.append(bar);
      setTimeout(() => bar?.setAttribute("role", "status"), 1500);   // said once; the countdown isn't read out every second
    }
    draw();
    tick ??= setInterval(draw, 1000);
  };

  pageSocket().on("restart:alert", ({ alert, now }: RestartAlertEvent) => {
    if (!alert) { shown = null; hide(); return; }
    const isNew = alert.id !== shown?.id;
    shown = { ...alert, offset: now - Date.now() };
    if (alert.id === closed) return;
    if (isNew) hide();
    show();
  });
}
