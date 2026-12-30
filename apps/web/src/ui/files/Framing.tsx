// Framing.tsx — zoom and drag a picture in its circle (shared/tokenEditor.ts does the work).
import { useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_CROP, type Crop } from "@criticaltable/shared";
import removeIcon from "../../../assets/removeIcon.png";
import { droppedFiles } from "../../shared/dropped";
import { mountEditor, type FramingEditor } from "../../shared/tokenEditor";
import { DomPart } from "../DomPart";
import { IconButton } from "../IconButton";
import { t } from "../../i18n/i18n";

type Props = {
  url: string;
  type: string;
  crop?: Crop;
  /** gets the editor, to ask it for the framing */
  editor: { current: FramingEditor | null };
  className?: string;
  /** drop another picture on it */
  onFile?: (f: File) => void;
  /** shows a ✕ on the picture */
  onRemove?: () => void;
};

export function Framing({ url, type, crop = DEFAULT_CROP, editor, className, onFile, onRemove }: Props) {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false);
  return (
    <div className={`${className ?? ""}${over ? " dragover" : ""}`}
         {...(onFile && {
           onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
           onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
           onDrop: (e: DragEvent) => {
             e.preventDefault();
             e.stopPropagation();
             setOver(false);
             void droppedFiles(e.dataTransfer).then(([f]) => { if (f) onFile(f); });
           },
         })}>
      <DomPart deps={[url]} build={box => {
        const ed = mountEditor(box, url, type === "video" ? "video" : "image", crop);
        editor.current = ed;
        const wrap = document.createElement("div");
        wrap.className = "pick-frame-wrap";
        ed.frame.replaceWith(wrap);
        wrap.append(ed.frame);
        if (onFile) ed.frame.classList.add("drop-target");
        setFrame(ed.frame);
      }} />
      {frame && onFile && createPortal(<div className="drop-mask">{t("files.dropPicture")}</div>, frame)}
      {frame && onRemove && createPortal(
        <IconButton className="pick-remove-icon" icon={removeIcon} title={t("files.removePicture")} onClick={onRemove} />, frame.parentElement!)}
    </div>
  );
}
