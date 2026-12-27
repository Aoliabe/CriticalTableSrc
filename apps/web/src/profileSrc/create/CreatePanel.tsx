// CreatePanel.tsx — Create: the workshops (the sheet workshop is its own page, to work on a sheet without the rest of the profile;
// so are the system and bestiary workshops) and the guides to making your own sheets, converters and systems, as cards like the dice skins'.
import { useT } from "../../i18n/i18n";
import { DOCS_REPO as REPO } from "../../shared/docs";
import sheetWorkshopIcon from "../../../assets/sheetWorkshopIcon.png";
import systemWorkshopIcon from "../../../assets/systemWorkshopIcon.png";
import bestiaryIcon from "../../../assets/monsterWorkshopIcon.png";
import characterSheetsIcon from "../../../assets/characterSheetsIcon.png";
import converterIcon from "../../../assets/converterIcon.png";
import configIcon from "../../../assets/config.png";
import diceIcon from "../../../assets/diceIcon.png";
import contributeIcon from "../../../assets/contributeIcon.png";

type Card = { icon: string; title: string; hint?: string; href?: string; outside?: boolean };

function CreateCard({ icon, title, hint, href, outside }: Card) {
  const inner = <><img src={icon} alt="" /><span><b>{title}</b>{hint && <small>{hint}</small>}</span></>;
  return href
    ? <a className="dice-skin-card create-card" href={href} {...(outside ? { target: "_blank", rel: "noopener" } : {})}>{inner}</a>
    : <div className="dice-skin-card create-card create-card-off" aria-disabled="true">{inner}</div>;
}

export function CreatePanel() {
  const t = useT();
  const doc = (path: string) => `${REPO}/blob/main/${path}`;
  const guides: Card[] = [
    { icon: systemWorkshopIcon, title: t("involved.buildGuide"), href: doc("docs/guide-building-a-game.md") },
    { icon: characterSheetsIcon, title: t("involved.sheetJson"), href: doc("docs/character-sheet-json.md") },
    { icon: converterIcon, title: t("involved.sheetConverter"), href: doc("docs/sheet-converter-script.md") },
    { icon: configIcon, title: t("involved.systemFile"), href: doc("docs/system-file.md") },
    { icon: diceIcon, title: t("involved.diceNotation"), href: doc("docs/dice.md") },
    { icon: contributeIcon, title: t("involved.contributing"), href: doc("CONTRIBUTING.md") },
  ];
  return (
    <div id="createPanel" className="profile-wrapper">
      <section className="account-section">
        <h2>{t("create.workshops")}</h2>
        <div className="dice-skin-cards">
          <CreateCard icon={sheetWorkshopIcon} title={t("create.sheetWorkshop")} hint={t("create.sheetWorkshopHint")} href="sheet-workshop.html" />
          <CreateCard icon={systemWorkshopIcon} title={t("create.systemWorkshop")} hint={t("create.systemWorkshopHint")} href="system-workshop.html" />
          <CreateCard icon={bestiaryIcon} title={t("create.bestiaryWorkshop")} hint={t("create.bestiaryWorkshopHint")} href="bestiary-workshop.html" />
        </div>
      </section>
      <section className="account-section">
        <h2>{t("involved.create")}</h2>
        <div className="dice-skin-cards">
          {guides.map(g => <CreateCard key={g.href} {...g} outside />)}
        </div>
      </section>
    </div>
  );
}
