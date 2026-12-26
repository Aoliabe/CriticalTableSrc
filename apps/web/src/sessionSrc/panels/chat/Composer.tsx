// Composer.tsx — where you write. Enter sends, Shift+Enter makes a new line. "/r 1d20+5" rolls dice (on the server); the /r button
// starts a roll or rolls what you've typed; with the eye shut, only those who run the table see it (like "/gm"). While you write commands and @names, Tab takes the suggestion (arrows choose).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { CHECK_EXAMPLE, LIMITS, checkRoll, readAttack, readName, handlesOf, seesHidden, type Handle, type Macro } from "@criticaltable/shared";
import diceIcon from "../../../../assets/diceIcon.png";
import attackIcon from "../../../../assets/attackIcon.png";
import attackWaitIcon from "../../../../assets/attackWaitIcon.png";
import targetIcon from "../../../../assets/targetIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { useAction } from "../../../ui/useAction";
import { aim, hideAim, mayEdit, pointAt, setTargets } from "../../store/tableStore";
import { attacksOfToken } from "../sheets/sheetValues";
import { TargetRoll } from "./TargetRoll";
import { MacroBar } from "./MacroBar";
import { MacroAsk } from "./MacroAsk";
import { runMacro } from "./runMacro";
import { sendLine } from "./send";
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

/** The attacks of the token an attack command names, to suggest them. */
function useAttacks(text: string, mine: Handle[], off: boolean): string[] | undefined {
  const rest = off ? undefined : readAttack(text)?.rest, who = rest === undefined ? [] : readName(rest, mine).who, id = who.length === 1 ? who[0]!.id : null;
  const [found, setFound] = useState<{ id: string; attacks: string[] } | null>(null);
  useEffect(() => {
    if (!id) return;
    let here = true;
    attacksOfToken(id).then(a => { if (here) setFound({ id, attacks: a.map(x => x.label) }); }, () => {});     // none to suggest: sending it says why
    return () => { here = false; };
  }, [id]);
  return useMemo(() => (off ? undefined : found && found.id === id ? found.attacks : []), [off, found, id]);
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
  const known = useNames(), listId = useId(), aiming = useTable(s => s.aiming), casting = useTable(s => s.casting), waiting = useTable(s => !!s.aiming && s.aimHidden), light = useLight(), marked = useTable(s => s.targets.filter(id => s.tokens[id]).length);
  const attacks = useAttacks(text, known.mine, light), names = useMemo(() => (attacks ? { ...known, attacks } : known), [known, attacks]);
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
    const typed = text;
    setShut(true);
    const went = await sendLine(what, secret);
    setText(now => (now === typed ? "" : now));           // unless you're already writing the next one
    if (went === "sent") box.current!.focus();
  }, err => err.message);

  const [asking, setAsking] = useState<ComponentProps<typeof MacroAsk> | null>(null);      // what a macro asks before it's sent
  const macro = useAction((m: Macro) => runMacro(m, secret, questions => new Promise(answer =>
    setAsking({ name: m.name, questions, done: a => { setAsking(null); answer(a); } }))), err => err.message), said = notice ?? macro.notice;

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
      {aiming && !light && <TargetRoll key={`${aiming.way}${aiming.dice}${aiming.label}${aiming.roller ?? ""}${aiming.hit ?? ""}${aiming.extra ?? ""}${aiming.resisted ?? ""}${aiming.setup?.effects?.[0]?.name ?? ""}`} at={aiming} />}
      {!aiming && !light && marked > 0 && (
        <p className="chat-marked"><img src={targetIcon} alt="" /> {tr(marked === 1 ? "chat.targetMarked" : "chat.targetsMarked", { n: marked })}
          <button type="button" className="drawer-close" title={tr("chat.unmarkTargets")} aria-label={tr("chat.unmarkTargets")} onClick={() => setTargets([])}>×</button></p>
      )}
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
      <MacroBar busy={macro.busy} run={m => void macro.run(m)} />
      {asking && <MacroAsk {...asking} />}
      <textarea ref={box} className={secret ? "session-input-text chat-input secret" : "session-input-text chat-input"} rows={2} maxLength={LIMITS.chatText} placeholder={tr("chat.messageOrRoll", { roll: checkRoll(names.rolls, CHECK_EXAMPLE[names.rolls.way]) })}
                aria-label={tr("account.message")} role="combobox" aria-expanded={items.length > 0} aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={items.length ? `${listId}-${at}` : undefined}
                value={text} onChange={e => write(e.target.value, e.target.selectionStart)} onSelect={e => setCaret(e.currentTarget.selectionStart)}
                onBlur={() => setShut(true)} onKeyDown={onKey} />
      <p className="chat-status" role="status" data-kind={said?.kind}>{said?.text}</p>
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
