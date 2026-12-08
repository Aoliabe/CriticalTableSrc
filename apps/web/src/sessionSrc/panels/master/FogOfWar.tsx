// FogOfWar.tsx — the fog of the map one looks at: its tools, covering or uncovering everything, and seeing it as players do. The same
// tools paint twilight and darkness, where characters see as in that light.
import { useEffect } from "react";
import type { Shade } from "@criticaltable/shared";
import brushIcon from "../../../../assets/brushIcon.png";
import darkIcon from "../../../../assets/darkIcon.png";
import fogIcon from "../../../../assets/fogIcon.png";
import twilightIcon from "../../../../assets/twilightIcon.png";
import eraserIcon from "../../../../assets/eraserIcon.png";
import polygonIcon from "../../../../assets/polygonIcon.png";
import rectangleIcon from "../../../../assets/rectangleIcon.png";
import { ActionButton } from "../../../ui/ActionButton";
import { IconButton } from "../../../ui/IconButton";
import { drawOnFog, undoFog } from "../../store/actions";
import { FOG_SIZES, pickFogTool, setFogSize, table, type FogTool } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t as tr } from "../../../i18n/i18n";

const TOOLS: [FogTool, string, string][] = [
  ["rect", rectangleIcon, tr("gm.rectangle")], ["poly", polygonIcon, tr("gm.polygon")], ["brush", brushIcon, tr("gm.brushAddsFog")], ["eraser", eraserIcon, tr("gm.eraserTakesFogAway")],
];

const LAYERS: ["fog" | Shade, string, string][] = [["fog", fogIcon, tr("gm.fogWar")], ["twilight", twilightIcon, tr("gm.twilight")], ["dark", darkIcon, tr("gm.darkness")]];

export function FogOfWar() {
  const layer = useTable(s => s.fogLayer), tool = useTable(s => s.fogTool), hasMap = useTable(s => s.map.w > 0);
  const fog = useTable(s => (s.fogLayer === "fog" ? s.fog : s.shades[s.fogLayer]) !== null);
  const cover = useTable(s => s.fogCover), size = useTable(s => s.fogSize), preview = useTable(s => s.fogPreview);
  useEffect(() => () => pickFogTool(null), []);       // the panel closed, or another tab: seeing it as players do stays (also below the map)
  if (!hasMap) return <p className="drawer-hint">{tr("gm.noMapYet")}</p>;

  const shapes = tool === "rect" || tool === "poly";
  return (
    <div className="fog">
      <div className="fog-row fog-layers" role="group" aria-label={tr("gm.paintOn")}>
        {LAYERS.map(([l, icon, title]) => (
          <IconButton key={l} className={layer === l ? `icon-button active fog-layer-${l}` : `icon-button fog-layer-${l}`} icon={icon} title={title} aria-pressed={layer === l}
                      onClick={() => table.setState({ fogLayer: l })} />
        ))}
      </div>
      {layer !== "fog" && <p className="scene-hint">{tr("gm.shadeHint")}</p>}
      <div className="fog-row" role="group" aria-label={tr("gm.fogTools")}>
        {TOOLS.map(([t, icon, title]) => (
          <IconButton key={t} className={tool === t ? "icon-button active" : "icon-button"} icon={icon} title={title} aria-pressed={tool === t}
                      onClick={() => pickFogTool(tool === t ? null : t)} />
        ))}
        {shapes && (
          <span className="fog-mode" role="group" aria-label={tr("gm.whatShapesDo")}>
            <button type="button" className={cover ? "note-eye" : "note-eye on"} title={tr("common.reveal")} aria-label={tr("common.reveal")} aria-pressed={!cover} onClick={() => table.setState({ fogCover: false })}><i className="eye" /></button>
            <button type="button" className={cover ? "note-eye on" : "note-eye"} title={tr("gm.cover")} aria-label={tr("gm.cover")} aria-pressed={cover} onClick={() => table.setState({ fogCover: true })}><i className="eye shut" /></button>
          </span>
        )}
      </div>
      {(tool === "brush" || tool === "eraser") && (
        <label className="fog-size">{tr("common.size")}
          <input type="range" min={FOG_SIZES[0]} max={FOG_SIZES[1]} step={0.5} value={size} aria-label={tr("gm.sizeCells")} onChange={e => setFogSize(Number(e.target.value))} />
          <output>{size}</output>
        </label>
      )}
      <div className="fog-row">
        <ActionButton className={fog ? "grey-button btn-compact" : "gold-button btn-compact"} act={() => drawOnFog({ kind: "all", cover: true })}>{tr("gm.coverAll")}</ActionButton>
        <ActionButton className="grey-button btn-compact" disabled={!fog} confirm={{ question: tr("gm.revealWholeMap"), yes: tr("common.reveal") }}
                      act={() => drawOnFog({ kind: "all", cover: false })}>{tr("gm.revealAll")}</ActionButton>
        <ActionButton className="grey-button btn-compact" title="Ctrl+Z" act={undoFog}>{tr("common.undo")}</ActionButton>
        <button type="button" className={preview ? "note-eye on fog-preview" : "note-eye fog-preview"} title={tr("gm.seeAsPlayersDo")} aria-label={tr("gm.seeAsPlayersDo")} aria-pressed={preview}
                onClick={() => table.setState({ fogPreview: !preview })}><i className="eye" /></button>
      </div>
    </div>
  );
}
