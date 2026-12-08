// SessionFinder.tsx — profile → Social → Session Finder: public tables with open spots, by system, language and the hours you're free.
import { useEffect, useState } from "react";
import { CARD_LANGUAGES, TABLE_CARD, WEEK_HOURS, type CardFields, type FinderMode, type TableCard } from "@criticaltable/shared";
import { tn, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { HoursGrid } from "../../ui/card/HoursGrid";
import { CardModal, languageName } from "../../ui/card/PlayerCard";
import { TableCardView } from "../../ui/card/TableCard";
import { useLoad } from "../../ui/useLoad";
import { TableCardModal } from "./TableCardEditor";

const NO_HOURS = "0".repeat(WEEK_HOURS);

export function SessionFinder() {
  const t = useT();
  const [mode, setMode] = useState<FinderMode>("play");
  const [typed, setTyped] = useState("");
  const [system, setSystem] = useState("");
  const [language, setLanguage] = useState("");
  const [hours, setHours] = useState(NO_HOURS);
  const [card, setCard] = useState<number | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { const wait = setTimeout(() => setSystem(typed.trim()), 300); return () => clearTimeout(wait); }, [typed]);

  const found = useLoad(() => api.get<TableCard[]>(`/api/finder?${new URLSearchParams({ mode, system, language, hours })}`),
    [mode, system, language, hours]);
  const mine = useLoad(() => api.get<{ id: string; name: string; public: boolean }[]>("/api/finder/mine"), []);
  const myHours = async () => setHours((await api.get<{ fields: CardFields }>("/api/card")).fields.hours);

  return (
    <div id="sessionFinder" className="profile-wrapper session-finder">
      <header className="finder-head">
        <a href="#social" className="grey-button">{t("finder.back")}</a>
        <h2>{t("finder.title")}</h2>
      </header>
      <div className="finder-body">
        <aside className="finder-filters account-form">
          <div className="finder-modes" role="radiogroup" aria-label={t("finder.lookingTo")}>
            {(["play", "spectate"] as const).map(m => (
              <label key={m} className={m === mode ? "finder-mode on" : "finder-mode"}>
                <input type="radio" name="finderMode" checked={m === mode} onChange={() => setMode(m)} />{t(`finder.mode.${m}`)}
              </label>
            ))}
          </div>
          <label htmlFor="finderSystem">{t("finder.system")}</label>
          <input id="finderSystem" type="search" maxLength={TABLE_CARD.system} placeholder={t("finder.anySystem")} value={typed} onChange={e => setTyped(e.target.value)} />
          <label htmlFor="finderLanguage">{t("finder.language")}</label>
          <select id="finderLanguage" className="select-dropdown" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="">{t("finder.anyLanguage")}</option>
            {CARD_LANGUAGES.map(l => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
          <span className="card-label">{t("finder.free")} <small>{t("finder.freeHint")}</small></span>
          <HoursGrid hours={hours} onChange={setHours} />
          <div className="finder-hour-buttons">
            <button type="button" className="grey-button" onClick={() => void myHours()}>{t("finder.myHours")}</button>
            <button type="button" className="grey-button" disabled={hours === NO_HOURS} onClick={() => setHours(NO_HOURS)}>{t("finder.anyTime")}</button>
          </div>
          {!!mine.data?.length && (
            <div className="finder-mine">
              <span className="card-label">{t("finder.yourTables")}</span>
              <ul>
                {mine.data.map(s => (
                  <li key={s.id}>
                    <button type="button" className="card-link" onClick={() => setEditing(s.id)}>{s.name}</button>
                    <small>{s.public ? t("finder.listed") : t("finder.notListed")}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
        <section className="finder-results" aria-live="polite">
          {found.error && <p role="alert">{found.error.message}</p>}
          {found.data && <p className="finder-count">{found.data.length ? tn("finder.found", found.data.length) : t("finder.none")}</p>}
          <div className="finder-cards">
            {found.data?.map(c => (
              <TableCardView key={c.id} card={c} owner={setCard}>
                <a className="gold-button" href={`session.html?id=${encodeURIComponent(c.id)}&as=${mode === "play" ? "player" : "spectator"}`}>{t(mode === "play" ? "finder.askToPlay" : "finder.askToWatch")}</a>
              </TableCardView>
            ))}
          </div>
        </section>
      </div>
      {card !== null && <CardModal userId={card} onClose={() => setCard(null)} />}
      {editing && <TableCardModal sessionId={editing} onClose={() => { setEditing(null); void mine.reload(); void found.reload(); }} />}
    </div>
  );
}
