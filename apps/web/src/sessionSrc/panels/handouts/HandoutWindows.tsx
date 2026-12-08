// HandoutWindows.tsx — the handouts that are open, each in its window over the table.
import type { Handout } from "@criticaltable/shared";
import { FilePage, useZoom } from "../../../ui/files/FilePage";
import { Markdown } from "../../../ui/Markdown";
import { useLoad } from "../../../ui/useLoad";
import { handoutFile, kindOfHandout } from "../../files/handoutFile";
import { closeHandout, raiseHandout, type OpenHandout } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { FloatWindow } from "../sheets/FloatWindow";
import { t } from "../../../i18n/i18n";

const BASE_Z = 175;                  // above the sheets

export function HandoutWindows() {
  const open = useTable(s => s.openHandouts), handouts = useTable(s => s.handouts);
  return open.map(o => {
    const h = handouts.find(x => x.id === o.id);
    return h && <HandoutWindow key={o.id} handout={h} open={o} zIndex={BASE_Z + open.filter(x => x.front < o.front).length} />;
  });
}

function HandoutWindow({ handout: h, open, zIndex }: { handout: Handout; open: OpenHandout; zIndex: number }) {
  const { zoom, setZoom, tools } = useZoom();
  const kind = h.asset && kindOfHandout(h.asset);
  const { data: url, error } = useLoad(async () => (h.asset ? handoutFile(h.asset) : ""), [h.asset?.assetId]);
  return (
    <FloatWindow storageKey="handout" title={h.title || t("notes.handout")} tools={kind === "image" ? tools : undefined} zIndex={zIndex} opened={open.opened}
                 onFront={() => raiseHandout(h.id)} onClose={() => closeHandout(h.id)}>
      {h.asset && (error ? <p className="sw-empty">{t("handouts.fileHasnTArrived")}</p> : url ? <FilePage url={url} type={kind!} title={h.title || t("notes.handout")} zoom={zoom} setZoom={setZoom} /> : <p className="sw-empty">…</p>)}
      {h.text && <Markdown className={h.asset ? "handout-text under" : "handout-text"} text={h.text} />}
    </FloatWindow>
  );
}
