// HandoutWindows.tsx — the handouts that are open, each in its window over the table.
import { useState } from "react";
import { youtubeOf, type Handout } from "@criticaltable/shared";
import { FilePage, useZoom } from "../../../ui/files/FilePage";
import { Markdown } from "../../../ui/Markdown";
import { useLoad } from "../../../ui/useLoad";
import { handoutFile, kindOfHandout } from "../../files/handoutFile";
import { closeHandout, raiseHandout, type OpenHandout } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { FloatWindow } from "../sheets/FloatWindow";
import { TubeHandout } from "./TubeHandout";
import { t } from "../../../i18n/i18n";

const BASE_Z = 175;                  // above the sheets

export function HandoutWindows() {
  const open = useTable(s => s.openHandouts), handouts = useTable(s => s.handouts);
  return open.map(o => {
    const h = handouts.find(x => x.id === o.id);
    const props = h && { handout: h, open: o, zIndex: BASE_Z + open.filter(x => x.front < o.front).length }, video = youtubeOf(h?.asset);
    return props && (video ? <TubeWindow key={o.id} {...props} video={video} /> : <HandoutWindow key={o.id} {...props} />);
  });
}

type Props = { handout: Handout; open: OpenHandout; zIndex: number };

/** Large, and it stays in this page: YouTube's player doesn't move to another window. */
function TubeWindow({ handout: h, open, zIndex, video }: Props & { video: string }) {
  const [away, setAway] = useState(false), title = h.title || t("notes.handout");
  return (
    <FloatWindow storageKey="handout-video" title={title} zIndex={zIndex} opened={open.opened} size={{ w: 802, h: h.text ? 620 : 500, min: h.text ? 380 : 260 }}
                 onMinimized={setAway} onFront={() => raiseHandout(h.id)} onClose={() => closeHandout(h.id)}>
      <TubeHandout id={video} title={title} away={away} />
      {h.text && <Markdown className="handout-text under" text={h.text} />}
    </FloatWindow>
  );
}

function HandoutWindow({ handout: h, open, zIndex }: Props) {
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
