// SceneMaps.tsx — the maps of the scene one looks at, the topmost first: drag them into another order, show or hide them, and
// move, turn, mirror and resize the one picked (its corners, on the table). With `objects`, the Objects tab: the same for
// objects (roofs, treetops), each under or over the tokens, and see-through around them or not.
import openedEyeIcon from "../../../../assets/openedEyeIcon.png";
import closedEyeIcon from "../../../../assets/closedEyeIcon.png";
import moveIcon from "../../../../assets/moveIcon.png";
import rotateLeftIcon from "../../../../assets/rotateLeftIcon.png";
import rotateRightIcon from "../../../../assets/rotateRightIcon.png";
import verticalMirrorIcon from "../../../../assets/verticalMirrorIcon.png";
import horizontalMirrorIcon from "../../../../assets/horizontalMirrorIcon.png";
import { useEffect } from "react";
import { LIMITS, isBackdrop, isObject, type ObjectLayer, type Picture } from "@criticaltable/shared";
import { libFile } from "../../../shared/libCache";
import { isPicture } from "../../../shared/filetype";
import { ActionButton } from "../../../ui/ActionButton";
import { DropZone } from "../../../ui/files/DropZone";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { useReorder } from "../../../ui/useReorder";
import { lookAt } from "../../engine/camera";
import { boxOf, importUvtt, replaceMap, shareMap, shareMaps } from "../../engine/map";
import { duplicate, listenPictureClipboard } from "../../engine/pictureClipboard";
import { isUvtt } from "../../engine/uvtt";
import { changePicture, movePicture, removePicture, turnPicture } from "../../store/actions";
import { pickPicture, table } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { Thumb } from "../master/Maps";
import { t } from "../../../i18n/i18n";

const PICTURE = "application/x-ct-picture";

export function SceneMaps({ objects = false }: { objects?: boolean }) {
  const all = useTable(s => s.pictures), picked = useTable(s => s.picked);
  const pictures = all.filter(p => isObject(p) === objects);
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message || t("scene.couldNotSave"));
  const shown = [...pictures].reverse();                       // the topmost first
  const ids = shown.map(p => p.id);
  // the list goes top to bottom, the scene bottom to top: right before X in the list is right after it in the scene
  const reorder = useReorder(PICTURE, ids, (id, before) => {
    const rest = ids.filter(x => x !== id), at = before === null ? rest.length : rest.indexOf(before);
    void run(() => movePicture(id, at > 0 ? rest[at - 1]! : null));
  });
  const p = pictures.find(x => x.id === picked) ?? null;
  useEffect(listenPictureClipboard, []);           // Ctrl+C / Ctrl+V on the picked one

  return (
    <div className="scene-maps">
      <AddPicture layer={objects ? "above" : undefined} />
      <InlineNotice notice={notice} />
      {pictures.length === 0 ? <p className="scene-hint">{t(objects ? "scene.noObjects" : "scene.noMaps")}</p> : (
        <ul className={reorder.last ? "map-list picture-list reorder drop-last" : "map-list picture-list reorder"} {...reorder.list}>
          {shown.map((q, i) => (
            <PictureRow key={q.id} picture={q} picked={q.id === picked} grip={reorder.grip(q.id, i, q.name)} here={reorder.isHere(q.id)} drag={reorder.row(q.id, i)} />
          ))}
        </ul>
      )}
      {p ? <Toolbar picture={p} /> : pictures.length > 0 && <p className="scene-hint">{t(objects ? "scene.pickObjectHint" : "scene.pickHint")}</p>}
    </div>
  );
}

function AddPicture({ layer }: { layer?: ObjectLayer }) {
  const light = useLight();                                  // one map: a new one takes its place
  const { run, notice } = useAction(async (file: File, lib?: number) => {
    if (isUvtt(file) && light) throw new Error(t("table.lightNoUvtt"));
    if (isUvtt(file) && !layer) return importUvtt(file);
    if (!isPicture(file)) throw new Error(t("table.pickMapFile"));
    await (light ? replaceMap(file, lib) : shareMap(file, lib, layer));
  }, err => err.message || t("common.couldNotShareMap"));
  const many = useAction(async (files: File[]) => {
    if (files.length === 1 || light) return run(files[0]!);
    const uvtt = layer ? [] : files.filter(isUvtt);
    for (const f of uvtt) await importUvtt(f);
    const left = await shareMaps(files.filter(f => !uvtt.includes(f)), layer);
    if (left) return { kind: "info", text: t("scene.tooMany", { n: left }) };
  }, err => err.message || t("common.couldNotShareMap"));
  return (
    <>
      <DropZone className="map-drop map-add" aria-label={t(layer ? "scene.addObject" : light ? "gm.changeMap" : "scene.addMap")} accept={layer || light ? "image/*,video/*" : "image/*,video/*,.uvtt,.dd2vtt,.df2vtt"} onFiles={f => void many.run(f)}>
        <strong>{t(layer ? "scene.addObject" : light ? "gm.changeMap" : "scene.addMap")}</strong><span>{t(layer || light ? "scene.objectFiles" : "gm.imageVideoUvttDd2vtt")}</span>
      </DropZone>
      <LibraryRow kinds={["image", "video"]} onPick={async (id, title) => { await run(await libFile(id, title.replace(/\.[^.]+$/, "")), id); }} />
      <InlineNotice notice={notice} />
      <InlineNotice notice={many.notice} />
    </>
  );
}

