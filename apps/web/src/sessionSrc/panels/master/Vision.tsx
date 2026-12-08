// Vision.tsx — how far each character sees in each light, how much light there is on the map one looks at, whose sight players get, and what spectators see.
import { MOST_VISION, cleanVision, type Light, type Token, type Vision as Sight } from "@criticaltable/shared";
import normalIcon from "../../../../assets/areaOfVisionIcon.png";
import darkIcon from "../../../../assets/darkIcon.png";
import twilightIcon from "../../../../assets/twilightIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { lookAtToken } from "../../engine/tokens/tokens";
import { changeToken, chooseSharedSight, chooseSpectatorSight, chooseSystem, setLight } from "../../store/actions";
import { isMonsterHere, openCard, pointAt, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { t as tr } from "../../../i18n/i18n";

const LIGHT_LOOKS: [Light, string, string][] = [["normal", normalIcon, tr("gm.normalLight")], ["twilight", twilightIcon, tr("gm.twilight")], ["dark", darkIcon, tr("gm.darkness")]];

export function Vision() {
  const tokens = useTable(s => s.tokens), light = useTable(s => s.light), shared = useTable(s => s.sharedSight), watchAll = useTable(s => s.spectatorsSeeAll);
  useTable(s => s.members);                                  // whose they are decides
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message);
  const characters = Object.values(tokens).filter(t => !isMonsterHere(t)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="vision">
      <label className="monsters-view">{tr("gm.playersSee")}
        <select className="select-dropdown" aria-label={tr("gm.whoseSightPlayersGet")} value={shared === null ? "" : String(shared)}
                onChange={e => { const v = e.target.value === "true"; void run(() => chooseSharedSight(v)); }}>
          {shared === null && <option value="">…</option>}
          <option value="false">{tr("gm.onlyTheirOwnSight")}</option>
          <option value="true">{tr("gm.wholePartySSight")}</option>
        </select>
      </label>
      <label className="monsters-view">{tr("gm.spectatorsSee")}
        <select className="select-dropdown" aria-label={tr("gm.spectatorVision")} value={watchAll === null ? "" : String(watchAll)}
                onChange={e => { const v = e.target.value === "true"; void run(() => chooseSpectatorSight(v)); }}>
          {watchAll === null && <option value="">…</option>}
          <option value="false">{tr("gm.equalToParty")}</option>
          <option value="true">{tr("gm.seeAll")}</option>
        </select>
      </label>
      <div className="vision-row" role="group" aria-label={tr("gm.lightMap")}>
        <span className="vision-light">{LIGHT_LOOKS.find(([l]) => l === light)![2]}</span>
        {LIGHT_LOOKS.map(([l, icon, title]) => (
          <IconButton key={l} className={l === light ? "icon-button active" : "icon-button"} icon={icon} title={title} aria-pressed={l === light}
                      onClick={() => void run(() => setLight(l))} />
        ))}
      </div>
      <InlineNotice notice={notice} />
      <Standard light={light} />
      <ul className="vision-list">{characters.map(t => <Row key={t.id} token={t} light={light} />)}</ul>
      {!characters.length && <p className="drawer-hint">{tr("gm.noCharactersMap")}</p>}
    </div>
  );
}

/** The table's standard sight (System): what a character with an empty box sees. */
function Standard({ light }: { light: Light }) {
  const unit = useTable(s => s.grid.unit), step = useTable(s => s.grid.perCell), vision = useTable(s => s.system.vision);
  const save = (l: Light, v: string) => { const system = table.getState().system; chooseSystem({ ...system, vision: cleanVision({ ...system.vision, [l]: v.trim() }) }); };
  return (
    <div className="vision-row vision-standard">
      <strong className="vision-name" title={tr("gm.visionStandardHint")}>{tr("gm.visionStandard")}</strong>
      {LIGHT_LOOKS.map(([l, , title]) => (
        <SavedInput key={l} type="number" min={0} max={MOST_VISION} step={step} placeholder="∞" className={l === light ? "session-input-text now" : "session-input-text"}
                    title={tr("gm.visionStandardOf", { light: title, unit: unit === "m" ? tr("common.meters") : tr("common.feet") })} aria-label={`${title}: ${tr("gm.visionStandard")}`}
                    value={String(vision[l] ?? "")} onSave={v => save(l, v)} />
      ))}
    </div>
  );
}

function Row({ token: t, light }: { token: Token; light: Light }) {
  const unit = useTable(s => s.grid.unit), step = useTable(s => s.grid.perCell), standard: Sight = useTable(s => s.system.vision), name = t.name || tr("common.token");
  const { run, notice } = useAction((l: Light, v: string) => changeToken(t.id, { vision: cleanVision({ ...t.vision, [l]: v.trim() }) }), err => err.message);
  return (
    <li onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)}>
      <div className="vision-row">
        <button type="button" className="turn-face" title={tr("gm.go")} aria-label={tr("gm.go2", { name })} onClick={() => lookAtToken(t.id)} onDoubleClick={() => openCard(t.id)}><TokenPortrait token={t} /></button>
        <strong className="vision-name">{t.name || tr("common.token")}</strong>
        {LIGHT_LOOKS.map(([l, , title]) => (
          <SavedInput key={l} type="number" min={0} max={MOST_VISION} step={step} placeholder={String(standard[l] ?? "∞")} className={l === light ? "session-input-text now" : "session-input-text"}
                      title={tr("gm.howFarSees", { light: title, name, unit: unit === "m" ? tr("common.meters") : tr("common.feet") })} aria-label={`${title}: ${name}`}
                      value={String(t.vision?.[l] ?? "")} onSave={v => void run(l, v)} />
        ))}
      </div>
      <InlineNotice notice={notice} />
    </li>
  );
}
