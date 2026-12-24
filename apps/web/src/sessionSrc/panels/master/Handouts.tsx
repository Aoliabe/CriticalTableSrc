// Handouts.tsx — the handouts of the session: make them, show them to everyone or to some, and take them back.
import { useState } from "react";
import { LIMITS, isMarkdown, isShown, runsTable, type Handout, type HandoutChanges } from "@criticaltable/shared";
import { libFile } from "../../../shared/libCache";
import { ActionButton } from "../../../ui/ActionButton";
import { DropZone } from "../../../ui/files/DropZone";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { InlineNotice } from "../../../ui/InlineNotice";
import { Modal } from "../../../ui/Modal";
import { useAction } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { useSaving } from "../../../ui/useSaving";
import { handoutFile, kindOfHandout } from "../../files/handoutFile";
import { newHandout, newYoutubeHandout, titleOf, withFile } from "../../files/newHandout";
import { addHandout, changeHandout, removeHandout, showHandout } from "../../store/actions";
import { openHandout } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const ACCEPT = "image/*,video/*,application/pdf,.md,.markdown,text/markdown";
/** A markdown file's words, as many as a handout keeps. */
const wordsOf = async (file: File) => (await file.text()).slice(0, LIMITS.handoutText);

export function Handouts() {
  const handouts = useTable(s => s.handouts);
  const [editing, setEditing] = useState<number | null>(null);
  const [showing, setShowing] = useState<Handout | null>(null);
  const { run, notice } = useAction(
    async (file: File) => { await (isMarkdown(file.name) ? addHandout({ title: titleOf(file.name), text: await wordsOf(file) }) : newHandout(file)); }, err => err.message || t("common.couldNotAddHandout"));

  const edited = handouts.find(h => h.id === editing);
  if (edited) return <Editor key={edited.id} handout={edited} onBack={() => setEditing(null)} />;
  return (
    <div className="maps">
      <DropZone className="map-drop map-add" aria-label={t("gm.addHandout")} accept={ACCEPT} onFile={f => void run(f)}>
        <strong>{t("gm.newHandout")}</strong><span>{t("gm.handoutOrYoutube")}</span>
      </DropZone>
      <LibraryRow kinds={["image", "video", "pdf"]} onYoutube={newYoutubeHandout} onPick={async (id, name) => {
        const title = titleOf(name);
        await withFile(await libFile(id, title), id, asset => addHandout({ title, asset }));
      }} onText={async (title, text) => { await addHandout({ title: title.slice(0, LIMITS.handoutTitle), text: text.slice(0, LIMITS.handoutText) }); }} />
      <InlineNotice notice={notice} />
      <ul className="map-list">
        {handouts.map(h => <Row key={h.id} handout={h} onEdit={() => setEditing(h.id)} onShow={() => setShowing(h)} />)}
      </ul>
      {showing && <ShowTo handout={showing} onClose={() => setShowing(null)} />}
    </div>
  );
}

