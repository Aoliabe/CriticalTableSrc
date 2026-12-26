// TokenCard.tsx — the small card next to a token (double-click): name, resources, size, notes, its sheet's switches, remove.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canAddEffects, type AimWay, type Character, type Token } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { ActionButton } from "../../../ui/ActionButton";
import { IconButton } from "../../../ui/IconButton";
import attackIcon from "../../../../assets/attackIcon.png";
import healIcon from "../../../../assets/healIcon.png";
import effectIcon from "../../../../assets/effectIcon.png";
import saveIcon from "../../../../assets/onlyJesusSavesIcon.png";
import initiativeIcon from "../../../../assets/initiativeIcon.png";
import targetIcon from "../../../../assets/targetIcon.png";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useLoad } from "../../../ui/useLoad";
import { onView } from "../../engine/camera";
import { screenBox } from "../../engine/tokens/nodes";
import { linkCharacter, removeToken, rollInitiative, say } from "../../store/actions";
import { socket } from "../../network/sockets";
import { aim, closeCard, kindHere, mayEdit, openChat, openDetails, openSheet, ownSheet, table, toggleTarget } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { Effects } from "../adventure/Effects";
import { HideButton } from "./HideButton";
import { myCharacters } from "./myCharacters";
import { fillToken, sheetInitiative, switchesOf, type Switch } from "../sheets/sheetValues";
import { useAction } from "../../../ui/useAction";
import { NameField, NotesField, SizeField, TokenResources, isBlurred, useTokenChange } from "./fields";
import { t as tr } from "../../../i18n/i18n";

export function TokenCard() {
  const token = useTable(s => (s.card ? s.tokens[s.card] : undefined));
  return token ? <Card key={token.id} token={token} /> : null;
}

/** Next to its token, inside the window. */
export function usePlace(id: string) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = screenBox(id), c = card.current;
      if (!r || !c) return;
      let left = r.right + 12, top = r.top;
      if (left + c.offsetWidth > innerWidth - 8) left = Math.max(8, r.left - c.offsetWidth - 12);
      if (top + c.offsetHeight > innerHeight - 8) top = Math.max(8, innerHeight - c.offsetHeight - 8);
      c.style.left = `${left}px`;
      c.style.top = `${top}px`;
    };
    place();
    const stop = onView(place);
    window.addEventListener("resize", place);
    return () => { stop(); window.removeEventListener("resize", place); };
  }, [id]);
  return card;
}

