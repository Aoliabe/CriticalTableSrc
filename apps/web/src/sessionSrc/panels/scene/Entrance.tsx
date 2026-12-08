// Entrance.tsx — where players' tokens are put when they come to this scene.
import { useEffect } from "react";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { lookAt } from "../../engine/camera";
import { setEntrance } from "../../store/actions";
import { pickEntrance, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

export function Entrance() {
  useEffect(() => () => { if (table.getState().entrancePick) pickEntrance(false); }, []);   // the panel closed, or another tab
  const at = useTable(s => s.entrance), picking = useTable(s => s.entrancePick);
  const { run, notice } = useAction(() => setEntrance(null), err => err.message);
  return (
    <div className="scene-entrance">
      <p className="scene-hint">{t("scene.entranceHint")}</p>
      <div className="scene-row">
        {at ? <button type="button" className="grey-button btn-compact" onClick={() => lookAt(at)}>{t("scene.goToEntrance")}</button>
          : <span className="scene-hint">{t("scene.noEntrance")}</span>}
        <button type="button" className={picking ? "gold-button btn-compact on" : "gold-button btn-compact"} aria-pressed={picking}
                onClick={() => pickEntrance(!picking)}>{picking ? t("scene.clickTable") : t("scene.pickEntrance")}</button>
        {at && <button type="button" className="red-button btn-compact" onClick={() => void run()}>{t("scene.clear")}</button>}
      </div>
      <InlineNotice notice={notice} />
    </div>
  );
}
