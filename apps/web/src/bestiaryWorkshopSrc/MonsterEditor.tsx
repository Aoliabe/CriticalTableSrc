// MonsterEditor.tsx — one monster of the bestiary: its name, size, keywords and picture, and its sheet filled in the same form a
// character's is, with the system's rules at hand (columns, lists, "From the system…"). The sheet is kept as a file writes it
// (writtenSheet.ts) once it's added or its changes are saved.
import { useEffect, useMemo, useState } from "react";
import { BESTIARY, LIMITS, cleanFileLink, type Monster, type SheetValues } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { isPictureLink, linkPicture } from "../shared/bestiaryFile";
import { parseSheetJson, type JsonSheet } from "../shared/sheet/json";
import { withEdits } from "../shared/sheet/jsonEdits";
import { writtenSheet } from "../shared/sheet/writtenSheet";
import { ActionButton } from "../ui/ActionButton";
import { SheetForm } from "../ui/sheets/JsonSheetForm";
import { useSheetTabs } from "../ui/sheets/SheetTabs";
import { SheetPreview } from "../workshopSrc/SheetPreview";
import type { Game } from "../shared/game";
import { MonsterEffects } from "./MonsterEffects";

/** `monster`: the one being changed; null: a new one, from one of the system's model sheets. `dirty`: it has something to lose. */
export function MonsterEditor({ monster, game, done, cancel, dirty }: {
  monster: Monster | null; game: Game | null; done: (m: unknown) => void; cancel: () => void; dirty: (yes: boolean) => void;
}) {
  const t = useT();
  const [name, setName] = useState(monster?.name ?? "");
  const [words, setWords] = useState(monster?.keywords.join(", ") ?? "");
  const [size, setSize] = useState<string | number | undefined>(monster?.size);
  const [token, setToken] = useState(monster?.token ?? "");
  const [effects, setEffects] = useState(monster?.effects ?? []);
  const [values, setValues] = useState<SheetValues>({});
  const [model, setModel] = useState(0);
  const [seeing, setSeeing] = useState(false);
  const typed = name !== (monster?.name ?? "") || words !== (monster?.keywords.join(", ") ?? "") || size !== monster?.size || token !== (monster?.token ?? "")
    || JSON.stringify(effects) !== JSON.stringify(monster?.effects ?? []) || Object.keys(values).length > 0;
  useEffect(() => dirty(typed), [typed, dirty]);

  const raw = monster?.sheet ?? game?.models[model]?.sheet;
  const base = useMemo((): JsonSheet | null => {
    try { return raw ? parseSheetJson(JSON.stringify({ ...raw, name: raw.name || "?" })) : null; } catch { return null; }
  }, [raw]);
  const rules = game?.rules, called = name.trim();
  const sheet = useMemo(() => base && withEdits(base, values, rules), [base, values, rules]);
  const tabs = useSheetTabs(sheet, { writing: true });
  const save = async (change: Record<string, SheetValues[string] | null>) => setValues(v => over(v, change));
  const written = () => (monster && !Object.keys(values).length ? { ...monster.sheet, name: called } : writtenSheet({ ...base!, name: called || "?" }, values, rules));

  return (
    <div className="bestiary-editor">
      <h2>{monster ? monster.name : t("bestiaryShop.new")}</h2>
      <div className="workshop-sheet-fields">
        {!monster && (game?.models.length ?? 0) > 1 && (
          <label>{t("bestiaryShop.model")}
            <select className="select-dropdown" value={model} onChange={e => { setModel(Number(e.target.value)); setValues({}); }}>
              {game!.models.map((m, i) => <option key={i} value={i}>{m.title}</option>)}
            </select>
          </label>
        )}
        <label>{t("common.name")}
          <input className="session-input-text" maxLength={BESTIARY.name} value={name} autoFocus onChange={e => setName(e.target.value)} />
        </label>
        <Size size={size} sizes={game?.sizes ?? null} set={setSize} />
        <label>{t("bestiaryShop.keywords")}
          <input className="session-input-text" value={words} placeholder={t("bestiaryShop.keywordsHint")} onChange={e => setWords(e.target.value)} />
        </label>
        <Picture link={token} set={setToken} />
      </div>
      {(!!game?.effects.length || effects.length > 0) && <MonsterEffects effects={effects} made={game?.effects ?? []} set={setEffects} />}
      {!sheet ? <p className="error-msg" role="alert">{t(monster ? "bestiaryShop.badSheet" : "bestiaryShop.noModel")}</p> : (
        <>
          <button type="button" className="grey-button bestiary-see" aria-pressed={seeing} onClick={() => setSeeing(!seeing)}>{t(seeing ? "bestiaryShop.backToForm" : "bestiaryShop.see")}</button>
          {seeing ? <Seen raw={written()} rules={rules} /> : (
            <SheetForm sheet={sheet} name={called || t("bestiaryShop.new")} save={save} rules={rules} tabs={tabs}
                       matching={rules ? { values, tried: change => withEdits(base!, over(values, change), rules) } : undefined} />
          )}
        </>
      )}
      <div className="bestiary-editor-foot">
        <button type="button" className="gold-button" disabled={!called || !sheet || (!!monster && !typed)}
                onClick={() => done({ name: called, token: token.trim(), size, keywords: words.split(","), effects, sheet: written() })}>{t(monster ? "bestiaryShop.saveChanges" : "bestiaryShop.add")}</button>
        <ActionButton className="grey-button" confirm={typed ? { question: t("bestiaryShop.dropAsk"), yes: t("bestiaryShop.drop") } : undefined} act={cancel}>{t("common.cancel")}</ActionButton>
        {!called && <small>{t("bestiaryShop.needsName")}</small>}
      </div>
    </div>
  );
}

