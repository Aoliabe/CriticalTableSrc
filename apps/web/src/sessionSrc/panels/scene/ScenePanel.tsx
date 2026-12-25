// ScenePanel.tsx — the scenes of the session and what's in the one being looked at: its maps (moved, turned, mirrored,
// resized and laid on each other), its grid, where players come in, and what can be seen there (fog, vision, walls).
// Only those who run the table have it.
import sceneIcon from "../../../../assets/sceneIcon.png";
import mapsIcon from "../../../../assets/mapsIcon.png";
import perceptionIcon from "../../../../assets/perceptionIcon.png";
import wallsIcon from "../../../../assets/wallsIcon.png";
import objectsIcon from "../../../../assets/objectIcon.png";
import doorIcon from "../../../../assets/doorIcon.png";
import gridIcon from "../../../../assets/gridIcon.png";
import fogIcon from "../../../../assets/fogIcon.png";
import visionIcon from "../../../../assets/areaOfVisionIcon.png";
import lightsIcon from "../../../../assets/twilightIcon.png";
import pingIcon from "../../../../assets/recenter.png";
import musicIcon from "../../../../assets/musicIcon.png";
import { seesHidden } from "@criticaltable/shared";
import { IconButton } from "../../../ui/IconButton";
import { openSide, openSceneTab, table, type SceneTab } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { Section } from "../drawer/Section";
import { FogOfWar } from "../master/FogOfWar";
import { GridTab } from "../master/GridTab";
import { MapDrop } from "../master/MapDrop";
import { Music } from "../master/Music";
import { Maps } from "../master/Maps";
import { Vision } from "../master/Vision";
import { Lights } from "./Lights";
import { Doors } from "./Doors";
import { Entrance } from "./Entrance";
import { MasterPing } from "./MasterPing";
import { SceneMaps } from "./SceneMaps";
import { Walls } from "./Walls";
import { t } from "../../../i18n/i18n";

const TABS: [SceneTab, string, string][] = [
  ["scenes", sceneIcon, t("scene.scenes")], ["maps", mapsIcon, t("scene.maps")], ["objects", objectsIcon, t("scene.objects")], ["perception", perceptionIcon, t("scene.perception")],
  ["music", musicIcon, t("common.music")],
];

export function ScenePanel() {
  const open = useTable(s => s.side === "scene"), runs = useTable(s => seesHidden(s.role));
  const tab = useTable(s => s.sceneTab), gridAsked = useTable(s => s.gridAsked);
  const light = useLight();
  if (!runs || light) return null;                         // a light table's one map and grid are in the Master panel
  return (
    <>
      <IconButton className={open ? "scene-open-button active" : "scene-open-button"} icon={sceneIcon}
                  title={open ? t("scene.close") : t("scene.scene")} aria-expanded={open} onClick={() => (open ? openSide(null) : openSceneTab(tab))} />
      <aside className="scene-panel" aria-label={t("scene.scene")} hidden={!open}>
        <div className="drawer-head">
          <h3>{t("scene.scene")}</h3>
          <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("scene.close")} onClick={() => openSide(null)}>×</button>
        </div>
        <div className="drawer-session">
          <nav className="drawer-tabs scene-tabs" role="tablist">
            {TABS.map(([id, icon, label]) => (
              <IconButton key={id} className={id === tab ? "drawer-tab active" : "drawer-tab"} icon={icon} title={label} role="tab" aria-selected={id === tab}
                          onClick={() => table.setState({ sceneTab: id })} />
            ))}
          </nav>
          {open && tab === "scenes" && (
            <>
              <Section id="scene-list" title={t("scene.scenes")} icon={sceneIcon}><Maps /></Section>
              <Section id="gm-grid" title={t("gm.grid")} icon={gridIcon} wake={gridAsked} onAwake={() => table.setState({ gridAsked: false })}><MapDrop /><GridTab /></Section>
              <Section id="scene-entrance" title={t("scene.entranceExits")}><Entrance /></Section>
            </>
          )}
          {open && tab === "maps" && <SceneMaps />}
          {open && tab === "objects" && (
            <>
              <Section id="scene-objects" title={t("scene.objects")} icon={objectsIcon}><SceneMaps objects /></Section>
            </>
          )}
          {open && tab === "music" && <><h4 className="drawer-pane-title">{t("common.music")}</h4><Music /></>}
          {open && tab === "perception" && (
            <>
              <Section id="scene-master-ping" title={t("scene.masterPing")} icon={pingIcon}><MasterPing /></Section>
              <Section id="gm-fog" title={t("gm.fogWar")} icon={fogIcon}><FogOfWar /></Section>
              <Section id="scene-lights" title={t("scene.lights")} icon={lightsIcon}><Lights /></Section>
              <Section id="gm-vision" title={t("gm.vision")} icon={visionIcon}><Vision /></Section>
              <Section id="scene-walls" title={t("scene.walls")} icon={wallsIcon}><Walls /></Section>
              <Section id="scene-doors" title={t("mapDoor.doors")} icon={doorIcon}><Doors /></Section>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
