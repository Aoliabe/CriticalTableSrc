// GridTab.tsx — the grid's settings: they show on the map right away, and save themselves for everyone.
import { useEffect, useState } from "react";
import { clampNumber, type GridType } from "@criticaltable/shared";
import { SavedInput } from "../../../ui/SavedField";
import { changeGrid as change, sendGrid } from "../../store/actions";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const size = (v: number) => clampNumber(v, 8, 1000, 70);
/** Cells are square, but on isometric grids, whose diamonds are as wide and as tall as one wants. */
const resize = (v: number) => { const s = size(v); change(table.getState().grid.type === "isometric" ? { width: s, show: true } : { width: s, height: s, show: true }); };
const reheight = (v: number) => change({ height: size(v), show: true });
/** Diamonds begin twice as wide as they're tall; the others, square. */
function reshape(type: GridType) {
  const { width, height } = table.getState().grid;
  change({ type, show: true, height: type !== "isometric" ? width : width === height ? size(width / 2) : height });
}

export function GridTab() {
  const there = useTable(s => s.map.w > 0), map = useTable(s => s.mapId), { unit, diagonals } = useTable(s => s.system.measures);
  useEffect(() => {
    const leave = () => void sendGrid();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, []);
  if (!there) return <p className="drawer-hint">{t("gm.noMapYet")}</p>;
  return <GridForm key={`${map} ${unit} ${diagonals}`} />;
}

/** How far one cell of this scene's map is: in System → Measuring, beside the unit. */
export function CellDistance({ row }: { row?: boolean }) {
  const there = useTable(s => s.map.w > 0), per = useTable(s => s.grid.perCell), unit = useTable(s => s.grid.unit);
  useEffect(() => () => void sendGrid(), []);
  if (!there) return null;
  return (
    <label className={row ? "system-row" : undefined}>{t("gm.eachCell")} <span className="gp-row">
      <SavedInput type="number" className="session-input-text gp-per" min="0.1" step="0.5" aria-label={t("gm.distanceOneCell")}
                  value={String(per)} onSave={v => { change({ perCell: clampNumber(v, 0.1, 10000, 5) }); void sendGrid(); }} />
      <span className="gp-unit">{unit === "m" ? t("common.meters") : t("common.feet")}</span>
    </span></label>
  );
}

function GridForm() {
  const g = useTable(s => s.grid), map = useTable(s => s.map), waiting = useTable(s => s.gridWaiting);
  const [before] = useState(() => table.getState().grid);      // as it was when the panel opened
  const iso = g.type === "isometric";
  return (
    <div className="grid-panel" aria-label={t("gm.gridSettings")}>
      <label className="gp-check"><input type="checkbox" className="gp-show" checked={g.show} onChange={e => change({ show: e.target.checked })} /> {t("gm.showGrid")}</label>
      <label>{t("gm.shape")} <select className="select-dropdown gp-type" value={g.type} onChange={e => reshape(e.target.value as GridType)}>
        <option value="orthogonal">{t("gm.squares")}</option><option value="hex">{t("gm.hexagons")}</option><option value="isometric">{t("gm.isometric")}</option>
      </select></label>
      <Size label={iso ? t("gm.cellWidth") : t("gm.cellSize")} name="size" value={g.width} onSize={resize} />
      {iso && <Size label={t("gm.cellHeight")} name="height" value={g.height} onSize={reheight} />}
      <label>{t("gm.cellsAcrossMap")} <span className="gp-row">
        <SavedInput type="number" className="session-input-text gp-across" min="1" max="400" value={String(Math.round(map.w / g.width))}
                    onSave={v => { if (Number(v) >= 1) resize(map.w / Number(v)); }} />
        {iso
          ? <>× <SavedInput type="number" className="session-input-text gp-down" min="1" max="400" aria-label={t("gm.cellsDownMap")} value={String(Math.round(map.h / g.height))}
                            onSave={v => { if (Number(v) >= 1) reheight(map.h / Number(v)); }} /> {t("gm.down")}</>
          : <span className="drawer-hint gp-across-hint">× {Math.round(map.h / g.height)} {t("gm.down")}</span>}
      </span></label>
      <Shift label={t("gm.shiftLeftRight")} name="x" value={g.xOffset} cell={g.width} onShift={xOffset => change({ xOffset })} />
      <Shift label={t("gm.shiftUpDown")} name="y" value={g.yOffset} cell={g.height} onShift={yOffset => change({ yOffset })} />
      <label>{t("gm.lineColor")} <span className="gp-row">
        <input type="color" className="gp-color" value={g.color} onChange={e => change({ color: e.target.value, show: true })} />
        <input type="range" className="gp-alpha" min="5" max="100" title={t("gm.opacity")} aria-label={t("gm.lineOpacity")}
               value={Math.round(g.alpha * 100)} onChange={e => change({ alpha: Number(e.target.value) / 100 })} />
      </span></label>
      <div className="modal-actions">
        <span className="note-said" role="status">{waiting ? t("common.saving") : g !== before ? t("gm.savedEveryone") : ""}</span>
        <button type="button" className="grey-button gp-cancel" disabled={g === before} onClick={() => change(before)}>{t("gm.undoChanges")}</button>
      </div>
    </div>
  );
}

type SizeProps = { label: string; name: string; value: number; onSize: (v: number) => void };

function Size({ label, name, value, onSize }: SizeProps) {
  return (
    <label>{label} <span className="gp-row">
      <input type="range" className={`gp-${name}-r`} min="10" max="300" step="1" value={Math.round(value)} onChange={e => onSize(Number(e.target.value))} />
      <SavedInput type="number" className={`session-input-text gp-${name}`} min="8" max="1000" value={String(Math.round(value * 10) / 10)} onSave={v => onSize(Number(v))} /> px
    </span></label>
  );
}

type ShiftProps = { label: string; name: "x" | "y"; value: number; cell: number; onShift: (v: number) => void };

function Shift({ label, name, value, cell, onShift }: ShiftProps) {
  const half = Math.round(cell / 2);
  return (
    <label>{label} <span className="gp-row">
      <input type="range" className={`gp-${name}-off`} min={-half} max={half} step="1" value={value} onChange={e => onShift(Number(e.target.value))} />
      <output className={`gp-${name}-val`}>{Math.round(value)} px</output>
    </span></label>
  );
}
