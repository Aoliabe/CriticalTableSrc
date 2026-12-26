// ConvertFile.tsx — a character's file that isn't a sheet of ours yet (a Roll20 export): instead of its JSON, a window that
// offers to convert it with the rules of one of your tables. The result is kept beside the character (shared/sheet/shadow.ts).
// A PDF sheet's fields go the same way (SheetViewer.tsx), its result a file of its own.
import { useState } from "react";
import type { Character, SheetConverter } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { convertWith, type Converted } from "../../shared/sheet/convert";
import { InlineNotice } from "../../ui/InlineNotice";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";
import { listSessions } from "../sessions/sessionApi";

type Table = { id: string; name: string };
const PAGES = 10;

/** The tables you're at, those this character plays at first. */
async function tablesFor(c: Character): Promise<Table[]> {
  const found: Table[] = c.sessions.map(({ id, name }) => ({ id, name }));
  for (let page = 1, pages = 1; page <= pages && page <= PAGES; page++) {
    const got = await listSessions(page);
    pages = got.totalPages;
    for (const s of got.rows) if (s.is_member && !found.some(f => f.id === s.session_id)) found.push({ id: s.session_id, name: s.name });
  }
  return found;
}

type Props = { character: Character; text: string; from: "roll20" | "pdf" | "other"; converted: (made: Converted) => void | Promise<void>; seeFile?: () => void };

export function ConvertFile({ character: c, text, from, converted, seeFile }: Props) {
  const t = useT();
  const { data: tables, error } = useLoad(() => tablesFor(c), [c.id]);
  const [picked, setPicked] = useState("");
  const table = picked || tables?.[0]?.id || "";
  const { run, busy, notice } = useAction(async () => {
    const { converters } = await api.get<{ converters: SheetConverter[] }>(`/api/session-converters/${encodeURIComponent(table)}`);
    await converted(await convertWith(converters, text, "pc"));
  }, err => err.message);
  return (
    <div className="sheet-convert">
      <p>{t(`convert.${from}`)}</p>
      {error ? <p className="drawer-hint">{error.message}</p>
        : !tables ? <p className="drawer-hint">{t("convert.loading")}</p>
        : !tables.length ? <p className="drawer-hint">{t("convert.noTables")}</p>
        : <div className="sheet-convert-row">
            <label>{t("convert.rulesOf")}{" "}
              <select value={table} onChange={e => setPicked(e.target.value)}>
                {tables.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <button type="button" className="gold-button btn-compact" disabled={busy} onClick={() => void run()}>{t("convert.convert")}</button>
          </div>}
      <InlineNotice notice={notice} />
      {seeFile && <button type="button" className="sheet-convert-file" onClick={seeFile}>{t("convert.seeFile")}</button>}
    </div>
  );
}
