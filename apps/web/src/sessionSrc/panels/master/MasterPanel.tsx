// MasterPanel.tsx — the panel of those who run the table, opened by the screen below the notebook. Players don't have it.
import { useEffect } from "react";
import { loadBook } from "./effectsFile";
import masterIcon from "../../../../assets/gameMasterIcon.png";
import handoutIcon from "../../../../assets/handoutIcon.png";
import membersIcon from "../../../../assets/membersIcon.png";
import systemIcon from "../../../../assets/config.png";
import resourceIcon from "../../../../assets/resourceIcon.png";
import tokenIcon from "../../../../assets/tokenIcon.png";
import mapsIcon from "../../../../assets/mapsIcon.png";
import gridIcon from "../../../../assets/gridIcon.png";
import { seesHidden } from "@criticaltable/shared";
import { IconButton } from "../../../ui/IconButton";
import { askPeople } from "../../store/sync";
import { openSide, table, type MasterTab } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { Section } from "../drawer/Section";
import { SceneMaps } from "../scene/SceneMaps";
import { GridTab } from "./GridTab";
import { NewToken } from "../tokens/NewToken";
import { TokenDetails } from "../tokens/TokenDetails";
import { Handouts } from "./Handouts";
import { SocialTab } from "./SocialTab";
import { SystemTab } from "./SystemTab";
import { TokenList } from "./TokenList";
import { t } from "../../../i18n/i18n";

const TABS: [MasterTab, string, string][] = [
  ["social", membersIcon, t("gm.social")], ["tokens", tokenIcon, t("gm.tokens")], ["handouts", handoutIcon, t("gm.handouts")], ["system", systemIcon, t("gm.system")],
];
/** A light table has no Scene panel: its one map is here, after tokens; its System is only its resources (and how the ruler measures). */
const LIGHT_TABS: [MasterTab, string, string][] = [
  TABS[0]!, TABS[1]!, ["map", mapsIcon, t("common.map")], TABS[2]!, ["system", resourceIcon, t("common.resources")],
];

export function MasterPanel() {
  const open = useTable(s => s.side === "master"), runs = useTable(s => seesHidden(s.role));
  const tab = useTable(s => s.masterTab), gridAsked = useTable(s => s.gridAsked), details = useTable(s => s.details), waiting = useTable(s => s.requests.length), shows = open && !details;
  useEffect(() => { if (open) askPeople(); }, [open]);         // whose tokens are whose, and to whom handouts may go
  useEffect(() => { if (runs && localStorage.getItem("ownerId")) void loadBook().catch(() => undefined); }, [runs]);   // the master's effects, for the table
  const light = useLight(), tabs = light ? LIGHT_TABS : TABS;
  if (!runs) return null;
  return (
    <>
      <IconButton className={open ? "master-open-button active" : "master-open-button"} icon={masterIcon}
                  title={open ? t("gm.closeGameMasterPanel") : t("gm.gameMaster")} aria-expanded={open} onClick={() => openSide(open ? null : "master")}>
        {waiting > 0 && <span className="tab-badge">{waiting}</span>}
      </IconButton>
      <aside className="master-panel" aria-label={t("gm.gameMaster")} hidden={!open}>
        <div className="drawer-head">
          <h3>{t("gm.gameMaster")}</h3>
          <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("gm.closeGameMasterPanel")} onClick={() => openSide(null)}>×</button>
        </div>
        <div className="drawer-session" hidden={!!details}>
          <nav className="drawer-tabs master-tabs" role="tablist">
            {tabs.map(([id, icon, label]) => (
              <IconButton key={id} className={id === tab ? "drawer-tab active" : "drawer-tab"} icon={icon} title={label} role="tab" aria-selected={id === tab}
                          onClick={() => table.setState({ masterTab: id })} />
            ))}
          </nav>
          {(tab === "handouts" || tab === "system") && <h4 className="drawer-pane-title">{tabs.find(([id]) => id === tab)![2]}</h4>}
          {shows && tab === "handouts" && <Handouts />}
          {/* these stay, so what you've begun is still there when you come back */}
          <div className="drawer-pane" hidden={tab !== "social"}><SocialTab /></div>
          <div className="drawer-pane" hidden={tab !== "system"}><SystemTab /></div>
          {light && shows && tab === "map" && (
            <div className="drawer-pane">
              <SceneMaps />
              <Section id="gm-grid" title={t("gm.grid")} icon={gridIcon} wake={gridAsked} onAwake={() => table.setState({ gridAsked: false })}><GridTab /></Section>
            </div>
          )}
          <div className="drawer-pane" hidden={tab !== "tokens"}>
            <Section id="add-token" title={t("gm.addToken")}><NewToken mayHide /></Section>
            <Section id="on-map" title={t("gm.map")}>{shows && tab === "tokens" && <TokenList />}</Section>
          </div>
        </div>
        {details && <TokenDetails key={details} id={details} />}
      </aside>
    </>
  );
}
