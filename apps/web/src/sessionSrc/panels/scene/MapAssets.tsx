// MapAssets.tsx — a light table's master changes its one map from the map row (session.html's #mapAssetsBtn): a file
// from the library, Google Drive, OneDrive or a link takes the old map's place.
import { useEffect, useState } from "react";
import { canChangeMap } from "@criticaltable/shared";
import { replaceMap } from "../../engine/map";
import { useTable } from "../../store/useTable";
import { libFile } from "../../../shared/libCache";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { t } from "../../../i18n/i18n";

export function MapAssets() {
  const shows = useTable(s => s.mode === "light" && canChangeMap(s.role));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const b = document.getElementById("mapAssetsBtn");
    if (!b) return;
    b.hidden = !shows;
    const click = () => setOpen(o => !o);
    b.addEventListener("click", click);
    return () => b.removeEventListener("click", click);
  }, [shows]);
  useEffect(() => {
    document.getElementById("mapAssetsBtn")?.setAttribute("aria-expanded", String(open && shows));
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, shows]);
  if (!open || !shows) return null;
  return (
    <div className="map-assets" role="dialog" aria-label={t("gm.changeMap")}>
      <LibraryRow kinds={["image", "video"]} onPick={async (id, title) => {
        await replaceMap(await libFile(id, title.replace(/\.[^.]+$/, "")), id);
        setOpen(false);
      }} />
    </div>
  );
}
