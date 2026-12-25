// QuickResources.tsx — a click on a token you may change: one field per resource, where "-7" takes 7 away, "+3" adds 3 and "12"
// sets it. Enter saves that one; Escape or a click on the table closes it. Players get their own tokens, the master every token.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Resource, Token } from "@criticaltable/shared";
import { InlineNotice } from "../../../ui/InlineNotice";
import { closeQuick, mayEdit, ownResources, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { quickChange } from "./quickChange";
import { usePlace } from "./TokenCard";
import { cardResources, useTokenChange } from "./fields";
import { t as tr } from "../../../i18n/i18n";

export function QuickResources() {
  const token = useTable(s => (s.quick ? s.tokens[s.quick] : undefined));
  useTable(s => s.role);
  return token && mayEdit(token) && !token.blur ? <Quick key={token.id} token={token} /> : null;
}

function Quick({ token: t }: { token: Token }) {
  const resources = useTable(s => s.resources);
  const [picked, setPicked] = useState<number | null>(null);
  useTable(s => s.members);                                              // whose it is decides its kind
  const { top, others, shown } = cardResources(ownResources(t), t.res, picked);
  const box = usePlace(t.id);
  const { change, notice } = useTokenChange(t.id);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") closeQuick(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const save = (r: Resource, typed: string): boolean => {
    const res = table.getState().tokens[t.id]?.res ?? {};      // as it is by now: someone may just have changed another one
    const next = quickChange(res[r.id] ?? { v: null, m: null }, typed, r.kind === "bar");
    if (!next) return false;
    change({ res: { ...res, [r.id]: next } });
    return true;
  };

  return (
    <div ref={box} className="token-card quick-res" role="dialog" aria-label={tr("token.quickTitle", { name: t.name || tr("common.token") })}>
      <div className="token-card-head">
        <strong className="tc-title">{t.name || tr("common.token")}</strong>
        <button type="button" className="drawer-close" title={tr("common.close")} aria-label={tr("common.close")} onClick={closeQuick}>×</button>
      </div>
      {!resources.length && <p className="drawer-hint">{tr("token.loadingResources")}</p>}
      {top.map((r, i) => <Row key={r.id} resource={r} token={t} first={i === 0} save={typed => save(r, typed)} />)}
      {others.length > 0 && (
        <select className="select-dropdown res-more" aria-label={tr("token.otherResources")} value={shown?.id ?? ""}
                onChange={e => setPicked(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{tr("token.otherResources")}</option>
          {others.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      {shown && <Row key={shown.id} resource={shown} token={t} first save={typed => save(shown, typed)} />}
      <InlineNotice notice={notice} />
    </div>
  );
}

function Row({ resource: r, token: t, first, save }: { resource: Resource; token: Token; first: boolean; save: (typed: string) => boolean }) {
  const [typed, setTyped] = useState(""), [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (first) input.current?.focus(); }, [first]);
  const value = t.res?.[r.id], bar = r.kind === "bar";
  const now = value?.v ?? "–", shown = bar && value?.m !== null && value?.m !== undefined ? `${now} / ${value.m}` : String(now);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !typed.trim()) return;
    e.preventDefault();
    if (save(typed)) { setTyped(""); setWrong(false); } else setWrong(true);
  };
  return (
    <div className="res-row quick-row">
      <span className="res-name"><i style={{ background: r.color }} />{r.name}</span>
      <span className="quick-now">{shown}</span>
      <input ref={input} type="text" inputMode="text" className={wrong ? "session-input-text quick-in wrong" : "session-input-text quick-in"} maxLength={8}
             placeholder="-5 / +5" aria-label={tr("token.quickChange", { name: r.name })} aria-invalid={wrong || undefined}
             title={tr("token.quickHow")} value={typed} onChange={e => { setTyped(e.target.value); setWrong(false); }} onKeyDown={onKey} />
    </div>
  );
}
