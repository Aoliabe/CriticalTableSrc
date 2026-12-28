// FileSource.tsx — one part of a page that takes files: its title and help, what's there already, a place to drop a file on, and
// under it the ones that are already somewhere (LibraryRow; with `shelf`, its workshop's shelf too). What becomes of a file is
// up to whoever uses it.
import type { ComponentProps, ReactNode } from "react";
import { InlineNotice } from "../InlineNotice";
import { useAction, type Notice } from "../useAction";
import { DropZone } from "./DropZone";
import { LibraryRow } from "./LibraryRow";
import { t } from "../../i18n/i18n";

type Props = {
  title?: string;
  help?: { href: string; text: string };
  hint?: string;
  /** what's there already */
  list?: ReactNode;
  accept: string;
  dropText: string;
  /** Throws what to tell people when it didn't work. */
  onFile: (f: File) => Promise<Notice | void>;
  library: ComponentProps<typeof LibraryRow>;
  /** no file is taken now (it's full, or one is being dealt with) */
  closed?: boolean;
  /** what came of the file */
  children?: ReactNode;
};

export function FileSource({ title, help, hint, list, accept, dropText, onFile, library, closed, children }: Props) {
  const { run, busy, notice } = useAction(onFile, err => err.message || t("files.couldNotUseFile"));
  return (
    <div className="file-source">
      {title && <strong>{title}</strong>}
      {help && <p className="drawer-hint"><a href={help.href} target="_blank" rel="noopener">{help.text}</a></p>}
      {hint && <small className="drawer-hint">{hint}</small>}
      {list}
      {!closed && (<>
        <DropZone className="system-drop" accept={accept} disabled={busy} aria-label={dropText} onFile={f => void run(f)}>
          <span>{busy ? t("files.opening") : dropText}</span>
        </DropZone>
        <LibraryRow {...library} />
      </>)}
      <InlineNotice notice={notice} />
      {children}
    </div>
  );
}
