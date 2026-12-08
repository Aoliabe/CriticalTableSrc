// TableCard.tsx — a table's public card, as the Session Finder shows it.
import type { ReactNode } from "react";
import type { TableCard } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { HoursGrid } from "./HoursGrid";
import { Picture, languageName } from "./PlayerCard";

/** `owner`: opens the owner's player card; `children`: what one can do with the table. */
export function TableCardView({ card, owner, children }: { card: TableCard; owner?: (id: number) => void; children?: ReactNode }) {
  const t = useT();
  return (
    <article className="player-card table-card">
      <header className="card-head">
        <Picture className="card-picture" url={`/api/finder/${card.id}/owner-picture`} pic={card.owner.picture} />
        <div>
          <h3 className="card-name">{card.name}</h3>
          <p className="card-since">{t("finder.by")}{" "}
            {owner ? <button type="button" className="card-link" onClick={() => owner(card.owner.id)}>{card.owner.name}</button> : card.owner.name}
          </p>
          {card.system && <span className="card-tag">{card.system}</span>}
        </div>
      </header>
      {card.about && <p className="card-bio">{card.about}</p>}
      {card.languages.length > 0 && <p className="card-line"><b>{t("card.languages")}</b> {card.languages.map(languageName).join(", ")}</p>}
      <p className="card-line table-spots">
        <span><b>{t("finder.playerSpots")}</b> {t("finder.taken", { n: card.players ?? 0, of: card.playerSpots })}</span>
        <span><b>{t("finder.spectatorSpots")}</b> {t("finder.taken", { n: card.spectators ?? 0, of: card.spectatorSpots })}</span>
      </p>
      {card.hours.includes("1") && <div className="card-hours"><b>{t("finder.when")}</b><HoursGrid hours={card.hours} /></div>}
      {children}
    </article>
  );
}
