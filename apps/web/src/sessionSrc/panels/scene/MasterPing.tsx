// MasterPing.tsx — the master's ping: a click lights the cell and turns every camera (masters, players, spectators) to it.
import { useEffect } from "react";
import spotIcon from "../../../../assets/recenter.png";
import { IconButton } from "../../../ui/IconButton";
import { openSide, pickTool, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t as tr } from "../../../i18n/i18n";
import { phone } from "../sheetSwipe";

export function MasterPing() {
  const on = useTable(s => s.tool === "spot");
  useEffect(() => () => { if (table.getState().tool === "spot" && !phone()) pickTool(null); }, []);     // the panel closed, or another tab (a phone's covers the table)
  return (
    <div className="fog">
      <div className="fog-row">
        <IconButton className={on ? "icon-button tool-spot active" : "icon-button tool-spot"} icon={spotIcon} title={tr("adventure.masterPing")}
                    aria-pressed={on} onClick={() => { pickTool(on ? null : "spot"); if (!on && phone()) openSide(null); }} />
      </div>
    </div>
  );
}