type RowProps = { picture: Picture; picked: boolean; grip: React.ReactNode; here: boolean; drag: React.HTMLAttributes<HTMLLIElement> };

function PictureRow({ picture: p, picked, grip, here, drag }: RowProps) {
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message || t("scene.couldNotSave"));
  const light = useLight();                                  // no objects on a light table
  return (
    <li className={["map-row", "picture-row", "grabs", picked && "here", here && "drop-here"].filter(Boolean).join(" ")} {...drag}
        onClick={e => { if (!(e.target as Element).closest("input, button")) pickPicture(picked ? null : p.id); }}>
      {grip}
      <div className="map-body">
        <div className="map-top">
          <button type="button" className="map-thumb" title={t("scene.pick")} aria-label={t("scene.pickName", { name: p.name })} aria-pressed={picked}
                  onClick={() => { pickPicture(p.id); const b = boxOf(p); if (b) lookAt({ x: p.x + b.w / 2, y: p.y + b.h / 2 }); }}>
            <Thumb background={p} />
          </button>
          <div className="map-what">
            <SavedInput className="session-input-text" maxLength={LIMITS.mapName} aria-label={t("gm.mapName")} value={p.name}
                        onSave={name => void run(() => changePicture(p.id, { name }))} />
            <div className="map-actions">
              <IconButton className={p.hidden ? "icon-button picture-eye off" : "icon-button picture-eye"} icon={p.hidden ? closedEyeIcon : openedEyeIcon}
                          title={p.hidden ? t("scene.hidden") : t("scene.shown")} aria-pressed={!p.hidden}
                          onClick={() => void run(() => changePicture(p.id, { hidden: !p.hidden }))} />
              {!light && !isObject(p) && <button type="button" className={isBackdrop(p) ? "note-eye on" : "note-eye"}
                      onClick={() => void run(() => changePicture(p.id, { backdrop: !isBackdrop(p) }))}>{t("scene.backdrop")}</button>}
              {!light && !isBackdrop(p) && <button type="button" className="grey-button btn-compact" title={t(isObject(p) ? "scene.toMapHint" : "scene.toObjectHint")}
                      onClick={() => void run(() => changePicture(p.id, { layer: isObject(p) ? null : "above" }))}>{t(isObject(p) ? "scene.toMap" : "scene.toObject")}</button>}
              <ActionButton className="red-button btn-compact" aria-label={t("gm.delete", { name: p.name })}
                            confirm={{ question: t("scene.deleteMap"), yes: t("common.delete") }} act={() => removePicture(p.id)}>{t("common.delete")}</ActionButton>
            </div>
          </div>
        </div>
        {isObject(p) && (
          <div className="object-options">
            <span className="fog-mode" role="group" aria-label={t("scene.objectLayer")}>
              {(["below", "above"] as const).map(l => (
                <button key={l} type="button" className={p.layer === l ? "note-eye on" : "note-eye"} aria-pressed={p.layer === l} title={t(`scene.layer.${l}Hint`)}
                        onClick={() => void run(() => changePicture(p.id, { layer: l }))}>{t(`scene.layer.${l}`)}</button>
              ))}
            </span>
            {p.layer === "above" && (
              <label className="gp-check" title={t("scene.seeThroughHint")}>
                <input type="checkbox" checked={p.seeThrough !== false} onChange={e => void run(() => changePicture(p.id, { seeThrough: e.target.checked }))} /> {t("scene.seeThrough")}
              </label>
            )}
          </div>
        )}
        <InlineNotice notice={notice} />
      </div>
    </li>
  );
}

function Toolbar({ picture: p }: { picture: Picture }) {
  const moving = useTable(s => s.moving);
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message || t("scene.couldNotSave"));
  const size = boxOf(p);
  return (
    <div className="picture-tools">
      <div className="scene-tools" role="toolbar" aria-label={p.name}>
        <IconButton className={moving ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={moveIcon} title={t("scene.move")} aria-pressed={moving}
                    onClick={() => table.setState({ moving: !moving })} />
        <IconButton className="icon-button scene-tool" icon={rotateLeftIcon} title={t("scene.rotateLeft")} disabled={!size}
                    onClick={() => size && void run(() => turnPicture(p, false, size))} />
        <IconButton className="icon-button scene-tool" icon={rotateRightIcon} title={t("scene.rotateRight")} disabled={!size}
                    onClick={() => size && void run(() => turnPicture(p, true, size))} />
        <IconButton className={p.flipX ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={verticalMirrorIcon} title={t("scene.mirrorH")} aria-pressed={p.flipX}
                    onClick={() => void run(() => changePicture(p.id, { flipX: !p.flipX }))} />
        <IconButton className={p.flipY ? "icon-button scene-tool on" : "icon-button scene-tool"} icon={horizontalMirrorIcon} title={t("scene.mirrorV")} aria-pressed={p.flipY}
                    onClick={() => void run(() => changePicture(p.id, { flipY: !p.flipY }))} />
        <button type="button" className="grey-button btn-compact scene-duplicate" title={t("scene.duplicateHint")}
                onClick={() => void run(() => duplicate(p).then(() => undefined))}>{t("scene.duplicate")}</button>
      </div>
      {size && <p className="scene-hint">{t("scene.where", { x: p.x, y: p.y, w: size.w, h: size.h })}</p>}
      <p className="scene-hint">{t("scene.resizeHint")}</p>
      <p className="scene-hint">{t("scene.copyHint")}</p>
      <p className="scene-hint">{t("scene.deleteHint")}</p>
      <InlineNotice notice={notice} />
    </div>
  );
}
