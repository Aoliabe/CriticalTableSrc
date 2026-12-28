// CharacterGame.tsx — the game a character is of: a system file of your library, or a table you're at (for players without the
// file). Its sheet is written with that game's rules, and a new one can start from its model sheet for characters.
import type { ActionRules, Character, CharacterSystem } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { readGame } from "../../shared/game";
import { isScript, myLibrary, nameOf } from "../../shared/library";
import { useLoad } from "../../ui/useLoad";
import { myTables } from "../sessions/sessionApi";

/** `sheet`: its model sheet for characters; a table's is known only by its title (the server copies it). */
export type CharacterGame = { rules: ActionRules; sheet: { title: string; sheet?: Record<string, unknown> } | null };

export const keyOf = (s: CharacterSystem | null) => (!s ? "" : "asset" in s ? `a${s.asset}` : `s${s.session}`);

export async function gameOf(s: CharacterSystem): Promise<CharacterGame> {
  if ("session" in s) {
    const r = await api.get<{ rules: ActionRules; sheet: string | null }>(`/api/session-rules/${encodeURIComponent(s.session)}`);
    return { rules: r.rules, sheet: r.sheet ? { title: r.sheet } : null };
  }
  const { rules, models } = await readGame(s.asset, s.title);
  return { rules, sheet: models.find(m => m.for.includes("pc")) ?? null };
}
export const useGame = (s: CharacterSystem | null) => useLoad(async () => (s ? gameOf(s) : null), [keyOf(s)]);

/** A blank sheet of the game's for the character: a copy of its own. */
export const addSheet = async (id: number, s: CharacterSystem, sheet: NonNullable<CharacterGame["sheet"]>): Promise<Character> =>
  (await api.post<{ character: Character }>(`/api/character-sheets/${id}`, "session" in s ? { session: s.session } : sheet)).character;

export function SystemSelect({ value, pick, disabled }: { value: CharacterSystem | null; pick: (s: CharacterSystem | null) => void; disabled?: boolean }) {
  const t = useT();
  const { data } = useLoad(async () => {
    const [files, tables] = await Promise.all([myLibrary(), myTables().catch(() => [])]);
    const json = files.filter(a => a.file_type === "json" && !isScript(nameOf(a)));
    const listed = (kind: "system" | null) => json.filter(a => (a.json_kind ?? null) === kind).map(a => ({ asset: a.asset_id, title: nameOf(a) }));
    // files nobody marked may be systems too: apart, last
    return { files: listed("system"), others: listed(null), tables: tables.map(s => ({ session: s.session_id, title: s.name })) };
  }, []);
  const all: CharacterSystem[] = [...data?.files ?? [], ...data?.tables ?? [], ...data?.others ?? []], now = keyOf(value);
  const options = (list: CharacterSystem[]) => list.map(s => <option key={keyOf(s)} value={keyOf(s)}>{s.title}</option>);
  return (
    <select className="select-dropdown" aria-label={t("characters.system")} title={t("characters.systemHint")} value={now} disabled={disabled}
            onChange={e => pick(all.find(s => keyOf(s) === e.target.value) ?? null)}>
      <option value="">{t("characters.noSystem")}</option>
      {value && !all.some(s => keyOf(s) === now) && options([value])}
      {!!data?.files.length && <optgroup label={t("characters.yourSystems")}>{options(data.files)}</optgroup>}
      {!!data?.tables.length && <optgroup label={t("characters.yourTables")}>{options(data.tables)}</optgroup>}
      {!!data?.others.length && <optgroup label={t("characters.otherFiles")}>{options(data.others)}</optgroup>}
    </select>
  );
}
