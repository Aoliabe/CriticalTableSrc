// Tools.tsx — the ruler, pings, areas, the pencil, moving and the eraser (engine/tools does the rest, on the table).
import { useEffect } from "react";
import { AREAS, CONES, runsTable, type AreaKind } from "@criticaltable/shared";
import areasIcon from "../../../../assets/areasIcon.png";
import drawIcon from "../../../../assets/drawIcon.png";
import tokenIcon from "../../../../assets/tokenIcon.png";
import eraserIcon from "../../../../assets/eraserIcon.png";
import pingIcon from "../../../../assets/pingIcon.png";
import moveIcon from "../../../../assets/movable.png";
import rulerIcon from "../../../../assets/rulerIcon.png";
import spotIcon from "../../../../assets/recenter.png";
import { ActionButton } from "../../../ui/ActionButton";
import { ColorRow } from "../../../ui/ColorRow";
import { IconButton } from "../../../ui/IconButton";
import { clearDrawings, undoDrawing } from "../../store/actions";
import { COLORS, DRAW_WIDTHS, chooseColor, myColor, openSide, pickTool, table, type Tool } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { t as tr } from "../../../i18n/i18n";
import { phone } from "../sheetSwipe";
import { LastChanges } from "./LastChanges";

const TOOLS: Record<Exclude<Tool, "spot">, { icon: string; title: string }> = {   // the master's ping is in Scene → Perception
  ruler: { icon: rulerIcon, title: tr("adventure.rulerSpaceRightButton") },
  ping: { icon: pingIcon, title: tr("adventure.pingHoldLeftButton") },
  area: { icon: areasIcon, title: tr("adventure.areasAltNotGrid") },
  draw: { icon: drawIcon, title: tr("adventure.draw") },
  move: { icon: moveIcon, title: tr("adventure.moveWhatSDrawn") },
  erase: { icon: eraserIcon, title: tr("adventure.eraser") },
};
const AREA_NAMES: Record<AreaKind, string> = { circle: tr("adventure.circle"), cone: tr("adventure.cone"), line: tr("adventure.line"), square: tr("adventure.square") };
const AREA_LOOKS: Record<AreaKind, string> = {
  circle: "M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z", cone: "M3 12L20 4.5A18 18 0 0 1 20 19.5Z", line: "M2.6 18.2L18.2 2.6L21.4 5.8L5.8 21.4Z", square: "M4 4H20V20H4Z",
};

/** The shapes an area is drawn as (and how wide a cone opens): in the tools, and in the pop-up of a roll on targets. `onPick`: one was picked. */
export function AreaShapes({ onPick }: { onPick?: () => void }) {
  const kind = useTable(s => s.areaKind), angle = useTable(s => s.coneAngle);
  return (
    <div className="fog-row" role="group" aria-label={tr("adventure.areas")}>
      {AREAS.map(k => (
        <button key={k} type="button" className={kind === k ? "icon-button active" : "icon-button"} title={AREA_NAMES[k]} aria-label={AREA_NAMES[k]} aria-pressed={kind === k} onClick={() => { table.setState({ areaKind: k }); if (k !== "cone") onPick?.(); }}>
          <svg className="area-look" viewBox="0 0 24 24" aria-hidden="true"><path d={AREA_LOOKS[k]} /></svg>
        </button>
      ))}
      {kind === "cone" && (
        <span className="fog-mode" role="group" aria-label={tr("adventure.howWideOpens")}>
          {CONES.map(c => <button key={c} type="button" className={angle === c ? "note-eye on cone-angle" : "note-eye cone-angle"} aria-pressed={angle === c} onClick={() => { table.setState({ coneAngle: c }); onPick?.(); }}>{c}°</button>)}
        </span>
      )}
    </div>
  );
}

