import { useRef, useState } from "react";
import { isMarkdown, rawLink } from "@criticaltable/shared";
import { getFileExtension } from "../../shared/filetype";
import { kindOfLinkAsked, textOfLink, titleOfLink, youtubeIdOfLink, type Kind, type NewFile } from "../../shared/library";
import { ActionButton } from "../ActionButton";
import { Modal } from "../Modal";
import { t } from "../../i18n/i18n";

/** A file that's somewhere on the web. */
type Props = {
  kinds?: Kind[];
  onClose: () => void;
  onPicked: (f: NewFile) => Promise<void>;
  /** YouTube links are taken too, and go here (they aren't files) */
  onYoutube?: (videoId: string) => Promise<void>;
  /** markdown files are taken too: their words go here */
  onText?: (title: string, text: string) => Promise<void>;
};

export function LinkDialog({ kinds, onClose, onPicked, onYoutube, onText }: Props) {
  const what = (kinds ? kinds.map(k => (k === "pdf" ? "PDF" : k)).join(" or ") : t("files.imageVideo")) + (onYoutube ? t("files.youtube") : "");
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(""), [guess, setGuess] = useState("");
  const named = (link: string) => title.trim().replace(/\s+/g, " ").slice(0, 255) || titleOfLink(link);
  return (
    <Modal id="linkModal" label={t("files.importViaLink")} onClose={onClose}>
      <h3>{t("files.importViaLink")}</h3>
      <input ref={input} id="linkInput" type="text" className="modal-input" placeholder={kinds ? t("files.pasteLink", { what }) : t("files.pasteImageVideoLink")} autoFocus
             onChange={e => { const l = rawLink(e.target.value); setGuess(l ? titleOfLink(l) : ""); }}
             onKeyDown={e => { if (e.key === "Enter") box.current!.querySelector<HTMLButtonElement>("#importLinkBtn")?.click(); }} />
      <input id="linkTitleInput" type="text" className="modal-input" maxLength={255} value={title} onChange={e => setTitle(e.target.value)}
             placeholder={guess ? t("files.linkTitleGuess", { name: guess }) : t("files.linkTitle")} aria-label={t("files.linkTitle")}
             onKeyDown={e => { if (e.key === "Enter") box.current!.querySelector<HTMLButtonElement>("#importLinkBtn")?.click(); }} />
      <div ref={box} className="modal-actions">
        <button type="button" className="grey-button" onClick={onClose}>{t("common.cancel")}</button>
        <ActionButton id="importLinkBtn" className="gold-button" act={async () => {
          const link = rawLink(input.current!.value);
          if (!link) return { kind: "info", text: t("files.pasteLinkFirst") };
          const video = youtubeIdOfLink(link);
          if (video && onYoutube) return void await onYoutube(video);
          if (video && (!kinds || kinds.includes("video"))) return { kind: "err", text: t("files.youtubeIsNoFile") };
          if (onText && isMarkdown(link)) {
            const text = await textOfLink(link);
            if (text === null) return { kind: "err", text: t("files.couldNotReadText") };
            return void await onText(named(link).replace(/\.(md|markdown)$/i, ""), text);
          }
          if (isMarkdown(link)) return { kind: "err", text: t("files.markdownIsHandout") };
          const kind = await kindOfLinkAsked(link);
          if (kind === "unreached") return { kind: "err", text: t("files.linkNotReached") };
          if (!kind || (kinds && !kinds.includes(kind))) return { kind: "err", text: kinds ? t("files.linkDoesnTEnd", { what }) : t("files.linkDoesnTLook") };
          await onPicked({ provider: "link", link, file_type: kind, title: named(link), file_extension: getFileExtension(link) });
        }}>{t("files.import")}</ActionButton>
      </div>
    </Modal>
  );
}
