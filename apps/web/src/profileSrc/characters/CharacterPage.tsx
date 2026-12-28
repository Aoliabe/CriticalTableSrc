// CharacterPage.tsx — one character: click the picture to change it (like the profile picture); the sheet is a list of
// files, each with Replace and Remove; a PDF opens in our own viewer (SheetViewer), a .json or .txt sheet as at the tables
// (JsonSheetViewer; a Roll20 export as a table converted it; a plain .txt in the window of Profile → Assets, DocWindow).
import { useState } from "react";
import { LIMITS, type Character, type CharacterSystem } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ownSheetUrl } from "../../shared/libCache";
import { ActionButton } from "../../ui/ActionButton";
import { ChangeablePortrait, portraitPatch } from "../../ui/files/Portrait";
import { SheetFiles } from "../../ui/files/SheetFiles";
import { InlineNotice } from "../../ui/InlineNotice";
import { SystemSelect, addSheet, useGame } from "./CharacterGame";
import { JsonSheetViewer } from "./JsonSheetViewer";
import { SheetViewer } from "./SheetViewer";
import { useAction } from "../../ui/useAction";

type Props = { character: Character; /** just made: its sheet opens to be written */ fresh?: boolean; changed: (c: Character) => void; removed: () => void; onBack: () => void };
type Answer = { character: Character };

export function CharacterPage({ character: c, fresh = false, changed, removed, onBack }: Props) {
  const t = useT();
  const url = `/api/characters/${c.id}`;
  const save = async (changes: object) => changed((await api.patch<Answer>(url, changes)).character);
  const [viewing, setViewing] = useState<number | null>(fresh ? c.files[0]?.id ?? null : null), viewed = c.files.find(f => f.id === viewing);

  return (
    <article className="char-page">
      <button type="button" className="drawer-back" onClick={onBack}>‹ {t("characters.all")}</button>

      <div className="char-edit-top">
        <ChangeablePortrait character={c} className="char-portrait char-portrait-big" onSave={choice => save(portraitPatch(choice))} />
        <div className="char-edit-titles">
          <Name character={c} save={save} />
          <PublicSheet character={c} save={save} />
        </div>
      </div>

      <section className="char-section">
        <h3 className="char-sub">{t("characters.sheet")}</h3>
        <System character={c} save={save} changed={changed} />
        <SheetFiles characterId={c.id} files={c.files} openUrl={f => ownSheetUrl(c.id, f)} view={f => setViewing(f.id)} changed={changed} />
        {viewed?.type === "json" && <JsonSheetViewer key={viewed.id} character={c} file={viewed} edit={fresh} onClose={() => setViewing(null)} />}
        {viewed?.type === "pdf" && <SheetViewer key={viewed.id} character={c} file={viewed} changed={changed} show={setViewing} onClose={() => setViewing(null)} />}
      </section>

      <section className="char-section">
        <h3 className="char-sub">{t("characters.atTables")}</h3>
        {c.sessions.length
          ? <ul className="char-tables">{c.sessions.map(s =>
              <li key={s.id}><a href={`/session.html?id=${encodeURIComponent(s.id)}`}>{s.name}</a></li>)}</ul>
          : <p className="drawer-hint">{t("characters.noTable")}</p>}
      </section>

      <ActionButton className="red-button btn-compact char-delete"
                    confirm={{ question: t("characters.deleteAsk", { name: c.name }), yes: t("common.delete") }}
                    act={async () => { await api.delete(url); removed(); }}>{t("characters.delete")}</ActionButton>
    </article>
  );
}

type FieldProps = { character: Character; save: (changes: object) => Promise<void> };

/** The game it's of, and a new sheet from it. */
function System({ character: c, save, changed }: FieldProps & { changed: (c: Character) => void }) {
  const t = useT();
  const { data: game, error } = useGame(c.system);
  const { run, busy, notice } = useAction(async (system: CharacterSystem | null) => { await save({ system }); }, err => err.message);
  return (
    <div className="char-add">
      <SystemSelect value={c.system} pick={s => void run(s)} disabled={busy} />
      {c.system && game?.sheet && c.files.length < LIMITS.characterFiles && (
        <ActionButton className="grey-button btn-compact" act={async () => changed(await addSheet(c.id, c.system!, game.sheet!))}>{t("characters.addSheet")}</ActionButton>
      )}
      <InlineNotice notice={notice ?? (c.system && error ? { kind: "err", text: error.message } : null)} />
    </div>
  );
}

/** Saved when you leave the field, or press Enter. */
function Name({ character: c, save }: FieldProps) {
  const t = useT();
  const { run, notice } = useAction(async (name: string) => {
    await save({ name });
    return { kind: "ok", text: t("common.saved"), ms: 2000 };
  }, err => err.message);
  return (
    <>
      <input className="session-input-text char-name" aria-label={t("characters.name")} defaultValue={c.name} maxLength={LIMITS.characterName}
             onBlur={e => { if (e.target.value !== c.name) void run(e.target.value); }}
             onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <InlineNotice notice={notice} />
    </>
  );
}

function PublicSheet({ character: c, save }: FieldProps) {
  const t = useT();
  const [on, setOn] = useState(c.publicSheet);
  const { run, notice } = useAction(async (publicSheet: boolean) => {
    setOn(publicSheet);
    try { await save({ publicSheet }); }
    catch (err) { setOn(!publicSheet); throw err; }
  }, err => err.message);
  return (
    <label className="char-visible" title={t("characters.publicHint")}>
      <input type="checkbox" checked={on} onChange={e => void run(e.target.checked)} />
      {" "}{t("characters.public")}
      <InlineNotice notice={notice} />
    </label>
  );
}
