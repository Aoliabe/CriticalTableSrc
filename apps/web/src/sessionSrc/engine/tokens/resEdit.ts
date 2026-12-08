// resEdit.ts — a click on a token's bar or chip puts a field over it, as in Roll20: "-5" takes 5 away, "+5" adds 5, "12" sets it.
// Enter saves, Escape or a click elsewhere closes it. Only for tokens you may change (drag.ts checks).
import { changeToken } from "../../store/actions";
import { table } from "../../store/tableStore";
import { quickChange } from "../../panels/tokens/quickChange";
import { t as tr } from "../../../i18n/i18n";

export function editResource(node: HTMLElement, id: string, spot: HTMLElement) {
  const resId = Number(spot.dataset.res);
  const under = node.querySelector<HTMLElement>(".token-under")!;
  under.querySelector(".token-res-edit")?.remove();
  const r = table.getState().resources.find(x => x.id === resId);
  if (!r) return;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "token-res-edit";
  input.maxLength = 8;
  input.placeholder = "-5 / +5";
  input.title = tr("token.quickHow");
  input.setAttribute("aria-label", tr("token.quickChange", { name: r.name }));
  input.style.top = `${spot.offsetTop + (spot.parentElement?.offsetTop ?? 0)}px`;
  under.append(input);
  input.focus();

  let done = false;
  const close = () => { if (!done) { done = true; input.remove(); } };
  const stop = (e: Event) => e.stopPropagation();       // the token must not drag, open its card or walk while you type
  input.addEventListener("pointerdown", stop);
  input.addEventListener("mousedown", stop);
  input.addEventListener("dblclick", stop);
  input.addEventListener("input", () => input.classList.remove("wrong"));
  input.addEventListener("blur", close);
  input.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") return close();
    if (e.key !== "Enter" || !input.value.trim()) return;
    e.preventDefault();
    const res = table.getState().tokens[id]?.res ?? {};
    const next = quickChange(res[resId] ?? { v: null, m: null }, input.value, r.kind === "bar");
    if (!next) { input.classList.add("wrong"); return; }
    close();
    changeToken(id, { res: { ...res, [resId]: next } }).catch(() => { /* the server's answer redraws the bar as it is */ });
  });
}
