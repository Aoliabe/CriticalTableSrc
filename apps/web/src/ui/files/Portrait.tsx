// Portrait.tsx — a character's picture in its circle, framed like in its dialog; its initial if there's none.
import { useState } from "react";
import { DEFAULT_CROP, type Crop } from "@criticaltable/shared";
import { libBlob, libUrl } from "../../shared/libCache";
import { applyCrop, createMedia } from "../../shared/tokenEditor";
import { DomPart } from "../DomPart";
import { useLoad } from "../useLoad";
import { PickModal, type Choice, type PickModalProps } from "./PickModal";
import { t } from "../../i18n/i18n";

export type Pictured = { name: string; portrait: number | null; portraitCrop?: Crop };

/** What to send to PATCH /api/characters/:id for a picture choice. */
export const portraitPatch = (ch: Choice) =>
  ch.assetId === null ? { portrait: null }
  : { ...(ch.assetId !== undefined ? { portrait: ch.assetId } : {}), ...(ch.crop ? { portraitCrop: ch.crop } : {}) };

function Picture({ character: c }: { character: Pictured }) {
  const { data, error } = useLoad(async () => {
    if (!c.portrait) return null;
    const [blob, url] = await Promise.all([libBlob(c.portrait), libUrl(c.portrait)]);
    return { url, type: blob.type.startsWith("video/") ? "video" : "image" };
  }, [c.portrait]);
  const { scale, x, y } = c.portraitCrop ?? DEFAULT_CROP;
  if (!c.portrait || error) return c.name.slice(0, 1).toUpperCase();
  return <DomPart className="token-frame portrait-frame" deps={[data, scale, x, y]} build={box => {
    if (!data) return;
    const m = createMedia(data.url, data.type);
    applyCrop(m, { scale, x, y });
    box.append(m);
  }} />;
}

export function Portrait({ character, className }: { character: Pictured; className: string }) {
  return <div className={className}><Picture character={character} /></div>;
}

type ChangeableProps = { character: Pictured; className: string } & Pick<PickModalProps, "option" | "onSave">;

/** Clicking it opens the picture dialog, with "Change" on hover: the same look as the profile picture. */
export function ChangeablePortrait({ character: c, className, ...dialog }: ChangeableProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`${className} portrait-change`} title={t("files.changePicture")} aria-label={t("files.changePicture")} onClick={() => setOpen(true)}>
        <Picture character={c} />
        <span className="token-edit-overlay">{t("picture.changeShort")}</span>
      </button>
      {open && <PickModal title={t("files.sPicture", { name: c.name })} kinds={["image", "video"]} framing canRemove
                          current={c.portrait ? { lib: c.portrait, type: "image", crop: c.portraitCrop } : null}
                          {...dialog} onClose={() => setOpen(false)} />}
    </>
  );
}
