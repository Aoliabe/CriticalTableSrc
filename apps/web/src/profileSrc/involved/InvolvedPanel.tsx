// InvolvedPanel.tsx — Get involved: a donation (Ko-fi, or Pix in Brazil), and where to start making your own content.
import pixQr from "../../../assets/pixQrCode.png";
import { useT } from "../../i18n/i18n";
import { DOCS_REPO as REPO } from "../../shared/docs";

const KOFI = "https://ko-fi.com/criticaltable";

export function InvolvedPanel({ shown }: { shown: boolean }) {
  const t = useT();
  return (
    <div id="involvedPanel" className="profile-wrapper">
      <p className="involved-thanks">{t("involved.thanks")}</p>
      <section className="account-section">
        <h2>{t("involved.donate")}</h2>
        <div className="involved-donate">
          <figure className="involved-kofi">
            {/* loaded only once the tab is opened: the rest of the profile doesn't wait on Ko-fi */}
            {shown && <iframe src={`${KOFI}/?hidefeed=true&widget=true&embed=true&preview=true`} title="Ko-fi" loading="lazy" />}
            <figcaption><a href={KOFI} target="_blank" rel="noopener">ko-fi.com/criticaltable</a></figcaption>
          </figure>
          <figure className="involved-pix">
            <img src={pixQr} alt={t("involved.pixQr")} width={260} height={260} />
            <figcaption>Pix</figcaption>
          </figure>
        </div>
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
