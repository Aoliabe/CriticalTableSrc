// PublicCard.tsx — the Account tab's "Public card": how others see you on the left, what's on it on the right.
import { useState } from "react";
import { CARD, CARD_AUDIENCES, CARD_LANGUAGES, I_AM, type CardAudience, type CardCharacter, type CardFields, type IAm, type PlayerCard } from "@criticaltable/shared";
import { locale, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { HoursGrid } from "../../ui/card/HoursGrid";
import { PlayerCardView } from "../../ui/card/PlayerCard";
import { useLoad } from "../../ui/useLoad";
import type { Me } from "./AccountPanel";

type Mine = { fields: CardFields; characters: (CardCharacter & { onCard: boolean })[] };
type Shown = Map<number, string>;            // character on the card → its line

export function PublicCard({ me }: { me: Me }) {
  const t = useT();
  const { data } = useLoad(() => api.get<Mine>("/api/card"), []);
  if (!data) return <p>{t("card.loading")}</p>;
  return <Editor me={me} mine={data} />;
}

function Editor({ me, mine }: { me: Me; mine: Mine }) {
  const t = useT();
  const [f, setF] = useState(mine.fields);
  const [systems, setSystems] = useState(mine.fields.systems.join(", "));
  const [shown, setShown] = useState<Shown>(() => new Map(mine.characters.filter(c => c.onCard).map(c => [c.id, c.note])));
  const [since] = useState(() => new Date().toISOString());
  const set = <K extends keyof CardFields>(k: K, v: CardFields[K]) => setF(old => ({ ...old, [k]: v }));
  const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter(x => x !== v));
  const langName = (c: string) => { try { return new Intl.DisplayNames([locale()], { type: "language" }).of(c) ?? c; } catch { return c; } };

  const preview: PlayerCard = {
    ...f, id: me.id, name: me.displayName, since, picture: null,
    systems: [...new Set(systems.split(",").map(s => s.trim()).filter(Boolean))].slice(0, CARD.systems),
    characters: mine.characters.filter(c => shown.has(c.id)).map(c => ({ ...c, note: shown.get(c.id) ?? "" })),
  };
  // the picture's crop isn't here: the preview asks the card for it
  const { data: saved } = useLoad(() => api.get<PlayerCard>(`/api/card/${me.id}`), [me.id]);

  return (
    <div className="public-card">
      <div className="public-card-preview"><PlayerCardView card={{ ...preview, picture: saved?.picture ?? null, since: saved?.since ?? since }} /></div>
      <div className="account-form public-card-form">
        <p className="card-warn">{t("card.noPersonal")}</p>
        <label htmlFor="cardBio">{t("card.bio")}</label>
        <textarea id="cardBio" maxLength={CARD.bio} rows={4} value={f.bio} onChange={e => set("bio", e.target.value)} />

        <label htmlFor="cardIAm">{t("card.iAm")}</label>
        <select id="cardIAm" className="select-dropdown" value={f.iAm ?? ""} onChange={e => set("iAm", (e.target.value || null) as IAm | null)}>
          <option value="">—</option>
          {I_AM.map(x => <option key={x} value={x}>{t(`card.iAm.${x}`)}</option>)}
        </select>

        <span className="card-label">{t("card.languages")}</span>
        <div className="card-checks">
          {CARD_LANGUAGES.map(l => (
            <label key={l} className="account-check">
              <input type="checkbox" checked={f.languages.includes(l)} onChange={e => set("languages", toggle(f.languages, l, e.target.checked))} />
              {langName(l)}
            </label>
          ))}
        </div>

        <label htmlFor="cardSystems">{t("card.systems")}</label>
        <input id="cardSystems" type="text" maxLength={CARD.systems * (CARD.systemName + 2)} placeholder={t("card.systemsHint")}
               value={systems} onChange={e => setSystems(e.target.value)} />

        <span className="card-label">{t("card.hours")} <small>{t("card.hoursHint")}</small></span>
        <HoursGrid hours={f.hours} onChange={h => set("hours", h)} />

        <label className="account-check">
          <input id="cardLooking" type="checkbox" checked={f.looking} onChange={e => set("looking", e.target.checked)} />
          {t("card.looking")}
        </label>

        <span className="card-label">{t("card.characters")} <small>{t("card.charactersHint", { n: CARD.characters })}</small></span>
        {mine.characters.length === 0 ? <p>{t("card.noCharacters")}</p> : (
          <ul className="card-pick">
            {mine.characters.map(c => {
              const on = shown.has(c.id);
              return (
                <li key={c.id}>
                  <label className="account-check">
                    <input type="checkbox" checked={on} disabled={!on && shown.size >= CARD.characters} onChange={e => setShown(old => {
                      const next = new Map(old);
                      if (e.target.checked) next.set(c.id, c.note); else next.delete(c.id);
                      return next;
                    })} />
                    {c.name}
                  </label>
                  {on && <input type="text" maxLength={CARD.characterNote} placeholder={t("card.characterNote")} aria-label={t("card.characterNote")}
                                value={shown.get(c.id)} onChange={e => setShown(old => new Map(old).set(c.id, e.target.value))} />}
                </li>
              );
            })}
          </ul>
        )}

        <span className="card-label">{t("card.seenBy")}</span>
        <div className="card-checks">
          {CARD_AUDIENCES.map(a => (
            <label key={a} className="account-check">
              <input type="checkbox" checked={f.seenBy.includes(a)} onChange={e => set("seenBy", toggle<CardAudience>(f.seenBy, a, e.target.checked))} />
              {t(`card.seenBy.${a}`)}
            </label>
          ))}
        </div>

        <ActionButton id="saveCard" className="gold-button" act={async () => {
          await api.post("/api/card", { ...f, systems, characters: [...shown].map(([id, note]) => ({ id, note })) });
          return { kind: "ok", text: t("common.saved") };
        }}>{t("common.save")}</ActionButton>
      </div>
    </div>
  );
}
