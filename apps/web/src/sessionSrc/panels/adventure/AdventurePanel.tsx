// AdventurePanel.tsx — the panel for playing, opened by the crossed swords below the gear: the turn order, one's characters, and the tools.
import { canAddTokens, seesHidden } from "@criticaltable/shared";
import fightIcon from "../../../../assets/fightIcon.png";
import toolsIcon from "../../../../assets/toolsIcon.png";
import tokenIcon from "../../../../assets/tokenIcon.png";
import turnOrderIcon from "../../../../assets/turnOrderIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { openSide, table, type AdventureTab } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { NewToken } from "../tokens/NewToken";
import { TokenDetails } from "../tokens/TokenDetails";
import { SkinPicker } from "../../dice3d/SkinParts";
import { Tools } from "./Tools";
import { TurnOrder } from "./TurnOrder";
import { t } from "../../../i18n/i18n";

const TABS: [AdventureTab, string, string][] = [["turns", turnOrderIcon, t("adventure.turnOrder")], ["characters", tokenIcon, t("profile.tab.characters")], ["tools", toolsIcon, t("adventure.tools")]];

export function AdventurePanel() {
  const open = useTable(s => s.side === "adventure"), plays = useTable(s => canAddTokens(s.role)), runs = useTable(s => seesHidden(s.role));
  const picked = useTable(s => s.adventureTab), tab = plays ? picked : "turns";
  const details = useTable(s => (seesHidden(s.role) ? null : s.details));
  return (
    <>
      <IconButton className={open ? "adventure-open-button active" : "adventure-open-button"} icon={fightIcon} data-tour="adventure-button"
                  title={open ? t("adventure.closeAdventurePanel") : t("adventure.adventure")} aria-expanded={open} onClick={() => openSide(open ? null : "adventure")} />
      <aside className="adventure-panel" data-tour="adventure" aria-label={t("adventure.adventure")} hidden={!open}>
        <div className="drawer-head">
          <h3>{t("adventure.adventure")}</h3>
          <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("adventure.closeAdventurePanel")} onClick={() => openSide(null)}>×</button>
        </div>
        <div className="drawer-session" hidden={!!details}>
          {plays && (
            <nav className="drawer-tabs master-tabs" role="tablist">
              {TABS.map(([id, icon, label]) => (
                <IconButton key={id} className={id === tab ? "drawer-tab active" : "drawer-tab"} icon={icon} title={label} role="tab" aria-selected={id === tab}
                            onClick={() => table.setState({ adventureTab: id })} />
              ))}
            </nav>
          )}
          <h4 className="drawer-pane-title">{TABS.find(([id]) => id === tab)![2]}</h4>
          <div className="drawer-pane" hidden={tab !== "turns"}><TurnOrder /></div>
          {plays && open && tab === "tools" && <div className="drawer-pane"><Tools /><SkinPicker /></div>}
          {/* players' stays, with what they've begun; those who run the table have theirs in their own panel */}
          {plays && (!runs || (open && tab === "characters")) && <div className="drawer-pane" hidden={tab !== "characters"}><NewToken seeded={!runs} /></div>}
        </div>
        {details && <TokenDetails key={details} id={details} />}
      </aside>
    </>
  );
}
