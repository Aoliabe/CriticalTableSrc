// InvolvedPanel.tsx — Get involved: a donation (Ko-fi, or Pix in Brazil). Making your own content is in Create (CreatePanel).
import pixQr from "../../../assets/pixQrCode.png";
import { useT } from "../../i18n/i18n";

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
    </div>
  );
}
