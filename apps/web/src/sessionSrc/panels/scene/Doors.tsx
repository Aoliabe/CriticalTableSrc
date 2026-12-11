// Doors.tsx — the doors of the scene, in the Perception tab (below Walls): draw them (the door tool), go to each, open or close it, lock it (only
// those who run the table open a locked door), and give it pictures (closed and open), laid along its wall.
import { useEffect, useState } from "react";
import doorIcon from "../../../../assets/doorIcon.png";
import editIcon from "../../../../assets/editIcon.png";
import lockedIcon from "../../../../assets/lockedIcon.png";
import unlockedIcon from "../../../../assets/unlockedIcon.png";
import { DOOR_LOOKS, DOOR_NAME, doorMiddle, type DoorLook, type Wall } from "@criticaltable/shared";
import { isPicture } from "../../../shared/filetype";
import { DropZone } from "../../../ui/files/DropZone";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { lookAt } from "../../engine/camera";
import { keepAvailable } from "../../files/availability";
import { registerLocalAsset } from "../../files/transfer";
import { doorAction } from "../../store/actions";
import { pickWallTool, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { Thumb } from "../master/Maps";
import { t } from "../../../i18n/i18n";

type Which = (typeof DOOR_LOOKS)[number];

export function Doors() {
  const walls = useTable(s => s.walls), doors = walls.filter(w => w.door), drawing = useTable(s => s.wallTool === "door");
  useEffect(() => () => { if (table.getState().wallTool === "door") pickWallTool(null); }, []);      // the panel closed, or another tab
  return (
    <div className="scene-doors">
      <div className="door-head">
        <IconButton className={drawing ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={doorIcon} title={t("scene.doorTool")} aria-pressed={drawing}
                    onClick={() => pickWallTool(drawing ? null : "door")} />
      </div>
      {drawing && <p className="scene-hint">{t("scene.doorTool")}</p>}
      {doors.length === 0 ? <p className="scene-hint">{t("mapDoor.none")}</p> : (
        <>
          <p className="scene-hint">{t("mapDoor.lookHint")}</p>
          <ul className="door-list">{doors.map((w, i) => <DoorRow key={w.id} wall={w} n={i + 1} />)}</ul>
        </>
      )}
    </div>
  );
}

function DoorRow({ wall: w, n }: { wall: Wall; n: number }) {
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message || t("scene.couldNotSave"));
  const d = w.door!, [naming, setNaming] = useState(false);
  const rename = (text: string) => { setNaming(false); if (text.trim() !== (d.name ?? "")) void run(() => doorAction(w.id, { name: text })); };
  return (
    <li className="door-row">
      <div className="door-top">
        {naming
          ? <input className="door-name" autoFocus maxLength={DOOR_NAME} defaultValue={d.name ?? ""} placeholder={t("mapDoor.numbered", { n })} aria-label={t("mapDoor.rename")}
                   onBlur={e => rename(e.currentTarget.value)}
                   onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { e.stopPropagation(); setNaming(false); } }} />
          : <button type="button" className="grey-button btn-compact door-go" title={t("mapDoor.lookAt")} onClick={() => lookAt(doorMiddle(w))}>{d.name || t("mapDoor.numbered", { n })}</button>}
        {!naming && <IconButton className="icon-button door-rename" icon={editIcon} title={t("mapDoor.rename")} onClick={() => setNaming(true)} />}
        <button type="button" className={d.open ? "note-eye on" : "note-eye"} aria-pressed={!!d.open} disabled={d.broken}
                onClick={() => void run(() => doorAction(w.id, { open: !d.open }))}>{t(d.open ? "mapDoor.close" : "mapDoor.open")}</button>
        <IconButton className="icon-button door-lock" icon={d.locked ? lockedIcon : unlockedIcon} title={t(d.locked ? "mapDoor.unlock" : "mapDoor.lock")}
                    aria-pressed={!!d.locked} onClick={() => void run(() => doorAction(w.id, { locked: !d.locked }))} />
      </div>
      <div className="door-looks">
        {DOOR_LOOKS.map(k => <LookSlot key={k} which={k} look={d[k]} run={run} id={w.id} />)}
      </div>
      <InlineNotice notice={notice} />
    </li>
  );
}

function LookSlot({ which, look, id, run }: { which: Which; look?: DoorLook; id: string; run: (work: () => Promise<void>) => Promise<unknown> }) {
  const put = (file: File) => void run(async () => {
    if (!isPicture(file)) throw new Error(t("table.pickMapFile"));
    const asset = await registerLocalAsset(file);
    await doorAction(id, { [which]: { type: file.type.startsWith("video/") ? "video" : "image", asset } });
    void keepAvailable(file, asset);
  });
  return (
    <div className="door-look">
      <span className="door-look-label">{t(which === "closedLook" ? "mapDoor.closedLook" : "mapDoor.openLook")}</span>
      <DropZone className="map-drop door-look-drop" aria-label={t("mapDoor.pickPicture")} title={t("mapDoor.pickPicture")} accept="image/*,video/*" onFile={put}>
        {look ? <Thumb background={look} /> : <span>+</span>}
      </DropZone>
      {look && <button type="button" className="drawer-close door-look-clear" title={t("mapDoor.dropPicture")} aria-label={t("mapDoor.dropPicture")}
                       onClick={() => void run(() => doorAction(id, { [which]: null }))}>×</button>}
    </div>
  );
}
