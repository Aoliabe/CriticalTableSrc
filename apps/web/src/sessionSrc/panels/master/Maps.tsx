// Maps.tsx — the scenes of the session and the maps in each: look at one alone, show one to the players, order them, show or hide
// their maps, and drag tokens from one to another.
import openedEyeIcon from "../../../../assets/openedEyeIcon.png";
import closedEyeIcon from "../../../../assets/closedEyeIcon.png";
import { useState, type ReactNode, type DragEvent, type HTMLAttributes } from "react";
import { LIMITS, type Background, type MapSummary, type MapToken } from "@criticaltable/shared";
import { libFile } from "../../../shared/libCache";
import { ActionButton } from "../../../ui/ActionButton";
import { DropZone } from "../../../ui/files/DropZone";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { useReorder } from "../../../ui/useReorder";
import { addMap, middleOf } from "../../engine/map";
import { mediaUrl } from "../../files/mediaUrls";
import { changePicture, copyMap, createMap, lookAtMap, moveMap, removeMap, renameMap, sendToken } from "../../store/actions";
import { askToShow } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { isSceneJson, loadScene, saveScene } from "./sceneFile";
import { t as tr } from "../../../i18n/i18n";

const TOKEN = "application/x-ct-token", MAP = "application/x-ct-map";
const isToken = (e: DragEvent) => e.dataTransfer.types.includes(TOKEN);

export function Maps() {
  const maps = useTable(s => s.maps);
  const [over, setOver] = useState<string | null>(null);      // a token would go there
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message);
  const reorder = useReorder(MAP, maps.map(m => m.id), (id, before) => void run(() => moveMap(id, before)));

  return (
    <div className="maps">
      <AddMap />
      <InlineNotice notice={notice} />
      <ul className={reorder.last ? "map-list reorder drop-last" : "map-list reorder"} {...reorder.list}>
        {maps.map((m, i) => {
          const order = reorder.row(m.id, i);
          return (
            <MapRow key={m.id} map={m} grip={reorder.grip(m.id, i, m.name)} look={[over === m.id && "over", reorder.isHere(m.id) && "drop-here"].filter(Boolean).join(" ")}
                    {...order}
                    onDragOver={e => { if (isToken(e)) { e.preventDefault(); setOver(m.id); } else order.onDragOver(e); }}
                    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
                    onDrop={e => {
                      if (!isToken(e)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setOver(null);
                      const token = e.dataTransfer.getData(TOKEN);
                      void run(async () => sendToken(token, m.id, await middleOf(m)));
                    }} />
          );
        })}
      </ul>
    </div>
  );
}

function AddMap() {
  const { run, notice } = useAction((file: File, lib?: number) => (isSceneJson(file) ? loadScene(file) : addMap(file, lib)), err => err.message || tr("common.couldNotAddMap"));
  return (
    <>
      <ActionButton className="grey-button btn-compact scene-empty" act={() => createMap({ name: tr("scene.newScene") })}>{tr("scene.newEmpty")}</ActionButton>
      <DropZone className="map-drop map-add" aria-label={tr("gm.addMap")} accept="image/*,video/*,.uvtt,.dd2vtt,.df2vtt,.json" onFile={f => void run(f)}>
        <strong>{tr("common.newMap")}</strong><span>{tr("gm.imageVideoUvttDd2vtt")}</span>
      </DropZone>
      <LibraryRow kinds={["image", "video", "json"]} onPick={async (id, title) => {
        const file = await libFile(id, title.replace(/\.[^.]+$/, ""));
        await (/\.json$/i.test(title) ? loadScene(new File([file], title, { type: "application/json" })) : addMap(file, id));
      }} />
      <InlineNotice notice={notice} />
    </>
  );
}

type RowProps = HTMLAttributes<HTMLLIElement> & { map: MapSummary; grip: ReactNode; /** what dragging makes of it */ look: string };

function MapRow({ map: m, grip, look, ...drag }: RowProps) {
  const here = useTable(s => s.mapId === m.id), active = useTable(s => s.activeMap === m.id);
  const { run, notice } = useAction((name: string) => renameMap(m.id, name), err => err.message);
  const { run: run2 } = useAction((work: () => Promise<void>) => work(), err => err.message);
  return (
    <li className={["map-row", "grabs", here && "here", look].filter(Boolean).join(" ")} {...drag}>
      {grip}
      <div className="map-body">
        <div className="map-top">
          <ActionButton className="map-thumb" title={tr("gm.goLookAt")} aria-label={tr("gm.lookAt", { name: m.name })}
                        act={() => lookAtMap(m.id)}>{m.background ? <Thumb background={m.background} /> : null}</ActionButton>
          <div className="map-what">
            <SavedInput className="session-input-text" maxLength={LIMITS.mapName} aria-label={tr("gm.mapName")} value={m.name} onSave={name => void run(name)} />
            <div className="map-actions">
              {!active && <ActionButton className="red-button btn-compact" aria-label={tr("gm.delete", { name: m.name })}
                                        confirm={{ question: m.tokens.length ? tr("gm.deleteWithTokens") : tr("gm.delete2"), yes: tr("common.delete") }} act={() => removeMap(m.id)}>{tr("common.delete")}</ActionButton>}
              <ActionButton className="grey-button btn-compact" aria-label={tr("gm.copy2", { name: m.name })} act={() => copyMap(m.id)}>{tr("gm.copy")}</ActionButton>
              <ActionButton className="grey-button btn-compact" title={tr("scene.saveHint")} aria-label={tr("scene.save2", { name: m.name })} act={() => saveScene(m.id, m.name)}>{tr("scene.save")}</ActionButton>
              {active ? <span className="map-live"><i className="eye" />{tr("gm.playersAreHere")}</span>
                : <button type="button" className="gold-button btn-compact" aria-label={tr("gm.showPlayers", { name: m.name })} onClick={() => askToShow(m.id)}>{tr("gm.show2")}</button>}
            </div>
          </div>
        </div>
        <InlineNotice notice={notice} />
        {m.pictures.length > 0 && (
          <ul className="scene-pictures">
            {[...m.pictures].reverse().map(p => (
              <li key={p.id} className={p.hidden ? "off" : undefined}>
                <IconButton className="icon-button picture-eye" icon={p.hidden ? closedEyeIcon : openedEyeIcon} title={p.hidden ? tr("scene.hidden") : tr("scene.shown")}
                            aria-pressed={!p.hidden} onClick={() => void run2(() => changePicture(p.id, { hidden: !p.hidden }, m.id))} />
                <span>{p.name}</span>
              </li>
            ))}
          </ul>
        )}
        {m.tokens.length > 0 && <div className="map-tokens">{m.tokens.map(t => <Chip key={t.id} token={t} />)}</div>}
      </div>
    </li>
  );
}

/** Drag it to another map. */
function Chip({ token: t }: { token: MapToken }) {
  return (
    <span className={t.hidden ? "turn-face unseen" : "turn-face"} title={t.name || tr("common.token")} draggable
          onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData(TOKEN, t.id); e.dataTransfer.effectAllowed = "move"; }}><TokenPortrait token={t} /></span>
  );
}

export function Thumb({ background: { type, asset } }: { background: Background }) {
  const { data: url } = useLoad(() => mediaUrl(asset), [asset.assetId]);
  if (!url) return null;
  return type === "video" ? <video src={url} muted draggable={false} /> : <img src={url} alt="" draggable={false} />;
}
