// TokenPortrait.tsx — a token's picture, framed as on the table.
import type { MapToken } from "@criticaltable/shared";
import { applyCrop, createMedia } from "../../../shared/tokenEditor";
import { DomPart } from "../../../ui/DomPart";
import { useLoad } from "../../../ui/useLoad";
import { kindOf, mediaUrl } from "../../files/mediaUrls";

export function TokenPortrait({ token: { asset, crop, name } }: { token: MapToken }) {
  const { data: url } = useLoad(() => mediaUrl(asset), [asset.assetId]);
  if (!url) return <span className="token-frame portrait-letter">{name.slice(0, 1).toUpperCase() || "?"}</span>;
  return <DomPart className="token-frame" deps={[url, crop.scale, crop.x, crop.y]} build={box => {
    const m = createMedia(url, kindOf(asset.mime));
    (m as HTMLImageElement).draggable = false;
    applyCrop(m, crop);
    box.append(m);
  }} />;
}