function Card({ token: t }: { token: Token }) {
  useTable(s => s.role);                                     // may change what you may do
  const light = useLight();                                  // a light table: no sheets
  const editable = mayEdit(t);
  const card = usePlace(t.id);
  const { change, notice } = useTokenChange(t.id);
  const fields = { token: t, editable, change, prefix: "tc" } as const;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".modal-open")) closeCard(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={card} className="token-card" role="dialog" aria-label={tr("token.tokenDetails")}>
      <div className="token-card-head">
        <strong className="tc-title">{t.name || tr("common.token")}</strong>
        <RollIcons token={t} editable={editable} />
        <button type="button" className="drawer-close" title={tr("common.close")} aria-label={tr("common.close")} onClick={closeCard}>×</button>
      </div>
      <div className="tc-cols">
        <div className="tc-main">
          <NameField {...fields} autoFocus={editable} />
          <div className="tc-res"><TokenResources {...fields} pinnedOnly /></div>
          <Effects token={t} />
          <SizeField {...fields} />
          {!isBlurred(t) && <NotesField {...fields} />}
        </div>
        {t.character && <Switches token={t} editable={editable} />}
      </div>
      <InlineNotice notice={notice} />
      <div className="tc-actions">
        <HideButton token={t} />
        {!light && <SheetButton token={t} editable={editable} />}
        <button type="button" className="grey-button btn-compact tc-more" title={tr("token.imageFramingAllDetails")}
                onClick={() => openDetails(t.id)}>{tr("token.more")}</button>
        <ActionButton className="red-button btn-compact tc-remove" disabled={!editable} confirm={{ question: tr(ownSheet(t) ? "token.removeFromTableSheet" : "token.removeFromTable"), yes: tr("common.remove") }}
                      act={() => removeToken(t.id)}>{tr("common.remove")}</ActionButton>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ "/r atk", "/r heal", "/r effect", "/r save" from the card
/** Opens the chat's roll pop-up: your own character's token rolls it; anyone else's token is its target. */
function RollIcons({ token: t, editable }: { token: Token; editable: boolean }) {
  const canEffect = useTable(s => canAddEffects(s.role) && (s.system.effects ?? []).length > 0), light = useLight(), marked = useTable(s => s.targets.includes(t.id));
  /** Initiative: what its sheet says (read now if not yet), else the token's own roll; the server adds the game's main dice. */
  const init = useAction(async () => {
    if (t.character) await sheetInitiative(t.id).catch(err => console.warn("The sheet's initiative:", err));
    await rollInitiative(t.id, table.getState().sheetInit[t.id] ?? t.initRoll ?? "");
  }, err => err.message);
  const rolls = (way: AimWay) => {
    const own = editable && !!t.character;
    aim({ way, dice: "", label: "", secret: false, roller: own ? t.id : undefined });
    if ((!own || way === "effect") && way !== "save") toggleTarget(t.id);
    openChat(true);
    closeCard();
  };
  return (
    <span className="tc-rolls">
      {!light && <>                                             {/* a light table: no rolls on targets */}
        <IconButton icon={attackIcon} title={tr("chat.hurt")} onClick={() => rolls("hurt")} />
        <IconButton icon={healIcon} title={tr("chat.heal")} onClick={() => rolls("heal")} />
        {canEffect && <IconButton icon={effectIcon} title={tr("chat.effects")} onClick={() => rolls("effect")} />}
        <IconButton icon={saveIcon} title={tr("chat.save")} onClick={() => rolls("save")} />
        <IconButton icon={targetIcon} className={marked ? "icon-button tc-target on" : "icon-button tc-target"} title={tr(marked ? "token.unmarkTarget" : "token.markTarget")} aria-pressed={marked} onClick={() => toggleTarget(t.id)} />
      </>}
      {editable && <IconButton icon={initiativeIcon} title={tr("adventure.rollInitiativeFor", { name: t.name || tr("common.token") })}
                               disabled={init.busy} onClick={() => void init.run()} />}
      <InlineNotice notice={init.notice} />
    </span>
  );
}

// ------------------------------------------------------------------ the sheet's switches, turned on and off from here
function Switches({ token: t, editable }: { token: Token; editable: boolean }) {
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const changed = (d: { character: number }) => { if (d.character === t.character) setAgain(n => n + 1); };
    socket.on("sheet:values", changed);
    return () => { socket.off("sheet:values", changed); };
  }, [t.character]);
  const { data } = useLoad(() => switchesOf(t.id).catch(() => null), [t.character, again]);
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  useEffect(() => setTurned({}), [data]);
  const { run, notice } = useAction(async (e: Switch, on: boolean) => {
    setTurned(x => ({ ...x, [e.id]: on }));
    await data!.save(e.id, on);
    void say(tr(on ? "sheets.turnedOn" : "sheets.turnedOff", { name: t.name || tr("common.token"), entry: e.label })).catch(() => undefined);
  }, err => { setTurned({}); return err.message; });
  if (!data?.switches.length && !data?.pins.length) return null;
  return (
    <div className="tc-switches">
      {editable && data.pins.length > 0 && (
        <ul className="tc-pins">
          {data.pins.map(e => (
            <li key={e.id}><button type="button" className="tc-pin" title={tr("sheets.usePinned")} onClick={() => data.pick(e.id)}>{e.label}</button></li>
          ))}
        </ul>
      )}
      <ul>
        {data.switches.map(e => {
          const on = turned[e.id] ?? e.on;
          return (
            <li key={e.id}>
              {editable
                ? <button type="button" className={on ? "json-box json-switch on" : "json-box json-switch"} aria-pressed={on} title={tr(on ? "sheets.turnOff" : "sheets.turnOn")}
                          onClick={() => void run(e, !on)}>{on ? "●" : "○"}</button>
                : <span className={on ? "json-box on" : "json-box"}>{on ? "●" : "○"}</span>}
              <span>{e.label}</span>
            </li>
          );
        })}
      </ul>
      <InlineNotice notice={notice} />
    </div>
  );
}

// ------------------------------------------------------------------ the character behind it
/** Opens the sheet if there is one; otherwise the token's owner can link one of their characters. */
function SheetButton({ token: t, editable }: { token: Token; editable: boolean }) {
  const mine = useTable(s => s.loggedIn && t.owner === s.myKey);
  const [linking, setLinking] = useState(false);
  if (t.character)
    return <button type="button" className="gold-button btn-compact tc-sheet" title={tr("token.openCharacterSSheet")} onClick={() => openSheet(t.id)}>{tr("characters.sheet")}</button>;
  if (!editable || !mine) return null;
  if (linking) return <LinkCharacter token={t} done={() => setLinking(false)} />;
  return <button type="button" className="grey-button btn-compact tc-sheet" title={tr("token.giveTokenCharacterSheet")}
                 onClick={() => setLinking(true)}>{tr("token.linkCharacter")}</button>;
}

/** One of yours, or a new one made from this token. */
export function LinkCharacter({ token: t, done, opens = true }: { token: Token; done: () => void; /** opens the sheet once linked */ opens?: boolean }) {
  const { data } = useLoad(() => myCharacters(true), []);
  const [picked, setPicked] = useState("");
  const link = async () => {
    if (!picked) return { kind: "info", text: tr("token.pickCharacterFirst") } as const;
    let id = Number(picked);
    if (picked === "new") {
      const made = await api.post<{ character: Character }>("/api/characters", { name: t.name || tr("token.newCharacter"), portrait: t.asset.lib ?? null, forToken: kindHere(t) === "monster" });
      id = made.character.id;
      void myCharacters(true);
    }
    await linkCharacter(t.id, id);
    fillToken(t.id).catch(err => console.warn("The sheet's values:", err));
    if (opens && table.getState().card === t.id) openSheet(t.id);
    else done();
  };
  return (
    <span className="inline-confirm">
      <select className="select-dropdown" aria-label={tr("token.characterToken")} autoFocus value={picked} onChange={e => setPicked(e.target.value)}>
        <option value="">{tr("token.choose")}</option>
        {data?.filter(c => !c.forToken).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value="new">{tr("token.newCharacterFromToken")}</option>
      </select>
      <ActionButton className="gold-button btn-compact" act={link}>{tr("token.link")}</ActionButton>
      <button type="button" className="grey-button btn-compact" onClick={done}>{tr("common.cancel")}</button>
    </span>
  );
}
