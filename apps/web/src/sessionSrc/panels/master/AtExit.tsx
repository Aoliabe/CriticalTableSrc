// AtExit.tsx — once every player's character stands in the same exit, whoever runs the table is asked to send them on.
import { useEffect, useRef, useState } from "react";
import { exitOfAll, kindOf, runsTable } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { centerOf } from "../../engine/cells";
import { middleOf } from "../../engine/map";
import { showMap } from "../../store/actions";
import type { TableState } from "../../store/tableStore";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const STILL_MS = 600;              // they stand there for this long, not only pass by

const partyOf = (s: TableState) => Object.values(s.tokens).filter(x => kindOf(x, s.members.find(m => m.k === x.owner)?.role) === "pc");
/** The exit they all stand in, on the scene where the players are. */
const exitNow = (s: TableState) =>
  !s.exits.length || !runsTable(s.role) || s.mapId !== s.activeMap ? null : exitOfAll(s.exits, partyOf(s).map(x => centerOf(s.grid, x, x)))?.id ?? null;

export function AtExit() {
  const now = useTable(exitNow), mapId = useTable(s => s.mapId), active = useTable(s => s.activeMap);
  const [still, setStill] = useState<string | null>(null), [no, setNo] = useState<string | null>(null);
  const was = useRef<string | null>(null);
  useEffect(() => {
    if (active && mapId === active && was.current !== active) {
      if (was.current) setNo(now);                             // they came in where an exit is: not back at once
      was.current = active;
    }
    if (!now) { setStill(null); if (mapId === active) setNo(null); return; }      // someone left: asked again next time
    const timer = window.setTimeout(() => setStill(now), STILL_MS);
    return () => window.clearTimeout(timer);
  }, [now, mapId, active]);
  const to = useTable(s => s.maps.find(m => m.id === s.exits.find(e => e.id === now)?.to)), from = useTable(s => s.maps.find(m => m.id === s.activeMap));
  if (!now || now !== still || now === no || !to) return null;
  return (
    <section className="elsewhere at-exit" aria-live="polite">
      <span>{t("scene.allAtExit")} <strong>{t("scene.sendTo", { name: to.name })}</strong>{from?.fighting && <> {t("gm.fightAtEnds", { name: from.name })}</>}</span>
      <ActionButton className="gold-button btn-compact" act={async () => showMap(to.id, partyOf(table.getState()).map(x => x.id), await middleOf(to))}>{t("scene.sendPlayers")}</ActionButton>
      <button type="button" className="grey-button btn-compact" onClick={() => setNo(now)}>{t("scene.notYet")}</button>
    </section>
  );
}
