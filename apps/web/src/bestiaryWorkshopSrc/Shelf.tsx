// Shelf.tsx — the bestiaries people made public from the workshop: find by name, clone into your library, edit your own.
import { useState } from "react";
import { locale, tn, useT } from "../i18n/i18n";
import { AssetFilter, useShelf } from "../profileSrc/assets/AssetFilter";
import { ReportDialog } from "../profileSrc/assets/ReportDialog";
import { nameOf, type LibItem } from "../shared/library";
import { ActionButton } from "../ui/ActionButton";
import { ItemList } from "../ui/ItemList";
import type { Bestiary } from "@criticaltable/shared";
import { ReadyMade } from "../systemWorkshopSrc/ReadyMade";
import { bestiaryOf, cloneBestiary, fromBestiary, readLibraryBestiary, type Draft, type Origin } from "./files";

type Edit = (d: Draft, origin: Origin) => void;

/** `edit`: the bestiary goes into the workshop (which asks first when what's there isn't saved). */
export function Shelf({ edit }: { edit: Edit }) {
  const t = useT();
  const shelf = useShelf("public", "bestiary");
  return (
    <>
      <ReadyMade kind="bestiary" read={bestiaryOf} preview={about} edit={(b, o) => edit(fromBestiary(b), o)} connect={t("bestiaryShop.connectCloud")} />
      <p className="profile-hint">{t("bestiaryShop.shelfHint")}</p>
      <AssetFilter shelf={shelf} />
      <ItemList id="bestiaryShelf" list={shelf.list} pagerId="bestiaryShelfPager" empty={t(shelf.asked ? "assets.noMatch" : "bestiaryShop.shelfEmpty")} keyOf={a => a.asset_id}>
        {a => <Row asset={a} edit={edit} />}
      </ItemList>
    </>
  );
}

const about = (b: Bestiary) => ({ kind: "ok" as const, text: [b.system, tn("bestiaryShop.count", b.monsters.length)].filter(Boolean).join(" · "), ms: 0 });

function Row({ asset: a, edit }: { asset: LibItem; edit: Edit }) {
  const t = useT();
  const [cloned, setCloned] = useState<{ draft: Draft; origin: Origin } | null>(null);
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <span className="asset-name">{nameOf(a).replace(/\.json$/i, "")} · {a.mine ? t("assets.you") : a.display_name}</span>
      <span className="asset-meta">{a.created_at ? new Date(a.created_at).toLocaleDateString(locale()) : ""}</span>
      <ActionButton className="grey-button" act={async () => about(await readLibraryBestiary(a))}>{t("assets.preview")}</ActionButton>
      {a.mine ? (
        <ActionButton className="grey-button" act={async () => edit(fromBestiary(await readLibraryBestiary(a)), { assetId: a.asset_id, shared: true })}>{t("workshop.edit")}</ActionButton>
      ) : cloned ? (
        <span className="inline-confirm">
          <span>{t("workshop.cloned")}</span>
          <button type="button" className="gold-button" autoFocus onClick={() => { edit(cloned.draft, cloned.origin); setCloned(null); }}>{t("workshop.editNow")}</button>
          <button type="button" className="grey-button" onClick={() => setCloned(null)}>{t("workshop.notNow")}</button>
        </span>
      ) : (
        <ActionButton className="grey-button" act={async () => {
          const { copy, file } = await cloneBestiary(a);
          setCloned({ draft: fromBestiary(file), origin: { assetId: copy, shared: false } });
        }}>{t("assets.clone")}</ActionButton>
      )}
      {!a.mine && <button type="button" className="grey-button report-button" onClick={() => setReporting(true)}>{t("report.button")}</button>}
      {reporting && <ReportDialog asset={a} onClose={() => setReporting(false)} />}
    </>
  );
}
