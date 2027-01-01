// SystemTab.tsx — the table's own rules (and the files they're kept in, SystemFiles.tsx), as far as its rolls and distances go, and what its tokens track. No game is named: the master sets them.
// One part at a time: basics (files, map, turns), sheets (converters, model sheets, bestiaries), rolls (dice, attacks and saves, criticals), damage, health, effects, lists, kinds, actions, resources, tokens.
// The parts (systemParts.tsx and the sections) edit the table's rules through tableSystem.ts; the system workshop shows them on a draft.
import { useEffect, useState } from "react";
import { ResourceEditor } from "../drawer/ResourceEditor";
import { ActionsSection, KindsSection, ListsSection } from "./ActionsSection";
import { CreationSection } from "./GrantsEditor";
import { TurnsSection } from "./TurnsSection";
import { EffectsSection } from "./EffectsSection";
import { Bestiaries } from "./Bestiaries";
import { CellDistance } from "./GridTab";
import { ModelSheet } from "./ModelSheet";
import { SheetStandard } from "./SheetStandard";
import { SystemFiles } from "./SystemFiles";
import { DamagePart, HealthPart, MeasuresSection, RollsPart } from "./systemParts";
import { SystemProvider } from "./systemSource";
import { useTableSystem } from "./tableSystem";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { TokensSection } from "./TokensSection";
import { t } from "../../../i18n/i18n";

/** The System tab's parts, one shown at a time; each person's last one is remembered in their browser. */
const SYSTEM_PARTS = ["basics", "sheets", "rolls", "damage", "health", "effects", "lists", "kinds", "actions", "resources", "tokens"] as const;
type SystemPart = (typeof SYSTEM_PARTS)[number];
const PART_NAMES: Record<SystemPart, string> = {
  basics: "gm.sysBasics", sheets: "sheetStd.title", rolls: "common.rolls", damage: "gm.damageSection", health: "gm.sysHealth", effects: "gm.effects", lists: "gm.actions.lists", kinds: "gm.actions.kinds", actions: "gm.actions", resources: "common.resources", tokens: "gm.tokens",
};
const PART_KEY = "ct-system-part";
function lastPart(): SystemPart {
  try { const v = localStorage.getItem(PART_KEY); return SYSTEM_PARTS.includes(v as SystemPart) ? (v as SystemPart) : "basics"; } catch { return "basics"; }
}

export function SystemTab() {
  const source = useTableSystem();
  return <SystemProvider value={source}>{source.light ? <LightSystem /> : <Parts />}</SystemProvider>;
}

/** A light table: no sheets, rolls on targets or turn economy. */
function LightSystem() {
  const adding = useAsked(() => { /* it has no parts */ });
  return (
    <div className="system">
      <ResourceEditor adding={adding} />
      <MeasuresSection more={<CellDistance row />} />
    </div>
  );
}

/** What another panel asked to see here: one of the parts, or a new resource to fill in. Returns how many of those were asked for. */
function useAsked(choose: (id: SystemPart) => void): number {
  const asked = useTable(s => s.systemAsked), [adding, setAdding] = useState(0);
  useEffect(() => {
    if (!asked) return;
    if (asked === "newResource") setAdding(n => n + 1);
    choose(asked === "newResource" ? "resources" : asked as SystemPart);
    table.setState({ systemAsked: null });
  }, [asked]);
  return adding;
}

function Parts() {
  const [part, setPart] = useState<SystemPart>(lastPart);
  const choose = (id: SystemPart) => { setPart(id); try { localStorage.setItem(PART_KEY, id); } catch { /* private mode etc. */ } };
  const adding = useAsked(choose);
  const pane = (id: SystemPart) => ({ className: "system", role: "tabpanel", id: `system-${id}-pane`, hidden: part !== id });
  return (<>
    <nav className="system-tabs" role="tablist" aria-label={t("gm.system")}>
      {SYSTEM_PARTS.map(id => (
        <button key={id} type="button" className={id === part ? "system-tab active" : "system-tab"} role="tab" aria-selected={id === part}
                aria-controls={`system-${id}-pane`} onClick={() => choose(id)}>{t(PART_NAMES[id])}</button>
      ))}
    </nav>
    <div {...pane("basics")}>
      <SystemFiles />
      <MeasuresSection more={<CellDistance row />} />
      <TurnsSection />
    </div>
    <div {...pane("sheets")}>
      <SheetStandard model={sample => <ModelSheet sample={sample} />} />
      <Bestiaries />
    </div>
    <div {...pane("rolls")}><RollsPart /></div>
    <div {...pane("damage")}><DamagePart /></div>
    <div {...pane("health")}><HealthPart /></div>
    <div {...pane("effects")}><EffectsSection /></div>
    <div {...pane("lists")}><ListsSection /></div>
    <div {...pane("kinds")}><KindsSection /></div>
    <div {...pane("actions")}><ActionsSection /><CreationSection /></div>
    <div {...pane("resources")}><ResourceEditor adding={adding} /></div>
    <div {...pane("tokens")}><TokensSection /></div>
  </>);
}
