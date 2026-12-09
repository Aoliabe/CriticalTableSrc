// Walls.tsx — the tools that draw and erase walls, which stop players' tokens and everyone's sight.
import { useEffect } from "react";
import rulerIcon from "../../../../assets/rulerIcon.png";
import brushIcon from "../../../../assets/brushIcon.png";
import eraserIcon from "../../../../assets/eraserIcon.png";
import removeToolIcon from "../../../../assets/removeToolIcon.png";
import freePointIcon from "../../../../assets/freePointIcon.png";
import snapToCornersIcon from "../../../../assets/snapToCornersIcon.png";
import snapToCenterIcon from "../../../../assets/snapToCenterIcon.png";
import { ActionButton } from "../../../ui/ActionButton";
import { ColorRow } from "../../../ui/ColorRow";
import { IconButton } from "../../../ui/IconButton";
import { eraseWalls } from "../../store/wallHistory";
import { COLORS, chooseWallColor, pickWallTool, table, type WallKind, type WallSnap, type WallTool } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const TOOLS: [WallTool, string, string][] = [["line", rulerIcon, t("scene.line")], ["brush", brushIcon, t("scene.brush")], ["eraser", eraserIcon, t("scene.eraser")], ["remove", removeToolIcon, t("scene.removeWalls")]];
const SNAPS: [WallSnap, string, string][] = [["corner", snapToCornersIcon, t("scene.snapCorner")], ["center", snapToCenterIcon, t("scene.snapCenter")], [null, freePointIcon, t("scene.snapFree")]];
const KINDS: [WallKind, string, string][] = [
  ["all", t("scene.wallBlocksAll"), t("scene.wallBlocksAllHint")],
  ["move", t("scene.wallBlocksMove"), t("scene.wallBlocksMoveHint")],
  ["sight", t("scene.wallBlocksSight"), t("scene.wallBlocksSightHint")],
];
const WALL_COLORS = ["#ff7043", ...COLORS.filter(c => c !== "#ff8a3d"), "#000000"];

export function Walls() {
  useEffect(() => () => pickWallTool(null), []);                         // the panel closed, or another tab
  const kind = useTable(s => s.wallBlocks), tool = useTable(s => s.wallTool), count = useTable(s => s.walls.length), snap = useTable(s => s.wallSnap), color = useTable(s => s.wallColor);
  return (
    <div className="scene-walls">
      <div className="scene-tools" role="toolbar" aria-label={t("scene.walls")}>
        {TOOLS.map(([id, icon, label]) => (
          <IconButton key={id} className={tool === id ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={icon} title={label} aria-pressed={tool === id}
                      onClick={() => pickWallTool(tool === id ? null : id)} />
        ))}
        <span className="scene-tools-gap" />
        {SNAPS.map(([id, icon, label]) => (
          <IconButton key={id ?? "free"} className={snap === id ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={icon} title={label} aria-pressed={snap === id}
                      onClick={() => table.setState({ wallSnap: id })} />
        ))}
      </div>
      <div className="scene-wall-kinds" role="radiogroup" aria-label={t("scene.wallBlocks")}>
        {KINDS.map(([id, label, hint]) => (
          <button key={id} type="button" role="radio" aria-checked={kind === id} title={hint}
                  className={`grey-button btn-compact wall-kind ${id}${kind === id ? " on" : ""}`}
                  onClick={() => table.setState({ wallBlocks: id })}>{label}</button>
        ))}
      </div>
      <ColorRow colors={WALL_COLORS} color={color} label={t("scene.wallColor")} onPick={chooseWallColor} />
      <p className="scene-hint">{tool ? TOOLS.find(([id]) => id === tool)![2] : t("scene.wallsHint")} {t("scene.wallsUndoHint")}</p>
      <div className="scene-row">
        <span className="scene-hint">{t("scene.wallCount", { n: count })}</span>
        {count > 0 && <ActionButton className="red-button btn-compact" confirm={{ question: t("scene.clearWallsQ"), yes: t("common.delete") }}
                                    act={() => eraseWalls(table.getState().walls.map(w => w.id))}>{t("scene.clearWalls")}</ActionButton>}
      </div>
    </div>
  );
}
