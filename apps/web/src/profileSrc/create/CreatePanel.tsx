// CreatePanel.tsx — Create: the sheet workshop (its own page, to work on a sheet without the rest of the profile), and the guides
// to making your own sheets, converters and systems.
import { useT } from "../../i18n/i18n";
import { DOCS_REPO as REPO } from "../../shared/docs";

export function CreatePanel() {
  const t = useT();
  return (
    <div id="createPanel" className="profile-wrapper">
      <section className="account-section">
        <h2>{t("create.workshops")}</h2>
        <ul className="involved-links">
          <li><a className="create-sheet-workshop" href="sheet-workshop.html">{t("create.sheetWorkshop")}</a></li>
        </ul>
      </section>
      <section className="account-section">
        <h2>{t("involved.create")}</h2>
        <ul className="involved-links">
          <li><a href={`${REPO}/blob/main/docs/character-sheet-json.md`} target="_blank" rel="noopener">{t("involved.sheetJson")}</a></li>
          <li><a href={`${REPO}/blob/main/docs/sheet-converter-script.md`} target="_blank" rel="noopener">{t("involved.sheetConverter")}</a></li>
          <li><a href={`${REPO}/blob/main/docs/system-file.md`} target="_blank" rel="noopener">{t("involved.systemFile")}</a></li>
          <li><a href={`${REPO}/blob/main/docs/dice.md`} target="_blank" rel="noopener">{t("involved.diceNotation")}</a></li>
          <li><a href={`${REPO}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noopener">{t("involved.contributing")}</a></li>
        </ul>
      </section>
    </div>
  );
}
