// MacroAsk.tsx — what a macro asks before it's sent (?{Question|default}, ?{Question|A|B}): all of it in one small window.
import { useState } from "react";
import { MACROS } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import type { Question } from "../../../shared/macroLines";
import { Modal } from "../../../ui/Modal";

/** `done`: the answers, in the questions' order; null when it's closed. */
export function MacroAsk({ name, questions, done }: { name: string; questions: Question[]; done: (answers: string[] | null) => void }) {
  const [answers, setAnswers] = useState(() => questions.map(q => q.options[0] ?? ""));
  const put = (i: number, v: string) => setAnswers(a => a.map((x, k) => (k === i ? v : x)));
  return (
    <Modal label={name} onClose={() => done(null)} className="modal-content macro-ask">
      <h3 className="modal-title">{name}</h3>
      <form onSubmit={e => { e.preventDefault(); done(answers); }}>
        {questions.map((q, i) => (
          <label key={q.text}>{q.text}
            {q.options.length > 1
              ? <select className="select-dropdown" autoFocus={!i} value={answers[i]} onChange={e => put(i, e.target.value)}>
                  {[...new Set(q.options)].map(o => <option key={o} value={o}>{o || "—"}</option>)}
                </select>
              : <input className="session-input-text" autoFocus={!i} maxLength={MACROS.line} value={answers[i]} onFocus={e => e.target.select()} onChange={e => put(i, e.target.value)} />}
          </label>
        ))}
        <div className="macro-editor-actions">
          <button type="button" className="grey-button btn-compact" onClick={() => done(null)}>{tr("common.cancel")}</button>
          <button type="submit" className="gold-button btn-compact macro-save">{tr("account.send")}</button>
        </div>
      </form>
    </Modal>
  );
}
