// PlayerCard.tsx — someone's public card as others see it; CardModal opens one from a name.
import { DEFAULT_CROP, type PlayerCard } from "@criticaltable/shared";
import chicken from "../../../assets/chicken_profile.gif";
import { locale, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { applyCrop, createMedia } from "../../shared/tokenEditor";
import { DomPart } from "../DomPart";
import { Modal } from "../Modal";
import { useLoad } from "../useLoad";
import { HoursGrid } from "./HoursGrid";

type Pic = PlayerCard["picture"];

export function Picture({ url, pic, className }: { url: string; pic: Pic; className: string }) {
  return (
    <DomPart className={`token-frame ${className}`} deps={[url, pic?.type, pic?.crop.scale, pic?.crop.x, pic?.crop.y]} build={box => {
      const media = createMedia(pic ? url : chicken, pic?.type ?? "image");
      media.classList.add("token-media");
      applyCrop(media, pic?.crop ?? DEFAULT_CROP);
      if (media instanceof HTMLImageElement)
        media.onerror = () => { media.onerror = null; media.src = chicken; applyCrop(media, DEFAULT_CROP); };
      box.append(media);
    }} />
  );
}

export const languageName = (code: string) => {
  try { return new Intl.DisplayNames([locale()], { type: "language" }).of(code) ?? code; } catch { return code; }
};

export function PlayerCardView({ card }: { card: PlayerCard }) {
  const t = useT();
  const since = new Date(card.since).toLocaleDateString(locale(), { year: "numeric", month: "long" });
  return (
    <article className="player-card">
      <header className="card-head">
        <Picture className="card-picture" url={`/api/card/${card.id}/picture`} pic={card.picture} />
        <div>
          <h3 className="card-name">{card.name}</h3>
          {card.iAm && <p className="card-iam">{t("card.iAm")} <b>{t(`card.iAm.${card.iAm}`)}</b></p>}
          <p className="card-since">{t("card.since", { date: since })}</p>
          {card.looking && <span className="card-looking">{t("card.looking")}</span>}
        </div>
      </header>
      {card.bio && <p className="card-bio">{card.bio}</p>}
      {card.languages.length > 0 && <p className="card-line"><b>{t("card.languages")}</b> {card.languages.map(languageName).join(", ")}</p>}
      {card.systems.length > 0 && (
        <div className="card-line"><b>{t("card.systems")}</b> {card.systems.map(s => <span key={s} className="card-tag">{s}</span>)}</div>
      )}
      {card.hours.includes("1") && (
        <div className="card-hours"><b>{t("card.hours")}</b><HoursGrid hours={card.hours} /></div>
      )}
      {card.characters.length > 0 && (
        <div className="card-characters">
          <b>{t("card.characters")}</b>
          <ul>
            {card.characters.map(c => (
              <li key={c.id}>
                <Picture className="card-portrait" url={`/api/card/${card.id}/characters/${c.id}/portrait`} pic={c.portrait} />
                <div><span className="card-char-name">{c.name}</span>{c.note && <span className="card-char-note">{c.note}</span>}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

/** Someone's card in a dialog; says so when they don't share it with you. */
export function CardModal({ userId, onClose }: { userId: number; onClose: () => void }) {
  const t = useT();
  const { data, error } = useLoad(() => api.get<PlayerCard>(`/api/card/${userId}`), [userId]);
  return (
    <Modal label={t("card.title")} onClose={onClose} className="modal-content card-modal">
      {data ? <PlayerCardView card={data} /> : <p>{error ? error.message : t("card.loading")}</p>}
      <button type="button" className="gold-button" onClick={onClose}>{t("common.close")}</button>
    </Modal>
  );
}

/** A name that opens its card. */
export function CardName({ id, name, open }: { id: number; name: string; open: (id: number) => void }) {
  return <button type="button" className="asset-name card-link" onClick={() => open(id)}>{name}</button>;
}
