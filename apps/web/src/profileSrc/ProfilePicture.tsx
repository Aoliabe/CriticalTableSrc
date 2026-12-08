// ProfilePicture.tsx — your picture; clicking it opens the same dialog as a character's: frame it, drop a new one on it,
// ✕ to remove, icons below.
import { useState } from "react";
import { DEFAULT_CROP, type Crop } from "@criticaltable/shared";
import chicken from "../../assets/chicken_profile.gif";
import { t, useT } from "../i18n/i18n";
import { Refused, api } from "../shared/api";
import { getFileExtension } from "../shared/filetype";
import { myLibrary } from "../shared/library";
import { applyCrop, createMedia } from "../shared/tokenEditor";
import { DomPart } from "../ui/DomPart";
import { PickModal, type Choice } from "../ui/files/PickModal";
import { useLoad } from "../ui/useLoad";

type Picture = { url: string; type: string; crop: Crop };
type Meta = { file_type: string; token_scale: number | null; token_x: number | null; token_y: number | null };

async function load(userId: number): Promise<{ picture: Picture | null }> {
  try {
    const m = await api.get<Meta>(`/api/user/${userId}/token-meta`);
    return { picture: {
      url: `/api/user/${userId}/token-image?ts=${Date.now()}`, type: m.file_type,
      crop: { scale: m.token_scale ?? 1, x: m.token_x ?? 0, y: m.token_y ?? 0 },
    } };
  } catch (err) {
    if (!(err instanceof Refused)) console.warn("profile picture:", err);
    return { picture: null };                               // none yet
  }
}

/** Applies the dialog's choice. */
async function save(choice: Choice) {
  const c = choice.crop ?? DEFAULT_CROP;
  const crop = { token_scale: c.scale, token_x: c.x, token_y: c.y };
  if (choice.assetId === null) return api.post("/api/media/token-clear");
  if (typeof choice.assetId !== "number") return api.post("/api/media/token-crop", crop);
  // the file is already in your library: mark that copy as your profile picture
  const item = (await myLibrary()).find(a => a.asset_id === choice.assetId);
  if (!item?.provider) throw new Error(t("picture.notInLibrary"));
  return api.post("/api/media/add", {
    provider: item.provider, link: item.link, file_type: item.file_type, share_rule: "private", title: item.title ?? "",
    is_user_token: true, file_extension: item.file_extension ?? getFileExtension(item.link), ...crop,
  });
}

export function ProfilePicture({ userId }: { userId: number }) {
  const t = useT();
  const { data, reload } = useLoad(() => load(userId), [userId]);
  const mine = data?.picture ?? null;
  const [open, setOpen] = useState(false);
  const change = () => setOpen(true);

  return (
    <>
    <div id="user-token-container" className="relative-div profile-avatar" title={t("picture.change")} role="button" tabIndex={0}
         aria-label={t("picture.change")} onClick={change}
         onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); change(); } }}>
      <DomPart className="token-frame user-token" deps={[mine]} build={box => {
        const media = createMedia(mine?.url ?? chicken, mine?.type ?? "image");
        applyCrop(media, mine?.crop ?? DEFAULT_CROP);
        if (media instanceof HTMLImageElement)
          media.onerror = () => { media.onerror = null; media.src = chicken; applyCrop(media, DEFAULT_CROP); };
        box.append(media);
      }} />
      <div className="token-edit-overlay"><span>{t("picture.changeShort")}</span></div>
    </div>
    {/* once we know which picture it is */}
    {open && data && <PickModal title={t("picture.yours")} kinds={["image", "video"]} framing canRemove={!!mine} current={mine}
                                onSave={async choice => { await save(choice); await reload(); }} onClose={() => setOpen(false)} />}
    </>
  );
}
