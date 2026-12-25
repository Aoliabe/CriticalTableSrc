// Entrance.tsx — where players come into this scene, and the exits that lead to others: areas drawn on the table.
import { useEffect } from "react";
import type { Area } from "@criticaltable/shared";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { lookAt } from "../../engine/camera";
import { leadTo } from "../../engine/passages";
import { setEntrance, setExits } from "../../store/actions";
import { pickArea, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const goTo = (a: Area) => lookAt({ x: a.x + a.w / 2, y: a.y + a.h / 2 });

function Draw({ what }: { what: "entrance" | "exit" }) {
  const on = useTable(s => s.areaPick === what);
  return (
    <button type="button" className={on ? "gold-button btn-compact on" : "gold-button btn-compact"} aria-pressed={on}
            onClick={() => pickArea(on ? null : what)}>{t(on ? "scene.drawArea" : what === "entrance" ? "scene.pickEntrance" : "scene.addExit")}</button>
  );
}

export function Entrance() {
  useEffect(() => () => { if (table.getState().areaPick) pickArea(null); }, []);   // the panel closed, or another tab
  const at = useTable(s => s.entrance), exits = useTable(s => s.exits), maps = useTable(s => s.maps), here = useTable(s => s.mapId);
  const clear = useAction(() => setEntrance(null), err => err.message);
  const remove = useAction((id: string) => setExits(table.getState().exits.filter(e => e.id !== id)), err => err.message);
  return (
    <div className="scene-entrance">
      <h5 className="way-in">{t("scene.entrance")}</h5>
      <p className="scene-hint">{t("scene.entranceHint")}</p>
      <div className="scene-row">
        {at ? <button type="button" className="grey-button btn-compact" onClick={() => goTo(at)}>{t("scene.goToEntrance")}</button>
          : <span className="scene-hint">{t("scene.noEntrance")}</span>}
        <Draw what="entrance" />
        {at && <button type="button" className="red-button btn-compact" onClick={() => void clear.run()}>{t("scene.clear")}</button>}
      </div>
      <InlineNotice notice={clear.notice} />
      <h5 className="way-out">{t("scene.exits")}</h5>
      <p className="scene-hint">{t("scene.exitsHint")}</p>
      {exits.map(e => (
        <div key={e.id} className="scene-row">
          <select className="select-dropdown scene-exit-to" aria-label={t("scene.leadsTo")} value={e.to ?? ""} onChange={ev => leadTo(e.id, ev.target.value || null)}>
            <option value="">{t("scene.chooseScene")}</option>
            {maps.filter(m => m.id !== here).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <button type="button" className="grey-button btn-compact" onClick={() => goTo(e)}>{t("scene.goToEntrance")}</button>
          <button type="button" className="red-button btn-compact" onClick={() => void remove.run(e.id)}>{t("common.remove")}</button>
        </div>
      ))}
      <div className="scene-row"><Draw what="exit" /></div>
      <InlineNotice notice={remove.notice} />
    </div>
  );
}
