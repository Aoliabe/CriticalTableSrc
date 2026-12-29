// TableSystem.tsx — the Manage window's "System": which system the table plays by, and the standard sheet new characters start
// from, each picked from the public shelf (made in the workshops) or from your own JSON files. Away from the table: no store here.
import { useRef, useState } from "react";
import { otherName, readSystemFile } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { AssetFilter, useShelf } from "../assets/AssetFilter";
import { api } from "../../shared/api";
import { withFileModels } from "../../shared/fileModels";
import { libText } from "../../shared/libCache";
import { isScript, myLibrary, nameOf, type JsonKind, type LibItem } from "../../shared/library";
import { parseSheetJson } from "../../shared/sheet/json";
import { ActionButton } from "../../ui/ActionButton";
import { InlineNotice } from "../../ui/InlineNotice";
import { ItemList } from "../../ui/ItemList";
import { useAction } from "../../ui/useAction";
import { useList, useLoad } from "../../ui/useLoad";

type Now = { name: string; sheet: string | null };
const PAGE = 8;
const titleOf = (a: LibItem) => nameOf(a).replace(/\.json$/i, "");

export function TableSystem({ sessionId }: { sessionId: string }) {
  const t = useT();
  const now = useLoad(() => api.get<Now>(`/api/session-system/${sessionId}`), [sessionId]);
  const [picking, setPicking] = useState<JsonKind | null>(null);
  const [shown, setShown] = useState<Now | null>(null);
  const { run, notice } = useAction(async (kind: JsonKind, a: LibItem) => {
    const text = await libText(a.asset_id);
    let body: object, other: string | undefined, left = false;   // the file's name, when the system inside has another
    if (kind === "system") {
      const file = readSystemFile(text, nameOf(a));
      if (!file) throw new Error(t("systems.notSystemFile"));
      other = otherName(nameOf(a), file);
      const models = await withFileModels(file, {});             // null: no cloud to keep them in
      left = !models;
      body = { text, title: nameOf(a), models: models ?? {} };
    } else {
      try { parseSheetJson(text); } catch { throw new Error(t("workshop.notSheet")); }
      body = { model: { asset: a.asset_id, title: nameOf(a) } };
    }
    const set = await api.post<Now>(`/api/session-system/${sessionId}`, body);
    setShown(set);
    setPicking(null);
    if (left) return { kind: "ok", text: t("systems.loadedNoModels") };
    if (other) return { kind: "ok", text: `${t("manage.systemSet", { name: set.name })} ${t("systems.otherName", { file: other, name: set.name })}` };
    return { kind: "ok", text: t(kind === "system" ? "manage.systemSet" : "manage.sheetSet", { name: kind === "system" ? set.name : titleOf(a) }) };
  }, err => err.message);
  const at = shown ?? now.data;
  const toggle = (k: JsonKind) => setPicking(p => (p === k ? null : k));

  return (
    <section className="table-system">
      <h3>{t("manage.system")}</h3>
      <div className="table-system-row">
        <span>{t("manage.systemNow")} <strong>{at?.name || "—"}</strong></span>
        <button type="button" className="grey-button" aria-expanded={picking === "system"} onClick={() => toggle("system")}>{t("manage.chooseSystem")}</button>
      </div>
      <div className="table-system-row">
        <span>{t("manage.sheetNow")} <strong>{at?.sheet ? at.sheet.replace(/\.json$/i, "") : "—"}</strong></span>
        <button type="button" className="grey-button" aria-expanded={picking === "sheet"} onClick={() => toggle("sheet")}>{t("manage.chooseSheet")}</button>
      </div>
      <InlineNotice notice={notice} />
      {picking && <Picker key={picking} kind={picking} use={a => run(picking, a)} />}
    </section>
  );
}

/** The public shelf of that kind first, then your own JSON files. */
function Picker({ kind, use }: { kind: JsonKind; use: (a: LibItem) => Promise<void> }) {
  const t = useT();
  const [mine, setMine] = useState(false);
  return (
    <div className="table-system-picker">
      <div className="table-system-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={!mine} className={mine ? "grey-button" : "gold-button"} onClick={() => setMine(false)}>{t("manage.public")}</button>
        <button type="button" role="tab" aria-selected={mine} className={mine ? "gold-button" : "grey-button"} onClick={() => setMine(true)}>{t("manage.mine")}</button>
      </div>
      {mine ? <Mine kind={kind} use={use} /> : <Public kind={kind} use={use} />}
    </div>
  );
}

function Public({ kind, use }: { kind: JsonKind; use: (a: LibItem) => Promise<void> }) {
  const t = useT();
  const shelf = useShelf("public", kind);
  return (
    <>
      <AssetFilter shelf={shelf} />
      <ItemList id={`${kind}PickShelf`} list={shelf.list} pagerId={`${kind}PickShelfPager`} keyOf={a => a.asset_id}
                empty={t(shelf.asked ? "assets.noMatch" : kind === "system" ? "systemShop.shelfEmpty" : "workshop.shelfEmpty")}>
        {a => <Row asset={a} use={use} />}
      </ItemList>
    </>
  );
}

function Mine({ kind, use }: { kind: JsonKind; use: (a: LibItem) => Promise<void> }) {
  const t = useT();
  const all = useRef<LibItem[] | null>(null);
  const list = useList(async page => {
    all.current ??= (await myLibrary()).filter(a => a.file_type === "json" && !isScript(nameOf(a)));
    return { rows: all.current.slice((page - 1) * PAGE, page * PAGE), totalPages: Math.ceil(all.current.length / PAGE) };
  });
  return (
    <ItemList id={`${kind}PickMine`} list={list} pagerId={`${kind}PickMinePager`} keyOf={a => a.asset_id} empty={t("manage.noJson")}>
      {a => <Row asset={a} use={use} />}
    </ItemList>
  );
}

function Row({ asset: a, use }: { asset: LibItem; use: (a: LibItem) => Promise<void> }) {
  const t = useT();
  return (
    <>
      <span className="asset-name">{titleOf(a)}{a.mine || !a.display_name ? "" : ` · ${a.display_name}`}</span>
      <ActionButton className="gold-button" act={() => use(a)}>{t("manage.use")}</ActionButton>
    </>
  );
}
