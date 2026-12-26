// MacroForm.tsx — the window that makes or changes a macro: its name, looks and lines, and for a shared one the kinds of token it's
// for. Used by the chat's bar (MacroBar.tsx) and by the system workshop, whose macros are always shared (Macros.tsx).
import { useState } from "react";
import { MACROS, TOKEN_KINDS, someKinds, type MacroDraft, type TokenKind } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { Modal } from "../../../ui/Modal";
import { useAction } from "../../../ui/useAction";
import { KindToggles } from "../tokens/KindToggles";

const DEFAULT_COLOR = "#a67c00";

type Props = {
  /** the one to change; null: a new one */
  macro: MacroDraft | null;
  /** what a new one starts from */
  from?: { name: string; line: string } | null;
  /** may be shared: "ask" (a box to tick), "always", or not at all */
  share: "ask" | "always" | "no";
  /** closes the window once done; what it throws is shown */
  save: (m: MacroDraft) => Promise<void> | void;
  remove?: () => Promise<void> | void;
  /** `at` of `of`, among those beside it */
  place?: { at: number; of: number; move: (step: number) => Promise<void> | void };
  onClose: () => void;
};

export function MacroForm({ macro, from, share, save, remove, place, onClose }: Props) {
  const [name, setName] = useState(macro?.name ?? from?.name ?? ""), [icon, setIcon] = useState(macro?.icon ?? "");
  const [color, setColor] = useState(macro?.color ?? null), [text, setText] = useState(macro?.lines.join("\n") ?? from?.line ?? "");
  const [ticked, setTicked] = useState(!!macro?.shared), [kinds, setKinds] = useState<TokenKind[]>(macro?.for ?? [...TOKEN_KINDS]);
  const shared = share === "always" || ticked;
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const { run, busy, notice } = useAction(async () => {
    await save({ name, icon, color, lines, ...(shared ? { shared, for: someKinds(kinds) } : {}) });
    onClose();
  }, err => err.message);
  const move = useAction(async (step: number) => { await place?.move(step); }, err => err.message);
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
      {share !== "no" && (
        <div className="macro-share">
          {share === "ask" && <label><input type="checkbox" checked={ticked} onChange={e => setTicked(e.target.checked)} /> {tr("macros.share")}</label>}
          {shared && <KindToggles keepOne on={kinds} onChange={setKinds} label={tr("macros.shareWith")} />}
        </div>
      )}
      <InlineNotice notice={notice ?? move.notice} />
      <div className="macro-editor-actions">
        {macro && remove && (
          <ActionButton className="red-button btn-compact" confirm={{ question: tr("macros.deleteAsk", { name: macro.name }), yes: tr("common.delete") }}
                        act={async () => { await remove(); onClose(); }}>{tr("common.delete")}</ActionButton>
        )}
        {macro && place && <>
          <button type="button" className="fw-btn" title={tr("macros.left")} aria-label={tr("macros.left")} disabled={place.at <= 0 || move.busy} onClick={() => void move.run(-1)}>‹</button>
          <button type="button" className="fw-btn" title={tr("macros.right")} aria-label={tr("macros.right")} disabled={place.at < 0 || place.at >= place.of - 1 || move.busy} onClick={() => void move.run(1)}>›</button>
        </>}
        <button type="button" className="gold-button btn-compact macro-save" disabled={busy || !name.trim() || !lines.length} onClick={() => void run()}>{tr("common.save")}</button>
      </div>
    </Modal>
  );
}
