// Shelf.tsx — the systems people made public from the system workshop: find by name, order, clone it into
// your library (then edit it now, or leave it for later). Your own public systems are here too, to edit.
import { useState } from "react";
import { locale, t as tr, useT } from "../i18n/i18n";
import { AssetFilter, useShelf } from "../profileSrc/assets/AssetFilter";
import { ReportDialog } from "../profileSrc/assets/ReportDialog";
import { nameOf, type LibItem } from "../shared/library";
import { ActionButton } from "../ui/ActionButton";
import { ItemList } from "../ui/ItemList";
import { readSystemFile, type ReadSystem } from "@criticaltable/shared";
import { fromFile, type Draft, type Origin } from "./draft";
import { cloneSystem, readLibrarySystem } from "./files";
import { ReadyMade } from "./ReadyMade";

type Edit = (d: Draft, origin: Origin) => void;

/** `edit`: the system goes into the workshop (which asks first when what's there isn't saved). */
export function Shelf({ edit }: { edit: Edit }) {
  const t = useT();
  const shelf = useShelf("public", "system");
  return (
    <>
      <ReadyMade kind="system" read={readSystem} edit={(f, o) => edit(fromFile(f), o)} connect={t("systemShop.connectCloud")} />
      <p className="profile-hint">{t("systemShop.shelfHint")}</p>
      <AssetFilter shelf={shelf} />
      <ItemList id="systemShelf" list={shelf.list} pagerId="systemShelfPager" empty={t(shelf.asked ? "assets.noMatch" : "systemShop.shelfEmpty")} keyOf={a => a.asset_id}>
        {a => <Row asset={a} edit={edit} />}
      </ItemList>
    </>
  );
}

function readSystem(text: string, name: string): ReadSystem {
  const file = readSystemFile(text, name);
  if (!file) throw new Error(tr("systems.notSystemFile"));
  return file;
}

function Row({ asset: a, edit }: { asset: LibItem; edit: Edit }) {
  const t = useT();
  const [cloned, setCloned] = useState<{ draft: Draft; origin: Origin } | null>(null);
  const [reporting, setReporting] = useState(false);
  const date = a.created_at ? new Date(a.created_at).toLocaleDateString(locale()) : "";
  const name = nameOf(a).replace(/\.json$/i, "");
  return (
    <>
      <span className="asset-name">{name} · {a.mine ? t("assets.you") : a.display_name}</span>
      <span className="asset-meta">{date}</span>
      {a.mine ? (
        <ActionButton className="grey-button" act={async () => edit(fromFile((await readLibrarySystem(a)).file), { assetId: a.asset_id, shared: true })}>
          {t("workshop.edit")}
        </ActionButton>
      ) : cloned ? (
        <span className="inline-confirm">
          <span>{t("workshop.cloned")}</span>
          <button type="button" className="gold-button" autoFocus onClick={() => { edit(cloned.draft, cloned.origin); setCloned(null); }}>{t("workshop.editNow")}</button>
          <button type="button" className="grey-button" onClick={() => setCloned(null)}>{t("workshop.notNow")}</button>
        </span>
      ) : (
        <ActionButton className="grey-button" act={async () => {
          const { copy, file } = await cloneSystem(a);
          setCloned({ draft: fromFile(file), origin: { assetId: copy, shared: false } });
        }}>{t("assets.clone")}</ActionButton>
      )}
      {!a.mine && <button type="button" className="grey-button report-button" onClick={() => setReporting(true)}>{t("report.button")}</button>}
      {reporting && <ReportDialog asset={a} onClose={() => setReporting(false)} />}
    </>
  );
}
