// LibraryRow.tsx — a file that's already somewhere: in your library, Google Drive, OneDrive, or behind a link; used at once.
// With `shelf`, also what others put on a workshop's shelf.
import { useEffect, useState } from "react";
import shelfIcon from "../../../assets/shelfIcon.png";
import { isScript, kindName, myLibrary, nameOf, takeTutorial, tutorialLibrary, tutorialShelf, type JsonKind, type Kind, type TutorialItem } from "../../shared/library";
import { IconButton } from "../IconButton";
import { InlineNotice } from "../InlineNotice";
import { useAction } from "../useAction";
import { useLoad } from "../useLoad";
import { ImportButtons } from "./ImportButtons";
import { ShelfPick, type ShelfProps } from "./ShelfPick";
import { t } from "../../i18n/i18n";

type Props = {
  /** which files fit here */
  kinds: Kind[];
  /** library items already used (left out of the list) */
  exclude?: number[];
  /** Throws what to tell people when it didn't work. */
  onPick: (assetId: number, title: string, type: Kind) => Promise<void>;
  /** YouTube links are taken too; throws what to tell people */
  onYoutube?: (videoId: string) => Promise<void>;
  /** markdown links are taken too: their words go here */
  onText?: (title: string, text: string) => Promise<void>;
  /** sheet converters (.js/.mjs, kept with the text files) instead of the text files */
  scripts?: boolean;
  /** what a JSON file is here: those marked as something else are left out */
  made?: JsonKind;
  /** a workshop's shelf to pick from too */
  shelf?: ShelfProps;
  /** a guest's row (no library of their own): only the tutorial's files, handed to this */
  onTutorial?: (item: TutorialItem) => Promise<void>;
};

/** Whether the pickers offer the tutorial library here (shared/library.ts). */
export function useTutorialShelf(): boolean {
  const [shelf, setShelf] = useState(tutorialShelf.on());
  useEffect(() => {
    const changed = () => setShelf(tutorialShelf.on());
    window.addEventListener("tutorial:shelf", changed);
    return () => window.removeEventListener("tutorial:shelf", changed);
  }, []);
  return shelf;
}

export function LibraryRow({ kinds, exclude = [], onPick, onYoutube, onText, scripts = false, made, shelf, onTutorial }: Props) {
  const { data: library, reload } = useLoad(() => (onTutorial ? Promise.resolve([]) : myLibrary()), [!onTutorial]);
  useEffect(() => {
    const added = () => void reload();
    window.addEventListener("media:added", added);
    return () => window.removeEventListener("media:added", added);
  }, [reload]);
  // at a tutorial table, the tutorial library's files too (shared/library.ts)
  const tutorialOn = useTutorialShelf(), [shelfOpen, setShelfOpen] = useState(false);
  const { data: tutorial } = useLoad(() => (tutorialOn ? tutorialLibrary().catch(() => []) : Promise.resolve([])), [tutorialOn]);
  const fits = (type: string, name: string) => kinds.includes(type as Kind) && (type !== "json" || isScript(name) === scripts);
  const given = (tutorial ?? []).filter(a => fits(a.type, a.file));
  // your copy of a tutorial file shows once: in the tutorial's list
  const items = (library ?? []).filter(a => fits(a.file_type, nameOf(a)) && !exclude.includes(a.asset_id) && !(made && a.json_kind && a.json_kind !== made)
    && !(a.provider === "site" && given.some(g => g.file === a.link)));
  const { run, busy, notice } = useAction(async (id: number, type: string, title: string) => {
    const item = onTutorial && id < 0 ? given.find(g => g.id === -id) : undefined;
    if (item) return void await onTutorial!(item);
    if (!kinds.includes(type as Kind)) return { kind: "info", ms: 8000, text: t("files.fileWasAddedLibrary", { type: kindName(type) }) };
    await onPick(id < 0 ? await takeTutorial(-id) : id, title, type as Kind);     // a tutorial file (negative): your own copy of it
  }, err => err.message || t("files.couldNotUseFile"));

  return (
    <>
      <div className="fp-row library-row">
        <select className="select-dropdown" aria-label={t("files.chooseFromLibrary")} disabled={!(items.length + given.length) || busy} value=""
                onChange={e => {
                  const v = e.target.value, g = given.find(x => `t${x.id}` === v);
                  if (g) return void run(-g.id, g.type, g.title);
                  const a = items.find(x => String(x.asset_id) === v);
                  if (a) void run(a.asset_id, a.file_type, nameOf(a));
                }}>
          <option value="">{busy ? t("files.opening") : items.length + given.length ? t("files.fromLibrary") : t("files.noneLibrary")}</option>
          {given.length > 0 && <optgroup label={t("files.tutorialLibrary")}>{given.map(a => <option key={a.id} value={`t${a.id}`}>{a.title}</option>)}</optgroup>}
          {given.length > 0 && items.length > 0
            ? <optgroup label={t("files.yourLibrary")}>{items.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}</optgroup>
            : items.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}
        </select>
        {!onTutorial && <ImportButtons verb="Pick" kinds={kinds} onImported={(id, f) => void run(id, f.file_type, f.title)} onYoutube={onYoutube} onText={onText} />}
        {shelf && <IconButton icon={shelfIcon} title={shelf.label} aria-expanded={shelfOpen} className={shelfOpen ? "icon-button active" : "icon-button"} onClick={() => setShelfOpen(!shelfOpen)} />}
      </div>
      <InlineNotice notice={notice} />
      {shelf && shelfOpen && <ShelfPick kind={shelf.kind} empty={shelf.empty} pick={shelf.pick} />}
    </>
  );
}