export function Tools() {
  // leaving the tab puts the tool down (the master's ping has its own tab); not on a phone, where the panel covers the table
  useEffect(() => () => { const t = table.getState().tool; if (t && t !== "spot" && !phone()) pickTool(null); }, []);
  /** A phone: out of the way, with the tool on (ToolOn stops it). An area waits for its shape. */
  const toTable = () => { if (phone()) openSide(null); };
  const tool = useTable(s => s.tool), width = useTable(s => s.drawWidth), follows = useTable(s => s.areaFollows);
  const light = useLight(), shown = (Object.keys(TOOLS) as Exclude<Tool, "spot">[]).filter(t => !light || t === "ruler" || t === "ping");  // light: no drawings
  const secret = useTable(s => s.toolSecret), runs = useTable(s => runsTable(s.role)), key = useTable(s => s.myKey);
  const mine = useTable(s => s.drawings.some(d => d.owner === key)), any = useTable(s => s.drawings.length > 0), color = useTable(myColor);
  const title = (t: Exclude<Tool, "spot">) => (t === "ping" && runs ? tr("adventure.shiftEveryoneLooksThere", { title: TOOLS.ping.title }) : TOOLS[t].title);
  return (
    <div className="fog">
      <div className="fog-row tool-row" role="group" aria-label={tr("adventure.tools")}>
        {shown.map(t => (
          <IconButton key={t} className={`icon-button tool-${t}${tool === t ? " active" : ""}`} icon={TOOLS[t].icon} title={title(t)} aria-pressed={tool === t} onClick={() => { pickTool(tool === t ? null : t); if (tool !== t && t !== "area") toTable(); }} />
        ))}
        {runs && tool && (tool === "ruler" || tool === "area" || tool === "draw") && (
          <span className="fog-mode" role="group" aria-label={tr("adventure.whoSees")}>
            <button type="button" className={secret ? "note-eye" : "note-eye on"} title={tr("adventure.playersSee")} aria-label={tr("adventure.playersSee")} aria-pressed={!secret} onClick={() => table.setState({ toolSecret: false })}><i className="eye" /></button>
            <button type="button" className={secret ? "note-eye on" : "note-eye"} title={tr("adventure.onlyThoseWhoRun")} aria-label={tr("adventure.onlyThoseWhoRun")} aria-pressed={secret} onClick={() => table.setState({ toolSecret: true })}><i className="eye shut" /></button>
          </span>
        )}
      </div>
      {tool === "area" && <AreaShapes onPick={toTable} />}
      {(tool === "area" || tool === "move") && (
        <button type="button" className={follows ? "grey-button btn-compact tool-follows on" : "grey-button btn-compact tool-follows"} aria-pressed={follows} onClick={() => table.setState({ areaFollows: !follows })}>
          <img src={tokenIcon} alt="" />{tr("adventure.followToken")}
        </button>
      )}
      {tool === "draw" && (
        <label className="fog-size">{tr("common.size")}
          <input type="range" min={DRAW_WIDTHS[0]} max={DRAW_WIDTHS[1]} value={width} aria-label={tr("common.size")} onChange={e => table.setState({ drawWidth: Number(e.target.value) })} />
          <output>{width}</output>
        </label>
      )}
      <ColorRow colors={COLORS} color={color} label={tr("adventure.color")} onPick={chooseColor} />
      <div className="fog-row">
        <ActionButton className="grey-button btn-compact" title="Ctrl+Z" disabled={!mine} act={undoDrawing}>{tr("common.undo")}</ActionButton>
        <ActionButton className="grey-button btn-compact" disabled={!mine} act={() => clearDrawings(false)}>{tr("adventure.clearMine")}</ActionButton>
        {runs && <ActionButton className="red-button btn-compact" disabled={!any} confirm={{ question: "Everyone's?", yes: tr("common.clear") }} act={() => clearDrawings(true)}>{tr("adventure.clearAll")}</ActionButton>}
      </div>
      {runs && <LastChanges />}
    </div>
  );
}

/** While a tool is on and its tab isn't there: which one, and the way to stop. */
export function ToolOn() {
  const tool = useTable(s => s.tool);
  const there = useTable(s => !s.details && (s.tool === "spot" ? s.side === "scene" && s.sceneTab === "perception" : s.side === "adventure" && s.adventureTab === "tools"));
  if (!tool || there) return null;
  return (
    <button type="button" className="tool-on" title={tr("adventure.stopEscape")} aria-label={tr("adventure.stopUsingTool")} onClick={() => pickTool(null)}>
      <img src={tool === "spot" ? spotIcon : TOOLS[tool].icon} alt="" /><span aria-hidden="true">×</span>
    </button>
  );
}