function Row({ handout: h, onEdit, onShow }: { handout: Handout; onEdit: () => void; onShow: () => void }) {
  const members = useTable(s => s.members);
  const shown = isShown(h.to), name = h.title || t("common.untitled");
  const who = h.to === "all" ? t("gm.everyone") : (h.to ?? []).map(k => members.find(m => m.k === k)?.name ?? t("common.someoneWhoLeft")).join(", ");
  const eye = shown ? t("gm.takeBack", { name }) : t("gm.letEveryoneSee", { name });
  return (
    <li className="map-row">
      <div className="map-body">
        <div className="map-top">
          <button type="button" className="map-thumb" title={t("gm.open")} aria-label={t("gm.open2", { name })} onClick={() => openHandout(h.id)}><Thumb handout={h} /></button>
          <div className="map-what">
            <button type="button" className="handout-title" title={t("characters.editShort")} onClick={onEdit}>{name}</button>
            {shown && <span className="handout-who" title={who}>{who}</span>}
            <div className="map-actions">
              <ActionButton className="red-button btn-compact" aria-label={t("gm.delete", { name })} confirm={{ question: t("gm.delete2"), yes: t("common.delete") }} act={() => removeHandout(h.id)}>{t("common.delete")}</ActionButton>
              <ActionButton className="note-eye" title={eye} aria-label={eye} aria-pressed={shown} act={async () => { await changeHandout(h.id, { to: shown ? [] : "all" }); }}><i className={shown ? "eye" : "eye shut"} /></ActionButton>
              <button type="button" className="gold-button btn-compact" aria-label={t("gm.show", { name })} onClick={onShow}>{t("gm.show2")}</button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function Thumb({ handout: h }: { handout: Handout }) {
  const { data: url } = useLoad(async () => (h.asset && !["pdf", "youtube"].includes(kindOfHandout(h.asset)) ? handoutFile(h.asset) : ""), [h.asset?.assetId]);
  if (!h.asset || !url) return <span className="asset-type">{h.asset ? kindOfHandout(h.asset).toUpperCase() : "TEXT"}</span>;
  return kindOfHandout(h.asset) === "video" ? <video src={url} muted /> : <img src={url} alt="" />;
}

/** Who sees it: everyone is ticked. */
function ShowTo({ handout: h, onClose }: { handout: Handout; onClose: () => void }) {
  const players = useTable(s => s.members).filter(m => !runsTable(m.role));
  const [without, setWithout] = useState<string[]>([]);
  const to = players.filter(m => !without.includes(m.k)).map(m => m.k);
  return (
    <Modal label={t("gm.showHandout", { title: h.title || t("gm.theHandout") })} className="modal-content show-map" onClose={onClose}>
      <h3 className="modal-title">{h.title || t("notes.handout")}</h3>
      <ul className="show-list">
        {players.map(m => (
          <li key={m.k}><label>
            <input type="checkbox" checked={!without.includes(m.k)} onChange={e => setWithout(e.target.checked ? without.filter(k => k !== m.k) : [...without, m.k])} />{m.name}
          </label></li>
        ))}
      </ul>
      <div className="modal-actions">
        <button type="button" className="grey-button" onClick={onClose}>{t("common.cancel")}</button>
        <ActionButton className="gold-button" disabled={players.length > 0 && !to.length} act={async () => { await showHandout(h.id, without.length ? to : "all"); onClose(); }}>{t("gm.show2")}</ActionButton>
      </div>
    </Modal>
  );
}

function Editor({ handout: h, onBack }: { handout: Handout; onBack: () => void }) {
  const [title, setTitle] = useState(h.title), [text, setText] = useState(h.text);
  const saving = useSaving<HandoutChanges>(async (c, leaving) => { await changeHandout(h.id, c, leaving); });
  const { run, notice } = useAction(async (file: File) => {
    if (!isMarkdown(file.name)) return void await withFile(file, undefined, async asset => { await changeHandout(h.id, { asset }); });
    const words = await wordsOf(file);                       // its words become the text
    setText(words);
    saving.later({ text: words });
    void saving.now();
  }, err => err.message);
  const back = () => {
    if (title.trim() || text.trim() || h.asset) void saving.now();
    else { saving.forget(); void removeHandout(h.id).catch(() => { /* it stays, empty */ }); }
    onBack();
  };
  return (
    <article className="note">
      <div className="notes-bar">
        <button type="button" className="drawer-back" aria-label={t("gm.backHandouts")} onClick={back}>‹</button>
        <span className="note-said" role="status">{saving.said}</span>
      </div>
      <input className="session-input-text note-title" maxLength={LIMITS.handoutTitle} placeholder={t("common.title")} aria-label={t("common.title")} autoFocus={!h.title} value={title}
             onChange={e => { setTitle(e.target.value); saving.later({ title: e.target.value }); }} onBlur={() => void saving.now()} />
      <DropZone className="map-drop map-add handout-file" aria-label={t("gm.handoutSFile")} accept={ACCEPT} onFile={f => void run(f)}>
        {h.asset ? <Thumb handout={h} /> : <><strong>{t("common.file")}</strong><span>{t("gm.imageVideoPdfMd")}</span></>}
      </DropZone>
      {h.asset && <ActionButton className="link-button" act={async () => { await changeHandout(h.id, { asset: null }); }}>{t("gm.removeFile")}</ActionButton>}
      <InlineNotice notice={notice} />
      <textarea className="session-input-text note-text" maxLength={LIMITS.handoutText} aria-label={t("gm.text")} value={text}
                onChange={e => { setText(e.target.value); saving.later({ text: e.target.value }); }} onBlur={() => void saving.now()} />
    </article>
  );
}
