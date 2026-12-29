// NewToken.tsx — "Add a token": pick or drop an image/video, frame it (zoom + drag), fill in the details and resources, then
// place it on the table. It may start from one of your characters, or bring a sheet (then there's a character for it): one of
// yours, or an empty one made from the table's model sheet. With no picture, it's one of the chickens. The master may place several
// at once (numbered; with a sheet, each copy is its own character).
import { useEffect, useRef, useState } from "react";
import { DEFAULT_CROP, LIMITS, TOKEN_KINDS, forKind, type Character, type CharacterFile, type Crop, type ResourceValue, type TokenKind } from "@criticaltable/shared";
import { isPicture, tooBigToMove } from "../../../shared/filetype";
import { libFile } from "../../../shared/libCache";
import { api } from "../../../shared/api";
import { toast } from "../../../shared/notice";
import type { FramingEditor } from "../../../shared/tokenEditor";
import { ActionButton } from "../../../ui/ActionButton";
import { DropZone, FileInput } from "../../../ui/files/DropZone";
import { Framing } from "../../../ui/files/Framing";
import { InlineNotice } from "../../../ui/InlineNotice";
import { LibraryRow, useTutorialShelf } from "../../../ui/files/LibraryRow";
import type { TutorialItem } from "../../../shared/library";
import { grownPages, pagesInLibrary, pagesOfMine, valuesOn } from "../sheets/sheetValues";
import { SheetField, type NewSheet } from "./SheetField";
import type { Notice } from "../../../ui/useAction";
import { placeAt } from "../../engine/tokens/tokens";
import { step } from "../../engine/cells";
import { kindOf } from "../../files/mediaUrls";
import { addToken } from "../../store/actions";
import { table, type ScreenPoint } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { ResourceRows, SizeSelect } from "./fields";
import { KindField } from "./KindField";
import { myCharacters } from "./myCharacters";
import { t } from "../../../i18n/i18n";
const chickens = Object.values(import.meta.glob<string>("../../../../assets/chickenToken*.gif", { eager: true, query: "?url", import: "default" }));

type Picture = { file: File; lib?: number; url: string; crop: Crop };
type Form = { name: string; size: number; sizeName?: string; notes: string; res: Record<string, ResourceValue>; character: number | null; at?: ScreenPoint };
const EMPTY: Form = { name: "", size: 1, notes: "", res: {}, character: null };

/** The picture a token gets when none was chosen: one of the chickens, at random. */
export async function aChicken(): Promise<File> {
  const url = chickens[Math.floor(Math.random() * chickens.length)];
  const name = decodeURIComponent(url.split("/").pop()!.split("?")[0]).replace(/-[\w-]{8}(?=\.gif$)/, "");    // without Vite's hash
  return new File([await (await fetch(url)).blob()], name, { type: "image/gif" });
}

/** How many tokens the master may place at once. */
export const MAX_COPIES = 50;

/** Where copy `i` of `n` goes: in a square-ish block from the first one's corner, a token's size apart. */
export function blockSpot(i: number, n: number, size: number): [number, number] {
  const cols = Math.ceil(Math.sqrt(n)), gap = Math.max(1, Math.ceil(size));
  return [(i % cols) * gap, Math.floor(i / cols) * gap];
}

/** "Goblin" → "Goblin 3"; a single one keeps its name. */
export const numbered = (name: string, i: number, n: number) => (n > 1 && name ? `${name.slice(0, LIMITS.tokenName - String(n).length - 1)} ${i + 1}` : name);

const nameFrom = (file: File) => file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, LIMITS.tokenName);

