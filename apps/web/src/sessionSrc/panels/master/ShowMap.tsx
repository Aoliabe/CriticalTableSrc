// ShowMap.tsx — showing a map to the players: who comes along. And, while the master looks at another one, where the players are.
import { useState } from "react";
import { isMonster, seesHidden } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { Modal } from "../../../ui/Modal";
import { middleOf } from "../../engine/map";
import { lookAtMap, showMap } from "../../store/actions";
import { askToShow } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { t as tr } from "../../../i18n/i18n";

export function ShowMap() {
  const id = useTable(s => s.showing);
  return id ? <Dialog key={id} id={id} /> : null;
}

function Dialog({ id }: { id: string }) {
  const maps = useTable(s => s.maps), active = useTable(s => s.activeMap), members = useTable(s => s.members);
  const [staying, setStaying] = useState<string[]>([]);       // everyone comes, unless unticked
  const to = maps.find(m => m.id === id), from = maps.find(m => m.id === active);
  const close = () => askToShow(null);
  if (!to || !from || to === from) return null;
  const players = from.tokens.filter(t => !isMonster(t, members.find(m => m.k === t.owner)?.role));

  return (
    <Modal label={tr("gm.showPlayers", { name: to.name })} className="modal-content show-map" onClose={close}>
      <h3 className="modal-title">{to.name}</h3>
      {players.length > 0 && (
        <ul className="show-list">
          {players.map(t => (
            <li key={t.id}>
              <label>
                <input type="checkbox" checked={!staying.includes(t.id)} onChange={e => setStaying(e.target.checked ? staying.filter(x => x !== t.id) : [...staying, t.id])} />
                <span className="turn-face"><TokenPortrait token={t} /></span>{t.name || tr("common.token")}
              </label>
            </li>
          ))}
        </ul>
      )}
      {from.fighting && <p>{tr("gm.fightAtEnds", { name: from.name })}</p>}
      <div className="modal-actions">
        <button type="button" className="grey-button" onClick={close}>{tr("common.cancel")}</button>
        <ActionButton className="gold-button" act={async () => {
          await showMap(to.id, players.map(t => t.id).filter(x => !staying.includes(x)), await middleOf(to));
          close();
        }}>{tr("gm.showPlayers2")}</ActionButton>
      </div>
    </Modal>
  );
}

/** Over the map, for someone who looks at another one than the players. */
export function Elsewhere() {
  const runs = useTable(s => seesHidden(s.role)), mapId = useTable(s => s.mapId), active = useTable(s => s.activeMap);
  const there = useTable(s => s.maps.find(m => m.id === s.activeMap)?.name), here = useTable(s => s.maps.find(m => m.id === s.mapId)?.name);
  if (!runs || !mapId || !active || mapId === active) return null;
  return (
    <section className="elsewhere" aria-label={tr("gm.whereYouAre")}>
      <i className="eye shut" />
      <span><strong>{here}</strong> {tr("gm.playersThere")} {there}</span>
      <button type="button" className="gold-button btn-compact" onClick={() => askToShow(mapId)}>{tr("gm.show2")}</button>
      <ActionButton className="grey-button btn-compact" act={() => lookAtMap(active)}>{tr("gm.goBack")}</ActionButton>
    </section>
  );
}
