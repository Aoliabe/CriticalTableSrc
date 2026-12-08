// Lights.tsx — lights the master puts on the scene: within its reach, and not behind a wall, it's brighter than the map's own light
// (Vision). In darkness the master picks how bright: twilight or normal light.
import { useEffect } from "react";
import { shadesIn, type Light, type MapLight } from "@criticaltable/shared";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { lookAt } from "../../engine/camera";
import { setLights } from "../../store/actions";
import { pickLight, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

export function Lights() {
  useEffect(() => () => { if (table.getState().lightPick) pickLight(false); }, []);      // the panel closed, or another tab
  const lights = useTable(s => s.lights), light = useTable(s => s.light), painted = useTable(s => shadesIn(s.shades).join()), picking = useTable(s => s.lightPick), unit = useTable(s => s.grid.unit);
  const { run, notice } = useAction((next: MapLight[]) => setLights(next), err => err.message);
  const change = (id: string, patch: Partial<MapLight>) => void run(lights.map(l => (l.id === id ? { ...l, ...patch } : l)));
  return (
    <div className="scene-lights">
      <p className="scene-hint">{t(light === "normal" && !painted ? "scene.lightsNormal" : "scene.lightsHint")}</p>
      <ul className="scene-lights-list">
        {lights.map((l, i) => (
          <li key={l.id} className="scene-row">
            <button type="button" className="link-button" title={t("scene.goToLight")} onClick={() => lookAt(l)}>💡 {i + 1}</button>
            {(light === "dark" || painted.includes("dark")) && (
              <select className="select-dropdown" aria-label={t("scene.lightLevel")} value={l.level} onChange={e => change(l.id, { level: e.target.value as Light })}>
                <option value="normal">{t("gm.normalLight")}</option>
                <option value="twilight">{t("gm.twilight")}</option>
              </select>
            )}
            <label className="scene-light-all" title={t("scene.lightAllHint")}>
              <input type="checkbox" checked={!!l.all} onChange={e => { const { all: _a, ...rest } = l; void run(lights.map(x => (x.id === l.id ? (e.target.checked ? { ...rest, all: true as const } : rest) : x))); }} />
              {t("scene.lightAll")}
            </label>
            {!l.all && <>
              <SavedInput type="number" className="session-input-text scene-light-range" min={0} max={1000} step="any" aria-label={t("scene.lightRange")} title={t("scene.lightRange")}
                          value={String(l.range)} onSave={v => change(l.id, { range: Math.max(0, Number(v) || 0) })} />
              <span>{unit}</span>
            </>}
            <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => void run(lights.filter(x => x.id !== l.id))}>×</button>
          </li>
        ))}
      </ul>
      <button type="button" className={picking ? "gold-button btn-compact on" : "gold-button btn-compact"} aria-pressed={picking}
              onClick={() => pickLight(!picking)}>{picking ? t("scene.clickTable") : `+ ${t("scene.light")}`}</button>
      <InlineNotice notice={notice} />
    </div>
  );
}
