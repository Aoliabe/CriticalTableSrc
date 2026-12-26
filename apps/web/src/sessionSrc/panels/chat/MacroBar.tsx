// MacroBar.tsx — your macros at this table and those shared with it, as buttons above the chat box: a click sends a macro's lines
// (runMacro.ts). "+" makes one, and so does a roll in the chat (macroDraft); with ✎ on, a click opens the macro to change
// it, or, on a shared one that isn't yours to change, hides it from your bar or puts it back.
import { useEffect, useState, useSyncExternalStore } from "react";
import { forKind, plays, runsTable, type Macro } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { api } from "../../../shared/api";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { onSelect, selectedToken } from "../../engine/tokens/selection";
import { socket } from "../../network/sockets";
import { draftMacro, kindHere, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { MacroForm } from "./MacroForm";
import { macroToken } from "./runMacro";

type Props = { busy: boolean; run: (m: Macro) => void };
type List = { macros: Macro[] };

export function MacroBar(props: Props) {
  const role = useTable(s => s.role);
  return plays(role) ? <Bar {...props} /> : null;                     // spectators don't roll
}

function Bar({ busy, run }: Props) {
  const base = `/api/session-macros/${encodeURIComponent(table.getState().sessionId)}`;
  const { data, setData, reload } = useLoad(() => api.get<List>(base), [base]);
  const [pencil, setPencil] = useState(false), [open, setOpen] = useState<Macro | "new" | null>(null);
  const made = useTable(s => s.macroDraft), runs = useTable(s => runsTable(s.role));
  useSyncExternalStore(onSelect, selectedToken);             // whose macros they are now
  const kind = useTable(() => { const t = macroToken(); return t && kindHere(t); });
  useEffect(() => {
    const again = () => void reload();
    socket.on("macros:changed", again);
    socket.on("connect", again);
    return () => { socket.off("macros:changed", again); socket.off("connect", again); };
  }, [reload]);
  useEffect(() => () => draftMacro(null), []);
  const macros = data?.macros ?? [], mine = (m: Macro) => !m.shared || runs;
  const changing = pencil && macros.length > 0, seen = macros.filter(m => mine(m) || !m.hidden);      // those who run it see them all
  const offered = changing ? macros : runs && !kind ? seen : kind ? forKind(seen, kind) : seen.filter(m => !m.for);
  const hide = useAction(async (m: Macro) => { setData(await api.post<List>(`${base}/${m.id}/hidden`, { hidden: !m.hidden })); }, err => err.message);
  const press = (m: Macro) => (!changing ? run(m) : mine(m) ? setOpen(m) : void hide.run(m));
  const hint = (m: Macro) => (!changing ? m.lines.join("\n") : tr(mine(m) ? "macros.change" : m.hidden ? "macros.show" : "macros.hide", { name: m.name }));
  const close = () => { setOpen(null); draftMacro(null); };
  return (
    <div className={changing ? "macro-bar changing" : "macro-bar"} role="toolbar" aria-label={tr("macros.macros")}>
      {offered.map(m => (
        <button key={m.id} type="button" className={`macro-button${m.shared ? " shared" : ""}${changing && !mine(m) && m.hidden ? " out" : ""}`} disabled={changing ? hide.busy : busy} style={m.color ? { borderColor: m.color } : undefined}
                title={[hint(m), m.shared && tr("macros.isShared")].filter(Boolean).join("\n")} aria-pressed={changing && !mine(m) ? !m.hidden : undefined} onClick={() => press(m)}>
          {m.icon && <span aria-hidden="true">{m.icon}</span>}{m.name}
        </button>
      ))}
      <button type="button" className="macro-button macro-tool" title={tr("macros.new")} aria-label={tr("macros.new")} disabled={!data} onClick={() => setOpen("new")}>
        {macros.length ? "+" : `+ ${tr("macros.macro")}`}
      </button>
      {macros.length > 0 && (
        <button type="button" className={changing ? "macro-button macro-tool on" : "macro-button macro-tool"} title={tr("macros.changeThem")} aria-label={tr("macros.changeThem")}
                aria-pressed={changing} onClick={() => setPencil(!changing)}>✎</button>
      )}
      <InlineNotice notice={hide.notice} />
      {(open || made) && <Editor key={open && open !== "new" ? open.id : "new"} macro={open === "new" ? null : open} from={made} macros={macros} runs={runs} base={base}
                                 changed={setData} onClose={close} />}
    </div>
  );
}

type EditorProps = { macro: Macro | null; /** a roll to start from */ from: { name: string; line: string } | null; macros: Macro[]; runs: boolean; base: string; changed: (l: List) => void; onClose: () => void };
function Editor({ macro, from, macros, runs, base, changed, onClose }: EditorProps) {
  const beside = macros.filter(m => !!m.shared === !!macro?.shared), at = macro ? beside.findIndex(m => m.id === macro.id) : -1;
  const move = async (step: number) => {
    const ids = beside.map(m => m.id);
    [ids[at], ids[at + step]] = [ids[at + step]!, ids[at]!];
    changed(await api.post<List>(`${base}/order`, { ids }));
  };
  return (
    <MacroForm macro={macro} from={from} share={runs ? "ask" : "no"} onClose={onClose} place={{ at, of: beside.length, move }}
               save={async draft => changed(await (macro ? api.patch<List>(`${base}/${macro.id}`, draft) : api.post<List>(base, draft)))}
               remove={async () => changed(await api.delete<List>(`${base}/${macro!.id}`))} />
  );
}
