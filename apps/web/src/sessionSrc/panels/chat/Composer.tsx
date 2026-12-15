// Composer.tsx — where you write. Enter sends, Shift+Enter makes a new line. "/r 1d20+5" rolls dice (on the server); the /r button
// starts a roll or rolls what you've typed; with the eye shut, only those who run the table see it (like "/gm"). While you write commands and @names, Tab takes the suggestion (arrows choose).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CHECK_EXAMPLE, LIMITS, aimedRoll, checkRoll, rollemGroups, handlesOf, seesHidden } from "@criticaltable/shared";
import diceIcon from "../../../../assets/diceIcon.png";
import attackIcon from "../../../../assets/attackIcon.png";
import attackWaitIcon from "../../../../assets/attackWaitIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { useAction } from "../../../ui/useAction";
import { say } from "../../store/actions";
import { aim, hideAim, mayEdit, pointAt, table } from "../../store/tableStore";
import { TargetRoll } from "./TargetRoll";
import { CastPanel } from "./CastPanel";
import { useLight, useTable } from "../../store/useTable";
import { knownEffects } from "../adventure/Effects";
import { suggest, take, type Names, type Suggestion } from "./suggest";
import { t as tr } from "../../../i18n/i18n";

function useNames(): Names {
  const tokens = useTable(s => s.tokens), members = useTable(s => s.members), rolls = useTable(s => s.system.rolls);
  const role = useTable(s => s.role);
  return useMemo(() => {
    const list = Object.values(tokens), all = handlesOf(list);
    return { all, mine: all.filter(h => mayEdit(tokens[h.id]!)), people: members.map(m => m.name), effects: knownEffects(list), rolls };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mayEdit depends on the role
  }, [tokens, members, role, rolls]);
}

