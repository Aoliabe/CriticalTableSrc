// TableCardEditor.tsx — a table's public card, for its owner and admins: listed in the Session Finder or not, and what it says.
import { useState } from "react";
import { CARD_LANGUAGES, TABLE_CARD, type TableCard } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { HoursGrid } from "../../ui/card/HoursGrid";
import { languageName } from "../../ui/card/PlayerCard";
import { TableCardView } from "../../ui/card/TableCard";
import { Modal } from "../../ui/Modal";
import { useLoad } from "../../ui/useLoad";

type Edit = { public: boolean; card: TableCard };
export const setPublic = (sessionId: string, on: boolean) => api.patch(`/api/finder/${sessionId}/public`, { public: on });

/** The Public checkbox of a table's Manage window, and the button that opens its card. */
export function PublicTable({ sessionId }: { sessionId: string }) {
  const t = useT();
  const { data, reload } = useLoad(() => api.get<Edit>(`/api/finder/${sessionId}`), [sessionId]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  return (
    <div className="public-table">
      <label className="control-sheets" title={t("finder.publicHint")}>
        <input id="tablePublic" type="checkbox" checked={data.public} disabled={busy}
               onChange={async e => { setBusy(true); try { await setPublic(sessionId, e.target.checked); await reload(); } finally { setBusy(false); } }} />
        {t("finder.public")}
      </label>
      <button type="button" className="grey-button" onClick={() => setEditing(true)}>{t("finder.editCard")}</button>
      {editing && <TableCardModal sessionId={sessionId} onClose={() => { setEditing(false); void reload(); }} />}
    </div>
  );
}

export function TableCardModal({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const t = useT();
  const { data, error } = useLoad(() => api.get<Edit>(`/api/finder/${sessionId}`), [sessionId]);
  return (
    <Modal label={t("finder.cardTitle")} onClose={onClose} className="modal-content table-card-modal">
      <h2>{t("finder.cardTitle")}</h2>
      {data ? <Editor edit={data} onClose={onClose} /> : <p>{error ? error.message : t("card.loading")}</p>}
    </Modal>
  );
}

function Editor({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const t = useT();
  const [c, setC] = useState(edit.card);
  const [listed, setListed] = useState(edit.public);
  const set = <K extends keyof TableCard>(k: K, v: TableCard[K]) => setC(old => ({ ...old, [k]: v }));
  const spots = (v: string) => Math.max(0, Math.min(TABLE_CARD.spots, Math.floor(Number(v)) || 0));
  return (
    <div className="public-card">
      <div className="public-card-preview"><TableCardView card={c} /></div>
      <div className="account-form public-card-form">
        <label className="account-check">
          <input type="checkbox" checked={listed} onChange={e => setListed(e.target.checked)} />{t("finder.public")}
        </label>
        <label htmlFor="tableSystem">{t("finder.system")}</label>
        <input id="tableSystem" type="text" maxLength={TABLE_CARD.system} placeholder="D&D 5e" value={c.system} onChange={e => set("system", e.target.value)} />

        <label htmlFor="tableAbout">{t("finder.about")}</label>
        <textarea id="tableAbout" maxLength={TABLE_CARD.about} rows={3} value={c.about} onChange={e => set("about", e.target.value)} />

        <span className="card-label">{t("card.languages")}</span>
        <div className="card-checks">
          {CARD_LANGUAGES.map(l => (
            <label key={l} className="account-check">
              <input type="checkbox" checked={c.languages.includes(l)}
                     onChange={e => set("languages", e.target.checked ? [...c.languages, l] : c.languages.filter(x => x !== l))} />
              {languageName(l)}
            </label>
          ))}
        </div>

        <div className="table-spots-edit">
          <label>{t("finder.playerSpots")}
            <input id="tablePlayerSpots" type="number" min={0} max={TABLE_CARD.spots} value={c.playerSpots} onChange={e => set("playerSpots", spots(e.target.value))} />
          </label>
          <label>{t("finder.spectatorSpots")}
            <input id="tableSpectatorSpots" type="number" min={0} max={TABLE_CARD.spots} value={c.spectatorSpots} onChange={e => set("spectatorSpots", spots(e.target.value))} />
          </label>
        </div>

        <span className="card-label">{t("finder.when")} <small>{t("card.hoursHint")}</small></span>
        <HoursGrid hours={c.hours} onChange={h => set("hours", h)} />

        <div className="modal-footer">
          <ActionButton id="saveTableCard" className="gold-button" act={async () => {
            const { system, languages, hours, about, playerSpots, spectatorSpots } = c;
            await api.post(`/api/finder/${c.id}`, { system, languages, hours, about, playerSpots, spectatorSpots });
            if (listed !== edit.public) await setPublic(c.id, listed);
            return { kind: "ok", text: t("common.saved") };
          }}>{t("common.save")}</ActionButton>
          <button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button>
        </div>
      </div>
    </div>
  );
}
