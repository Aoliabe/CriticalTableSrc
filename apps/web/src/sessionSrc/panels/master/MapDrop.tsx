import { isPicture } from "../../../shared/filetype";
import { DropZone } from "../../../ui/files/DropZone";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { useTable } from "../../store/useTable";
import { importUvtt, shareMap } from "../../engine/map";
import { isUvtt } from "../../engine/uvtt";
import { t } from "../../../i18n/i18n";

/** Drop or pick an image, video or .uvtt / .dd2vtt map to share with the table. */
export function MapDrop() {
  const hasMap = useTable(s => s.map.w > 0);
  const { run, notice } = useAction(async (file: File) => {
    if (isUvtt(file)) return importUvtt(file);                      // it says itself how it went
    if (!isPicture(file)) throw new Error(t("table.pickMapFile"));
    await shareMap(file);
    return { kind: "ok", text: t("common.sharedWithTableAs"), ms: 3000 };
  }, err => err.message || t("common.couldNotShareMap"));
  return (
    <>
      <DropZone className="map-drop map-change" aria-label={t("gm.chooseMapFile")} accept="image/*,video/*,.uvtt,.dd2vtt,.df2vtt" onFile={f => void run(f)}>
        <strong>{hasMap ? t("gm.anotherPictureMap") : t("gm.dropMapHere")}</strong><span>{t("gm.clickChooseImageVideo")}</span>
      </DropZone>
      <InlineNotice notice={notice} />
    </>
  );
}
