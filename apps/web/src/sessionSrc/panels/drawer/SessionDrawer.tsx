// SessionDrawer.tsx — the settings panel on the right, opened by the gear in the top-right corner.
// Tabs: Members (players and spectators; those who run the table have them in the Game master panel) · Assets (anyone who may add
// tokens) · Dice (3D dice and their look, everyone) · Integrations (Beyond20, whoever plays). After them, the way out of the session.
import { useEffect, useRef } from "react";
import assetsIcon from "../../../../assets/assetsIcon.png";
import leaveIcon from "../../../../assets/logoff.png";
import membersIcon from "../../../../assets/membersIcon.png";
import settingsIcon from "../../../../assets/settingsIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { closeDetails, openSide, openTab, table, tabsOf, type TabName } from "../../store/tableStore";
import { askPeople } from "../../store/sync";
import { useTable } from "../../store/useTable";
import { AssetsTab } from "./AssetsTab";
import { Members } from "./Members";
import { Section } from "./Section";
import { t as tr } from "../../../i18n/i18n";
import { startTour } from "../tour/Tour";
import { DiceLook } from "../../dice3d/SkinParts";
import diceIcon from "../../../../assets/diceIcon.png";
import integrationsIcon from "../../../../assets/integrationsIcon.png";
import { Integrations } from "./Integrations";

/** Icon tabs: the label is the tooltip and the screen-reader name. */
const TABS: Record<TabName, { icon: string; label: string }> = {
  members: { icon: membersIcon, label: tr("manage.members") },
  assets: { icon: assetsIcon, label: tr("profile.tab.assets") },
  dice: { icon: diceIcon, label: tr("drawer.dice") },
  integrations: { icon: integrationsIcon, label: tr("drawer.integrations") },
};

export function SessionDrawer() {
  const side = useTable(s => s.side), open = side === "settings", tab = useTable(s => s.tab);
  const role = useTable(s => s.role), name = useTable(s => s.name);
  const drawer = useRef<HTMLElement>(null);
  const names = tabsOf(role);
  const current = names.includes(tab) ? tab : names[0]!;
  const shows = (t: TabName) => open && current === t;

  useEffect(() => { document.body.classList.toggle("drawer-open", side !== null); }, [side]);
  useEffect(() => { if (open) askPeople(); }, [open]);
  useEffect(() => { drawer.current!.scrollTop = 0; }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = table.getState();
      if (e.key !== "Escape" || !s.side || s.card || document.querySelector(".modal-open")) return;
      if (s.details) closeDetails(); else openSide(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const pane = (t: TabName) => ({ className: "drawer-pane", role: "tabpanel", hidden: current !== t });
  return (
    <>
      <IconButton className={open ? "menu-open-button active" : "menu-open-button"} icon={settingsIcon}
                  title={open ? tr("drawer.closeSettings") : tr("drawer.settings")} aria-expanded={open} onClick={() => openSide(open ? null : "settings")} />

      <aside ref={drawer} className="session-drawer" data-tour="settings" aria-label={tr("drawer.settings")} hidden={!open}>
        <div className="drawer-head">
          <h3>{name || tr("drawer.session")}</h3>
          <button type="button" className="drawer-close" title={tr("common.close")} aria-label={tr("drawer.closeSettings")} onClick={() => openSide(null)}>×</button>
        </div>

        <div className="drawer-session">
          <NextSession />
          <div className="drawer-bar">
            {names.length > 1 && (
              <nav className="drawer-tabs" role="tablist">
                {names.map(t => (
                  <IconButton key={t} className={t === current ? "drawer-tab active" : "drawer-tab"} icon={TABS[t].icon} title={TABS[t].label}
                              role="tab" aria-selected={t === current} onClick={() => openTab(t)} />
                ))}
              </nav>
            )}
            <button type="button" className="drawer-tour" title={tr("tour.again")} aria-label={tr("tour.again")} onClick={startTour}>?</button>
            <Leave />
          </div>
          {/* every pane stays, so what you've begun in one is still there when you come back */}
          {names.includes("members") && <div {...pane("members")}><Section id="members" title={tr("manage.members")} icon={membersIcon}><Members /></Section></div>}
          {names.includes("assets") && (
            <div {...pane("assets")}><h4 className="drawer-pane-title">{tr("profile.tab.assets")}</h4><AssetsTab active={shows("assets")} /></div>
          )}
          {names.includes("dice") && <div {...pane("dice")}><h4 className="drawer-pane-title">{tr("drawer.dice")}</h4><DiceLook /></div>}
          {names.includes("integrations") && <div {...pane("integrations")}><h4 className="drawer-pane-title">{tr("drawer.integrations")}</h4><Integrations /></div>}
        </div>
      </aside>
    </>
  );
}

export const pretty = (v: string | null) =>
  v ? new Date(v).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : tr("drawer.notScheduled");

/** Only goes elsewhere: you stay a member, and a guest can come back. */
function Leave() {
  const [href, title] = useTable(s => s.loggedIn) ? ["profile.html", tr("drawer.exitProfile")] as const : ["index.html", tr("drawer.exitHomePage")] as const;
  return <a className="drawer-leave" href={href} title={title} aria-label={title}><img src={leaveIcon} alt="" /></a>;
}

function NextSession() {
  return <p className="drawer-next">{tr("drawer.nextSession")} {pretty(useTable(s => s.scheduledAt))}</p>;
}