/** `values` with `change`: null takes a field back to what the sheet says. */
function over(values: SheetValues, change: Record<string, SheetValues[string] | null>): SheetValues {
  const out = { ...values };
  for (const [k, v] of Object.entries(change)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
}

/** The sheet as a table shows it. */
function Seen({ raw, rules }: { raw: unknown; rules?: Game["rules"] }) {
  const text = JSON.stringify(raw), sheet = useMemo(() => parseSheetJson(text), [text]);
  return <SheetPreview sheet={sheet} rules={rules} />;
}

/** One of the system's sizes; squares across where it names none. */
function Size({ size, sizes, set }: { size: string | number | undefined; sizes: string[] | null; set: (s: string | number | undefined) => void }) {
  const t = useT();
  if (!sizes) return (
    <label>{t("bestiaryShop.squares")}
      <input type="number" className="session-input-text" min={1} max={LIMITS.tokenSize} value={typeof size === "number" ? size : ""} placeholder={typeof size === "string" ? size : "1"}
             onChange={e => set(e.target.value ? Number(e.target.value) : undefined)} />
    </label>
  );
  const now = sizes.find(s => s.toLowerCase() === String(size ?? "").toLowerCase()) ?? size;
  return (
    <label>{t("bestiaryShop.size")}
      <select className="select-dropdown" value={now ?? ""} onChange={e => set(e.target.value || undefined)}>
        <option value="">—</option>
        {now !== undefined && !sizes.includes(String(now)) && <option value={now}>{now}</option>}
        {sizes.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
    </label>
  );
}

/** The token's picture, by its link: shown when it can be read, and said when it can't. */
function Picture({ link, set }: { link: string; set: (link: string) => void }) {
  const t = useT();
  const clean = cleanFileLink(link);
  const [seen, setSeen] = useState<{ link: string; kind: "image" | "video" | null } | null>(null);
  useEffect(() => {
    if (!clean) return;
    let gone = false;
    const wait = setTimeout(() => {
      isPictureLink(clean).catch(() => null).then(kind => { if (!gone) setSeen({ link: clean, kind }); });
    }, 500);
    return () => { gone = true; clearTimeout(wait); };
  }, [clean]);
  const now = seen?.link === clean ? seen : null;
  const problem = link.trim() && !clean ? "bestiaryShop.notLink" : now && !now.kind ? "bestiaryShop.notPicture" : null;
  return (
    <div className="bestiary-picture">
      <label>{t("bestiaryShop.picture")}
        <input className="session-input-text" value={link} placeholder="https://" onChange={e => set(e.target.value)} />
        {problem && <small className="error-msg" role="alert">{t(problem)}</small>}
      </label>
      {now?.kind === "image" && <img src={linkPicture(clean)} alt="" onError={() => setSeen({ link: clean, kind: null })} />}
      {now?.kind === "video" && <video src={linkPicture(clean)} muted autoPlay loop playsInline />}
    </div>
  );
}
