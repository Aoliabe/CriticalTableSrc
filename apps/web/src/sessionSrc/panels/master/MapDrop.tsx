import { isPicture } from "../../../shared/filetype";
import { DropZone } from "../../../ui/files/DropZone";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { useLight, useTable } from "../../store/useTable";
import { importUvtt, replaceMap, shareMap } from "../../engine/map";
import { isUvtt } from "../../engine/uvtt";
import { t } from "../../../i18n/i18n";

/** Drop or pick an image, video or .uvtt / .dd2vtt map to share with the table. */
export function MapDrop() {
  const hasMap = useTable(s => s.map.w > 0), light = useLight();
  const { run, notice } = useAction(async (file: File) => {
    if (isUvtt(file) && light) throw new Error(t("table.lightNoUvtt"));
    if (isUvtt(file)) return importUvtt(file);                      // it says itself how it went
    if (!isPicture(file)) throw new Error(t("table.pickMapFile"));
    await (light ? replaceMap(file) : shareMap(file));             // a light table has one map
    return { kind: "ok", text: t("common.sharedWithTableAs"), ms: 3000 };
  }, err => err.message || t("common.couldNotShareMap"));
  return (
    <>
      <DropZone className="map-drop map-change" aria-label={t("gm.chooseMapFile")} accept={light ? "image/*,video/*" : "image/*,video/*,.uvtt,.dd2vtt,.df2vtt"} onFile={f => void run(f)}>
        <strong>{hasMap ? t(light ? "gm.changeMap" : "gm.anotherPictureMap") : t("gm.dropMapHere")}</strong><span>{t(light ? "gm.clickChooseImageOnly" : "gm.clickChooseImageVideo")}</span>
      </DropZone>
      <InlineNotice notice={notice} />
    </>
  );
}
