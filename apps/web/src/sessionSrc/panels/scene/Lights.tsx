// Lights.tsx — lights the master puts on the scene: within its reach, and not behind a wall, it's brighter than the map's own light
// (Vision). In darkness the master picks how bright: twilight or normal light. A light may glow in a color everyone sees (glowCanvas.ts).
// Each light is a card: its head (go to it, how bright, ×), then how far it reaches and its glow.
import { useEffect, useRef } from "react";
import { shadesIn, type Light, type MapLight } from "@criticaltable/shared";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { lookAt } from "../../engine/camera";
import { setLights } from "../../store/actions";
import { pickLight, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

/** A new glow's color: a lamp's warm yellow. */
export const WARM = "#ffc861";

/** A color box that saves once the picker is closed, not on every shade passed while dragging. */
export function ColorPick({ value, onPick }: { value: string; onPick: (color: string) => void }) {
  const box = useRef<HTMLInputElement>(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const el = box.current!, done = () => { if (el.value !== value) pick.current(el.value); };
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, [value]);
  return <input ref={box} type="color" className="scene-light-color" aria-label={t("scene.lightColor")} title={t("scene.lightColor")} defaultValue={value} key={value} />;
}

export function Lights() {
  useEffect(() => () => { if (table.getState().lightPick) pickLight(false); }, []);      // the panel closed, or another tab
  const lights = useTable(s => s.lights), light = useTable(s => s.light), painted = useTable(s => shadesIn(s.shades).join()), picking = useTable(s => s.lightPick), unit = useTable(s => s.grid.unit);
  const { run, notice } = useAction((next: MapLight[]) => setLights(next), err => err.message);
  const put = (id: string, make: (l: MapLight) => MapLight) => void run(lights.map(l => (l.id === id ? make(l) : l)));
  const change = (id: string, patch: Partial<MapLight>) => put(id, l => ({ ...l, ...patch }));
  /** Without the key (unchecked boxes leave no trace in the saved light). */
  const drop = (id: string, key: "all" | "color") => put(id, l => { const { [key]: _x, ...rest } = l; return rest; });
  const dark = light === "dark" || painted.includes("dark");
  return (
    <div className="scene-lights">
      <p className="scene-hint">{t(light === "normal" && !painted ? "scene.lightsNormal" : "scene.lightsHint")}</p>
      <ul className="scene-lights-list">
        {lights.map((l, i) => (
          <li key={l.id} className="scene-light">
            <div className="scene-light-line">
              <button type="button" className="link-button scene-light-go" title={t("scene.goToLight")} onClick={() => lookAt(l)}>
                <span className="scene-light-dot" style={l.color ? { background: l.color, boxShadow: `0 0 6px ${l.color}` } : undefined} />{t("scene.light")} {i + 1}
              </button>
              {dark && (
                <select className="select-dropdown" aria-label={t("scene.lightLevel")} value={l.level} onChange={e => change(l.id, { level: e.target.value as Light })}>
                  <option value="normal">{t("gm.normalLight")}</option>
                  <option value="twilight">{t("gm.twilight")}</option>
                </select>
              )}
              <button type="button" className="grey-button scene-light-remove" aria-label={t("common.remove")} onClick={() => void run(lights.filter(x => x.id !== l.id))}>×</button>
            </div>
            <div className="scene-light-line">
              {l.all
                ? <span className="scene-light-reach">{t("scene.lightAll")}</span>
                : <span className="scene-light-reach">
                    <SavedInput type="number" className="session-input-text scene-light-range" min={0} max={1000} step="any" aria-label={t("scene.lightRange")} title={t("scene.lightRange")}
                                value={String(l.range)} onSave={v => change(l.id, { range: Math.max(0, Number(v) || 0) })} />
                    <span>{unit}</span>
                  </span>}
              <label className="scene-light-check" title={t("scene.lightAllHint")}>
                <input type="checkbox" checked={!!l.all} onChange={e => (e.target.checked ? change(l.id, { all: true }) : drop(l.id, "all"))} />
                {t("scene.lightAll")}
              </label>
            </div>
            <div className="scene-light-line">
              <label className="scene-light-check" title={t("scene.lightGlowHint")}>
                <input type="checkbox" checked={!!l.color} onChange={e => (e.target.checked ? change(l.id, { color: WARM }) : drop(l.id, "color"))} />
                {t("scene.lightGlow")}
              </label>
              {l.color && <ColorPick value={l.color} onPick={color => change(l.id, { color })} />}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className={picking ? "gold-button btn-compact on" : "gold-button btn-compact"} aria-pressed={picking}
              onClick={() => pickLight(!picking)}>{picking ? t("scene.clickTable") : `+ ${t("scene.light")}`}</button>
      <InlineNotice notice={notice} />
    </div>
  );
}