/** `seeded`: pictures chosen elsewhere come here. `mayHide`: it may be placed hidden from the players. */
export function NewToken({ seeded = true, mayHide = false }: { seeded?: boolean; mayHide?: boolean }) {
  const seed = useTable(s => (seeded ? s.newToken : null));
  const [form, setForm] = useState<Form>(EMPTY);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [who, setWho] = useState<Character | null>(null);    // the character it stands for
  const [sheet, setSheet] = useState<NewSheet | null>(null), [sheetFile, setSheetFile] = useState<File | null>(null);
  const loggedIn = useTable(s => s.loggedIn), light = useLight(), models = useTable(s => s.system.models);
  const [said, setSaid] = useState<Notice | null>(null);
  const shelf = useTutorialShelf(), [guestSheet, setGuestSheet] = useState<string | null>(null);   // a guest's pick of the tutorial's sheets
  const [hidden, setHidden] = useState(false);               // stays for the next one
  const [ownBorder, setOwnBorder] = useState(true);          // so does this
  const [copies, setCopies] = useState(1);
  const [kind, setKind] = useState<TokenKind | null>(null), [owner, setOwner] = useState("");
  const [picked, setPicked] = useState<TokenKind | null>(null);   // the kind the master chose: stays for the next one too
  const myKey = useTable(s => s.myKey), is: TokenKind = kind ?? ((sheet || form.character) && copies <= 1 ? "pc" : "monster"), theirs = is === "pc" && !!owner && owner !== myKey;
  // the model sheet for the kind shown (none chosen yet: a monster, unless it's someone's character); else the first there is
  const model = models[kind ?? (form.character ? "pc" : "monster")] ?? TOKEN_KINDS.map(x => models[x]).find(Boolean) ?? null;
  /** Another kind: an empty model sheet picked becomes that kind's (if it has one). */
  const chooseKind = (k: TokenKind) => {
    setKind(k);
    setPicked(k);
    const next = models[k];
    if (next && !form.character && sheet && TOKEN_KINDS.some(x => models[x]?.asset === sheet.id)) setSheet({ id: next.asset, title: next.title, type: next.type });
  };
  const editor = useRef<FramingEditor | null>(null), told = useRef(false);     // another program said its name
  const input = useRef<HTMLInputElement>(null), name = useRef<HTMLInputElement>(null), drop = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<Form>) => setForm(f => ({ ...f, ...patch }));
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  const use = (file: File, lib?: number, crop: Crop = DEFAULT_CROP) => {
    if (!isPicture(file)) return setSaid({ kind: "err", text: t("token.pickImageVideoFile") });
    if (tooBigToMove(file)) return setSaid({ kind: "err", text: t("token.movingTooBig", { mb: 20 }) });
    setSaid(null);
    setPicture({ file, lib, crop, url: URL.createObjectURL(file) });
    setForm(f => ((sheet || guestSheet || told.current) && f.name ? f : { ...f, name: nameFrom(file) }));      // its sheet knows better
  };

  // a picture chosen elsewhere: in the Assets tab, or dropped on the table
  useEffect(() => {
    if (!seed) return;
    table.setState({ newToken: null });
    if (seed.file) use(seed.file, seed.lib);
    if (seed.sheet) setSheetFile(seed.sheet);
    set({ at: seed.at });
    if (seed.known) {
      const { name, res, notes, monster } = seed.known;
      told.current = true;
      set({ name, res, notes });
      setKind(monster ? "monster" : "pc");
    }
    requestAnimationFrame(() => (seed.file ? name.current : drop.current?.querySelector<HTMLElement>(".token-drop"))?.focus());
  }, [seed]);

  /** `next`: the kind the following token starts with. */
  const clear = (next: TokenKind | null) => { setGuestSheet(null); setForm(EMPTY); setPicture(null); setWho(null); setSheet(null); setSheetFile(null); setSaid(null); setKind(next); setPicked(next); setOwner(""); editor.current = null; told.current = false; };

  /** What its sheets say fills in, where there's nothing yet. */
  async function fromSheets(files: { id: number; title: string; type?: string }[], c?: Character) {
    const pages = await Promise.all(files.filter(f => ["pdf", "json"].includes(f.type ?? "pdf")).map(f => (c ? pagesOfMine(c.id, f as CharacterFile) : pagesInLibrary(f.id, f.title, f.type)).catch(() => null)));
    const found = valuesOn(pages.filter(p => !!p).map(grownPages), table.getState().resources);
    if (Object.keys(found).length) setForm(f => ({ ...f, res: { ...found, ...Object.fromEntries(Object.entries(f.res).filter(([, v]) => v.v !== null || v.m !== null)) } }));
  }

  /** Its picture and name fill in, and the token gets its sheet. */
  async function start(c: Character | undefined) {
    set({ character: c?.id ?? null });
    setWho(c ?? null);
    if (!c) return;
    set({ name: c.name, res: {} });
    void fromSheets(c.files, c);
    if (!c.portrait) return;
    try {
      use(await libFile(c.portrait, c.name), c.portrait, c.portraitCrop);      // framed like the character
      set({ name: c.name });
    } catch { setSaid({ kind: "info", text: t("token.couldnTLoadCharacter") }); }
  }

  /** A guest at the tutorial (no library, no characters): a sheet of the tutorial's becomes a character only they may place. */
  async function guestPick(item: TutorialItem) {
    const r = await api.post<{ character: number; name: string }>(`/api/tutorial/library/${item.id}/sheet`, { session: table.getState().sessionId });
    setGuestSheet(item.title);
    setForm(f => ({ ...f, character: r.character, name: r.name.slice(0, LIMITS.tokenName) }));
  }
  /** …and a picture of the tutorial's comes from the site, kept in their browser like one they dropped. */
  async function guestPicture(item: TutorialItem) {
    const r = await fetch(`/api/tutorial/library/${item.id}/file`);
    if (!r.ok) throw new Error(t("files.couldNotUseFile"));
    const blob = await r.blob();
    use(new File([blob], item.file, { type: blob.type }));
  }

  /** A new character, on an empty sheet shaped like the table's model. */
  function emptySheet() {
    if (!model) return;
    if (!kind && mayHide) setKind(TOKEN_KINDS.find(k => models[k]?.asset === model.asset)!);   // the kind it's the model of
    setWho(null);
    setSheet({ id: model.asset, title: model.title, type: model.type });
    setSheetFile(null);
    setSaid(null);
    setForm(f => ({ ...f, character: null, res: {}, name: f.character ? "" : f.name }));
  }

  /** Several at once only from the master's panel, and not for one character already made nor for a player's token. */
  const many = mayHide && !theirs && !who ? Math.max(1, Math.min(MAX_COPIES, Math.floor(copies) || 1)) : 1;

  async function place(): Promise<Notice | void> {
    const { name: rawName, at, character, ...rest } = form, called = rawName.trim(), n = many;
    const first = placeAt(form.size, at), grid = table.getState().grid;
    for (let i = 0; i < n; i++) {
      const pic = picture ?? { file: await aChicken(), lib: undefined };
      const each = numbered(called, i, n);
      let mine = i === 0 ? character : null;
      if (sheet) {
        if (!mine) {
          const made = await api.post<{ character: Character }>("/api/characters", { name: each || t("token.newCharacter"), portrait: pic.lib ?? null,
            forToken: is === "monster" || (n > 1 && is === "npc") });      // goes with its token
          mine = made.character.id;
          if (n === 1) { set({ character: mine }); setWho(made.character); }   // if what follows fails, it isn't made again
        }
        await api.post(`/api/characters/${mine}/files`, { asset: sheet.id, session: table.getState().sessionId });  // the table's model is theirs to use
      }
      const [dx, dy] = blockSpot(i, n, form.size), spot = i && grid ? step(grid, { size: form.size }, first, dx, dy) : first;
      await addToken(pic.file, pic.lib, {
        ...rest, res: Object.fromEntries(forKind(table.getState().resources, is).flatMap(r => (rest.res[r.id] ? [[r.id, rest.res[r.id]!]] : []))), character: mine, name: each, crop: editor.current?.getCrop() ?? DEFAULT_CROP, ownBorder, x: spot.x, y: spot.y,
        ...(mayHide ? { kind: is, ...(theirs ? { owner } : hidden ? { hidden } : {}) } : {}),
      });
    }
    if (sheet) void myCharacters(true);
    const said = n > 1 ? "token.manyOnTable" : mayHide && hidden && !theirs ? "token.onTableHidden" : "token.onTable";
    toast(t(said, { name: called || t("common.token"), n }), "ok", 3000);
    clear(picked);
  }

  return (
    <div className="token-view token-new" ref={drop}>
      {mayHide && <KindField kind={is} onKind={chooseKind} owner={owner} onOwner={setOwner} />}
      {loggedIn && model && (
        <button type="button" className="gold-button td-empty-sheet" disabled={sheet?.id === model.asset && !form.character} onClick={emptySheet}
                title={t("token.emptySheetHint", { name: model.title })}>+ {t("token.emptySheet")}</button>
      )}
      <CharacterSelect picked={form.character} onPick={c => void start(c)} />
      {loggedIn && !light && <SheetField sheet={sheet} file={sheetFile} character={who} onChanged={setWho} onPick={(s, name) => {
        setSheet(s);
        setSheetFile(null);
        if (s && name === undefined) void fromSheets([s]);
        if (s && name) setForm(f => (f.name && f.character ? f : { ...f, name: name.slice(0, LIMITS.tokenName) }));
      }} />}
      {!loggedIn && shelf && (
        <div className="td-sheet">
          <span className="td-label">{t("characters.sheet")}</span>
          {guestSheet
            ? <div className="td-sheet-file new">
                <span className="asset-type">JSON</span><span>{guestSheet}</span>
                <button type="button" className="drawer-close" title={t("token.withoutSheet")} aria-label={t("token.withoutSheet")}
                        onClick={() => { setGuestSheet(null); set({ character: null }); }}>×</button>
              </div>
            : <LibraryRow kinds={["json"]} onPick={async () => {}} onTutorial={guestPick} />}
        </div>
      )}
      <div className="token-picture">
        {picture
          ? <Framing key={picture.url} className="token-editor-slot" url={picture.url} type={kindOf(picture.file.type)} crop={picture.crop} editor={editor} onFile={f => use(f)} />
          : <DropZone className="token-drop" title={t("token.dropImageVideoClick")} accept="image/*,video/*" onFile={f => use(f)}>
              <span>{t("token.dropImageHere")}<br />{t("token.clickChoose")}</span>
            </DropZone>}
        <label className="char-visible td-own-border"><input type="checkbox" checked={ownBorder} onChange={e => setOwnBorder(e.target.checked)} /> {t("token.ownBorder")}</label>
        {picture && (
          <>
            <button type="button" className="grey-button td-change" onClick={() => input.current!.click()}>{t("token.chooseAnotherImage")}</button>
            <FileInput ref={input} accept="image/*,video/*" onFile={f => use(f)} />
          </>
        )}
        {loggedIn ? <LibraryRow kinds={["image", "video"]} onPick={async (id, title) => use(await libFile(id, title.replace(/\.[^.]+$/, "")), id)} />
          : <>
              {shelf && <LibraryRow kinds={["image", "video"]} onPick={async () => {}} onTutorial={guestPicture} />}
              <p className="drawer-hint">{t("token.guestFiles")}</p>
            </>}
      </div>
      <InlineNotice notice={said} />
      <label>{t("common.name")} <input ref={name} className="session-input-text td-name" maxLength={LIMITS.tokenName} placeholder={t("token.eGGoblinArcher")}
                         value={form.name} onChange={e => set({ name: e.target.value })} /></label>
      <label>{t("token.sizeGrid")} <SizeSelect className="td-size" size={form.size} name={form.sizeName} onPick={set} /></label>
      <div className="td-res-wrap">
        <span className="td-label">{t("common.resources")}</span>
        <div className="td-res"><ResourceRows values={form.res} kind={is} onSave={(id, v) => setForm(f => ({ ...f, res: { ...f.res, [id]: v } }))} /></div>
      </div>
      <label>{t("sessions.notes")} <textarea className="session-input-text td-notes" rows={3} maxLength={LIMITS.tokenNotes} placeholder={t("token.optional")}
                             value={form.notes} onChange={e => set({ notes: e.target.value })} /></label>
      {mayHide && !theirs && <label className="char-visible td-hidden"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} /> {t("common.hiddenFromPlayers")}</label>}
      {mayHide && !theirs && !who && (
        <label className="td-copies" title={t("token.copiesHint")}>{t("token.copies")}
          <input type="number" className="session-input-text td-copies-n" min={1} max={MAX_COPIES} value={copies}
                 onChange={e => setCopies(Number(e.target.value))} onBlur={() => setCopies(many)} />
        </label>
      )}
      <div className="modal-actions">
        <button type="button" className="grey-button td-clear" onClick={() => clear(null)}>{t("common.clear")}</button>
        <ActionButton className="gold-button td-place" act={place}>{t("token.placeTable")}</ActionButton>
      </div>
    </div>
  );
}

/** Only shown to those who have characters. */
function CharacterSelect({ picked, onPick }: { picked: number | null; onPick: (c: Character | undefined) => void }) {
  const [characters, setCharacters] = useState<Character[]>([]);
  useEffect(() => { void myCharacters().then(setCharacters); }, []);
  useEffect(() => { if (picked && !characters.some(c => c.id === picked)) void myCharacters(true).then(setCharacters); }, [picked]);
  if (!characters.some(c => !c.forToken || c.id === picked)) return null;
  return (
    <label className="td-character-wrap">{t("token.character")} <select className="select-dropdown td-character" aria-label={t("token.characterOptional")} value={picked ?? ""}
           onFocus={() => { void myCharacters(true).then(setCharacters); }}
           onChange={e => onPick(characters.find(c => String(c.id) === e.target.value))}>
      <option value="">{t("token.none")}</option>
      {characters.filter(c => !c.forToken || c.id === picked).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>
  );
}