export function Composer({ open }: { open: boolean }) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState(-1);                  // chosen with the arrows
  const [shut, setShut] = useState(true);                    // Escape, or it was taken
  const runs = useTable(s => seesHidden(s.role));
  const [eyeShut, setEyeShut] = useState(false);
  const secret = runs && eyeShut;
  const box = useRef<HTMLTextAreaElement>(null);
  const moveTo = useRef<number | null>(null);
  const names = useNames(), listId = useId(), aiming = useTable(s => s.aiming), casting = useTable(s => s.casting), waiting = useTable(s => !!s.aiming && s.aimHidden), light = useLight();
  useEffect(() => { if (open) box.current!.focus(); }, [open]);
  useLayoutEffect(() => {
    if (moveTo.current === null) return;
    box.current!.setSelectionRange(moveTo.current, moveTo.current);
    moveTo.current = null;
  }, [text]);

  const found = useMemo(() => (shut || !open ? null : suggest(text, caret, names)), [shut, open, text, caret, names]);
  const items = found?.items ?? [], at = Math.min(Math.max(picked, 0), items.length - 1);
  const token = items[at]?.token ?? null;
  useEffect(() => { pointAt(token); return () => pointAt(null); }, [token]);

  const write = (next: string, where: number) => {
    setText(next);
    setCaret(where);
    setPicked(-1);
    setShut(false);
  };
  const accept = (s: Suggestion) => {
    const t = take(text, caret, found!.from, s);
    moveTo.current = t.caret;
    write(t.text, t.caret);
    box.current!.focus();
  };

  const { run, busy, notice } = useAction(async (what: string) => {
    if (!what.trim()) return { kind: "info", text: tr("chat.writeSomethingFirst") };
    const typed = text, signed = aimedRoll(what);
    if (signed && light) return { kind: "info", text: tr("table.lightNoTargets") };
    if (signed) {                                                            // "/r atk", "/r heal", "/r save": the pop-up
      aim({ ...signed, secret });
      setText(now => (now === typed ? "" : now));
      return;
    }
    setShut(true);
    // Rollem (Discord): "[2d20dl1+5 Sword] [2d6+3 damage]", or after "/r" or "/gm": one roll each
    const rm = /^(?:\/(r|roll|gm)\s+)?(\[[^]*)$/i.exec(what.trim()), groups = rm ? rollemGroups(rm[2]!) : null;
    if (groups) for (const g of groups) await say(`/${rm![1]?.toLowerCase() === "gm" ? "gm" : "r"} ${g.dice}${g.label ? ` ${g.label}` : ""}`, secret);
    else await say(what, secret);
    setText(now => (now === typed ? "" : now));           // unless you're already writing the next one
    box.current!.focus();
  }, err => err.message);

  /** Starts a "/r" roll, or rolls what's typed. */
  const roll = () => {
    const v = text.trim();
    if (!v || v === "/r") { moveTo.current = 3; write("/r ", 3); box.current!.focus(); return; }
    void run(/^\/(r|roll|gm)\b/i.test(v) ? v : `/r ${v}`);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (items.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        return setPicked(picked < 0 ? (step > 0 ? Math.min(1, items.length - 1) : items.length - 1) : (picked + step + items.length) % items.length);
      }
      if ((e.key === "Tab" && !e.shiftKey) || (e.key === "Enter" && picked >= 0)) { e.preventDefault(); return accept(items[at]!); }
      if (e.key === "Escape") { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); return setShut(true); }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void run(text); }
  };

  return (
    <div className="chat-composer">
      {casting && !light && <CastPanel key={casting.id} at={casting} />}
      {aiming && !light && <TargetRoll key={`${aiming.way}${aiming.dice}${aiming.label}${aiming.roller ?? ""}${aiming.hit ?? ""}`} at={aiming} />}
      {items.length > 0 && (
        <ul className="chat-suggest" id={listId} role="listbox" aria-label={tr("chat.suggestions")}>
          {items.map((s, i) => (
            <li key={s.label} id={`${listId}-${i}`} role="option" aria-selected={i === at} className={i === at ? "active" : ""}
                onMouseDown={e => { e.preventDefault(); accept(s); }} onMouseEnter={() => setPicked(i)}>
              <span>{s.label}</span>{s.hint && <small>{s.hint}</small>}
            </li>
          ))}
        </ul>
      )}
      <textarea ref={box} className={secret ? "session-input-text chat-input secret" : "session-input-text chat-input"} rows={2} maxLength={LIMITS.chatText} placeholder={tr("chat.messageOrRoll", { roll: checkRoll(names.rolls, CHECK_EXAMPLE[names.rolls.way]) })}
                aria-label={tr("account.message")} role="combobox" aria-expanded={items.length > 0} aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={items.length ? `${listId}-${at}` : undefined}
                value={text} onChange={e => write(e.target.value, e.target.selectionStart)} onSelect={e => setCaret(e.currentTarget.selectionStart)}
                onBlur={() => setShut(true)} onKeyDown={onKey} />
      <p className="chat-status" role="status" data-kind={notice?.kind}>{notice?.text}</p>
      <div className="chat-actions" data-tour="dice">
        <IconButton icon={diceIcon} className="icon-button chat-roll" title={tr("chat.diceCommands")} aria-label={tr("chat.rollDice")} disabled={busy} onClick={roll} />
        {!light && (waiting
          ? <IconButton icon={attackWaitIcon} className="icon-button chat-roll" title={tr("chat.backToRoll")} onClick={() => hideAim(false)} />
          : <IconButton icon={attackIcon} className="icon-button chat-roll" title={tr("chat.hurt")} disabled={busy} onClick={() => aim({ way: "hurt", dice: "", label: "", secret })} />)}
        {runs && (
          <button type="button" className="chat-eye" aria-pressed={secret} title={secret ? tr("chat.onlyThoseWhoRun") : tr("chat.everyoneSeesRolls")}
                  aria-label={tr("chat.rollSecret")} onClick={() => setEyeShut(!eyeShut)}><i className={secret ? "eye shut" : "eye"} /></button>
        )}
        <button type="button" className="gold-button chat-send" disabled={busy} onClick={() => void run(text)}>{tr("account.send")}</button>
      </div>
    </div>
  );
}
