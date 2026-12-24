// SessionNotes.tsx — a session's notes and handouts, without entering the table. A handout's file comes from its saved copy.
import { useState } from "react";
import { isShown, youtubeOf, type Handout } from "@criticaltable/shared";
import { api } from "../../shared/api";
import { FilePage, useZoom } from "../../ui/files/FilePage";
import { NotesOf } from "../../ui/notes/Notes";
import { useT } from "../../i18n/i18n";
import { useLoad } from "../../ui/useLoad";

export function SessionNotes({ sessionId }: { sessionId: string }) {
  const { data } = useLoad(async () => (await api.get<{ handouts: Handout[] }>(`/api/session-handouts/${sessionId}`)).handouts.filter(h => !h.to || isShown(h.to)), [sessionId]);
  const t = useT();
  const [open, setOpen] = useState<Handout | null>(null);
  const { zoom, setZoom, tools } = useZoom();
  if (!open) return <NotesOf sessionId={sessionId} handouts={data ?? []} onHandout={setOpen} />;
  const { asset } = open, video = youtubeOf(asset), kind = !asset ? null : asset.mime === "application/pdf" ? "pdf" : asset.mime.startsWith("video/") ? "video" : "image";
  return (
    <article className="note">
      <div className="notes-bar">
        <button type="button" className="drawer-back" aria-label={t("notes.back")} onClick={() => setOpen(null)}>‹</button>
        <h4 className="note-title">{open.title || t("notes.handout")}</h4>
        {kind === "image" && <span className="fw-tools">{tools}</span>}
      </div>
      {video && <iframe className="note-tube" src={`https://www.youtube.com/embed/${video}?rel=0`} title={open.title || t("notes.handout")} allow="encrypted-media; fullscreen; picture-in-picture" />}
      {asset && !video && (asset.lib ? <FilePage url={`/api/session-asset/${sessionId}/${asset.assetId}`} type={kind!} title={open.title || t("notes.handout")} zoom={zoom} setZoom={setZoom} />
        : <p className="notes-empty">{t("notes.onlyAtTable")}</p>)}
      {open.text && <p className="note-read">{open.text}</p>}
    </article>
  );
}
