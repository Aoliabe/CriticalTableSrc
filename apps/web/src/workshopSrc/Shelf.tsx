// Shelf.tsx — the sheets people made public from the workshop: find by name, order, look at one, clone it into your library
// (then edit it now, or leave it for later). Your own public sheets are here too, to edit.
import { useState } from "react";
import { locale, useT } from "../i18n/i18n";
import { AssetFilter, useShelf } from "../profileSrc/assets/AssetFilter";
import { ReportDialog } from "../profileSrc/assets/ReportDialog";
import { nameOf, type LibItem } from "../shared/library";
import type { JsonSheet } from "../shared/sheet/json";
import { ActionButton } from "../ui/ActionButton";
import { ItemList } from "../ui/ItemList";
import { Modal } from "../ui/Modal";
import { ReadyMade } from "../systemWorkshopSrc/ReadyMade";
import { fromSheet, type Draft } from "./draft";
import { cloneSheet, draftFrom, readLibrarySheet, readSheet, type Origin } from "./files";
import { SheetPreview } from "./SheetPreview";

/** `edit`: the sheet goes into the builder (which asks first when what's there isn't saved). */
export function Shelf({ edit }: { edit: (d: Draft, origin: Origin) => void }) {
  const t = useT();
  const shelf = useShelf("public", "sheet");
  const [shown, setShown] = useState<{ title: string; sheet: JsonSheet } | null>(null);
  return (
    <>
      <ReadyMade kind="sheet" read={readSheet} preview={(sheet, e) => setShown({ title: e.name, sheet })} edit={(s, o) => edit(fromSheet(s), o)} connect={t("workshop.connectCloud")} />
      <p className="profile-hint">{t("workshop.shelfHint")}</p>
      <AssetFilter shelf={shelf} />
      <ItemList id="sheetShelf" list={shelf.list} pagerId="sheetShelfPager" empty={t(shelf.asked ? "assets.noMatch" : "workshop.shelfEmpty")} keyOf={a => a.asset_id}>
        {a => <Row asset={a} show={(title, sheet) => setShown({ title, sheet })} edit={edit} />}
      </ItemList>
      {shown && (
        <Modal label={shown.title} onClose={() => setShown(null)} className="modal-content workshop-preview-modal">
          <SheetPreview sheet={shown.sheet} />
          <button type="button" className="grey-button" onClick={() => setShown(null)}>{t("common.close")}</button>
        </Modal>
      )}
    </>
  );
}

function Row({ asset: a, show, edit }: { asset: LibItem; show: (title: string, s: JsonSheet) => void; edit: Props["edit"] }) {
  const t = useT();
  const [cloned, setCloned] = useState<{ draft: Draft; origin: Origin } | null>(null);
  const [reporting, setReporting] = useState(false);
  const date = a.created_at ? new Date(a.created_at).toLocaleDateString(locale()) : "";
  const name = nameOf(a).replace(/\.json$/i, "");
  return (
    <>
      <span className="asset-name">{name} · {a.mine ? t("assets.you") : a.display_name}</span>
      <span className="asset-meta">{date}</span>
      <ActionButton className="grey-button" act={async () => show(name, (await readLibrarySheet(a.asset_id)).sheet)}>{t("assets.preview")}</ActionButton>
      {a.mine ? (
        <ActionButton className="grey-button" act={async () => edit(draftFrom((await readLibrarySheet(a.asset_id)).text), { assetId: a.asset_id, shared: true })}>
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
          const { copy, sheet } = await cloneSheet(a);
          setCloned({ draft: fromSheet(sheet), origin: { assetId: copy, shared: false } });
        }}>{t("assets.clone")}</ActionButton>
      )}
      {!a.mine && <button type="button" className="grey-button report-button" onClick={() => setReporting(true)}>{t("report.button")}</button>}
      {reporting && <ReportDialog asset={a} onClose={() => setReporting(false)} />}
    </>
  );
}
type Props = { edit: (d: Draft, origin: Origin) => void };
