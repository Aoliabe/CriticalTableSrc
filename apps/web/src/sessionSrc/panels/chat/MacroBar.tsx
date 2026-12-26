// MacroBar.tsx — your macros at this table and those shared with it, as buttons above the chat box: a click sends a macro's lines
// (runMacro.ts). "+" makes one, and so does a roll in the chat (macroDraft); with ✎ on, a click opens the macro to change it.
import { useEffect, useState, useSyncExternalStore } from "react";
import { MACROS, TOKEN_KINDS, forKind, plays, runsTable, someKinds, type Macro, type MacroDraft, type TokenKind } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { api } from "../../../shared/api";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { Modal } from "../../../ui/Modal";
import { useAction } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { onSelect, selectedToken } from "../../engine/tokens/selection";
import { socket } from "../../network/sockets";
import { draftMacro, kindHere, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { KindToggles } from "../tokens/KindToggles";
import { macroToken } from "./runMacro";

type Props = { busy: boolean; run: (m: Macro) => void };
type List = { macros: Macro[] };
const DEFAULT_COLOR = "#a67c00";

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
  const changing = pencil && macros.some(mine), offered = changing || (runs && !kind) ? macros : kind ? forKind(macros, kind) : macros.filter(m => !m.for);
  const close = () => { setOpen(null); draftMacro(null); };
  return (
    <div className={changing ? "macro-bar changing" : "macro-bar"} role="toolbar" aria-label={tr("macros.macros")}>
      {offered.map(m => (
        <button key={m.id} type="button" className={m.shared ? "macro-button shared" : "macro-button"} disabled={changing ? !mine(m) : busy} style={m.color ? { borderColor: m.color } : undefined}
                title={[changing && mine(m) ? tr("macros.change", { name: m.name }) : m.lines.join("\n"), m.shared && tr("macros.isShared")].filter(Boolean).join("\n")} onClick={() => (changing ? setOpen(m) : run(m))}>
          {m.icon && <span aria-hidden="true">{m.icon}</span>}{m.name}
        </button>
      ))}
      <button type="button" className="macro-button macro-tool" title={tr("macros.new")} aria-label={tr("macros.new")} disabled={!data} onClick={() => setOpen("new")}>
        {macros.length ? "+" : `+ ${tr("macros.macro")}`}
      </button>
      {macros.some(mine) && (
        <button type="button" className={changing ? "macro-button macro-tool on" : "macro-button macro-tool"} title={tr("macros.changeThem")} aria-label={tr("macros.changeThem")}
                aria-pressed={changing} onClick={() => setPencil(!changing)}>✎</button>
      )}
      {(open || made) && <Editor key={open && open !== "new" ? open.id : "new"} macro={open === "new" ? null : open} from={made} macros={macros} runs={runs} base={base}
                                 changed={setData} onClose={close} />}
    </div>
  );
}

type EditorProps = { macro: Macro | null; /** a roll to start from */ from: { name: string; line: string } | null; macros: Macro[]; runs: boolean; base: string; changed: (l: List) => void; onClose: () => void };
function Editor({ macro, from, macros, runs, base, changed, onClose }: EditorProps) {
  const [name, setName] = useState(macro?.name ?? from?.name ?? ""), [icon, setIcon] = useState(macro?.icon ?? "");
  const [color, setColor] = useState(macro?.color ?? null), [text, setText] = useState(macro?.lines.join("\n") ?? from?.line ?? "");
  const [shared, setShared] = useState(!!macro?.shared), [kinds, setKinds] = useState<TokenKind[]>(macro?.for ?? [...TOKEN_KINDS]);
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const { run, busy, notice } = useAction(async () => {
    const draft: MacroDraft = { name, icon, color, lines, ...(shared ? { shared, for: someKinds(kinds) } : {}) };
    changed(await (macro ? api.patch<List>(`${base}/${macro.id}`, draft) : api.post<List>(base, draft)));
    onClose();
  }, err => err.message);
  const beside = macros.filter(m => !!m.shared === !!macro?.shared), at = macro ? beside.findIndex(m => m.id === macro.id) : -1;
  const move = useAction(async (step: number) => {
    const ids = beside.map(m => m.id);
    [ids[at], ids[at + step]] = [ids[at + step]!, ids[at]!];
    changed(await api.post<List>(`${base}/order`, { ids }));
  }, err => err.message);
  const title = macro ? tr("macros.change", { name: macro.name }) : tr("macros.new");
  return (
    <Modal label={title} onClose={onClose} className="modal-content macro-editor">
      <h3 className="modal-title">{title}</h3>
      <div className="macro-looks">
        <label className="macro-name">{tr("common.name")}
          <input className="session-input-text" value={name} maxLength={MACROS.name} autoFocus onChange={e => setName(e.target.value)} />
        </label>
        <label>{tr("macros.icon")}
          <input className="session-input-text macro-icon" value={icon} maxLength={MACROS.icon} placeholder="⚔" onChange={e => setIcon(e.target.value)} />
        </label>
        <label>{tr("macros.color")}
          <input type="color" value={color ?? DEFAULT_COLOR} onChange={e => setColor(e.target.value)} />
        </label>
      </div>
      <label>{tr("macros.lines", { n: MACROS.lines })}
        <textarea className="session-input-text" rows={5} value={text} spellCheck={false} placeholder={"/r 1d20+%Initiative\n/r attack:@me:Longsword"}
                  onChange={e => setText(e.target.value)} />
      </label>
      <p className="drawer-hint">{tr("macros.hint")}<br />{tr("macros.hintAsk")}</p>
      {runs && (
        <div className="macro-share">
          <label><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} /> {tr("macros.share")}</label>
          {shared && <KindToggles keepOne on={kinds} onChange={setKinds} label={tr("macros.shareWith")} />}
        </div>
      )}
      <InlineNotice notice={notice ?? move.notice} />
      <div className="macro-editor-actions">
        {macro && <>
          <ActionButton className="red-button btn-compact" confirm={{ question: tr("macros.deleteAsk", { name: macro.name }), yes: tr("common.delete") }}
                        act={async () => { changed(await api.delete<List>(`${base}/${macro.id}`)); onClose(); }}>{tr("common.delete")}</ActionButton>
          <button type="button" className="fw-btn" title={tr("macros.left")} aria-label={tr("macros.left")} disabled={at <= 0 || move.busy} onClick={() => void move.run(-1)}>‹</button>
          <button type="button" className="fw-btn" title={tr("macros.right")} aria-label={tr("macros.right")} disabled={at < 0 || at >= beside.length - 1 || move.busy} onClick={() => void move.run(1)}>›</button>
        </>}
        <button type="button" className="gold-button btn-compact macro-save" disabled={busy || !name.trim() || !lines.length} onClick={() => void run()}>{tr("common.save")}</button>
      </div>
    </Modal>
  );
}
