import { serverText, t as tr } from "../i18n/i18n";
// notice.ts — small inline messages and confirmations, instead of browser alert()/confirm().

export type NoticeKind = "ok" | "err" | "info";

const timers = new WeakMap<HTMLElement, number>();

/**
 * Shows a short message right after `anchor` (usually the button that was clicked).
 * Re-uses the same message element per anchor, and hides it again after `ms` (0 = stay).
 */
export function notify(anchor: Element | null, text: string, kind: NoticeKind = "err", ms = 6000) {
  if (!anchor) return toast(text, kind, ms);
  let msg = anchor.nextElementSibling as HTMLElement | null;
  if (!msg || !msg.classList.contains("inline-notice")) {
    msg = document.createElement("span");
    msg.className = "inline-notice";
    msg.setAttribute("role", kind === "err" ? "alert" : "status");
    anchor.insertAdjacentElement("afterend", msg);
  }
  msg.textContent = text;
  msg.dataset.kind = kind;
  msg.hidden = false;
  clearTimeout(timers.get(msg));
  if (ms > 0) timers.set(msg, window.setTimeout(() => { msg!.hidden = true; }, ms));
}

/** Message that is not tied to a button (e.g. a server event): a small toast at the bottom. */
export function toast(text: string, kind: NoticeKind = "info", ms = 5000) {
  let box = document.getElementById("toastBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "toastBox";
    box.setAttribute("aria-live", "polite");
    document.body.append(box);
  }
  const t = document.createElement("div");
  t.className = "toast";
  t.dataset.kind = kind;
  t.textContent = text;
  box.append(t);
  window.setTimeout(() => t.remove(), ms);
}

/**
 * Inline "Are you sure?" next to `anchor`: shows the question with Yes / No buttons
 * and resolves true only on Yes. Clicking the anchor again while open counts as No.
 */
export function askInline(anchor: HTMLElement, question: string, yesLabel = tr("common.yes")): Promise<boolean> {
  anchor.parentElement?.querySelector(":scope > .inline-confirm")?.remove();
  return new Promise(resolve => {
    const box = document.createElement("span");
    box.className = "inline-confirm";
    const q = document.createElement("span");
    q.textContent = question;
    const yes = document.createElement("button");
    yes.className = "red-button";
    yes.textContent = yesLabel;
    const no = document.createElement("button");
    no.className = "grey-button";
    no.textContent = tr("common.no");
    box.append(q, yes, no);
    anchor.insertAdjacentElement("afterend", box);
    anchor.hidden = true;
    const done = (v: boolean) => { box.remove(); anchor.hidden = false; resolve(v); };
    yes.onclick = e => { e.stopPropagation(); done(true); };
    no.onclick = e => { e.stopPropagation(); done(false); };
    yes.focus();
  });
}

/** Reads `{ error }` / `{ message }` from a failed response, with a fallback. */
export async function errorText(res: Response, fallback = tr("common.somethingWentWrong")) {
  const data = await res.json().catch(() => ({}));
  return serverText(data.error ?? data.message ?? fallback) as string;
}
