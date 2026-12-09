// drop.ts — files dropped on the table. Players' pictures become tokens and their PDFs sheets; whoever runs the table is asked what
// it is (.uvtt / .dd2vtt / .df2vtt maps are imported with their grid). Music can only be music. A picture dragged from a web
// page is added to the library by its link (when logged in), so the table fetches it from there instead of from this browser.
import { canChangeMap, canManageMusic, plays } from "@criticaltable/shared";
import { getFileExtension, isPicture } from "../../shared/filetype";
import { addToLibrary, kindOfFile } from "../../shared/library";
import { toast } from "../../shared/notice";
import { isMusic, newMusic } from "../files/newMusic";
import { isLight, openSceneTab, startToken, table } from "../store/tableStore";
import { importUvtt } from "./map";
import { isUvtt } from "./uvtt";
import { t } from "../../i18n/i18n";

async function addMusic(files: File[]) {
  if (isLight()) return toast(t("table.lightNoMusic"), "info");
  openSceneTab("music");
  for (const f of files) await newMusic(f).catch((err: Error) => toast(`${f.name}: ${err.message}`, "err"));
}

/** The web address of what was dragged from a page: its picture's, or else the link's; null for files of this computer. */
export function droppedLink(dt: Pick<DataTransfer, "getData">): string | null {
  const html = dt.getData("text/html"), src = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(html)?.[1];
  const uri = dt.getData("text/uri-list").split("\n").map(l => l.trim()).find(l => l &&!l.startsWith("#"));
  for (const raw of [src, uri]) {
    if (!raw) continue;
    try {
      const url = new URL(raw.replace(/&amp;/g, "&"));
      if (url.protocol === "https:" && url.origin !== globalThis.location?.origin) return url.href;
    } catch { /* not an address */ }
  }
  return null;
}

/** The library file for a dragged picture's link; undefined when it can't be added (then it stays a file of this browser). */
async function libraryOf(file: File, link: string | null): Promise<number | undefined> {
  const kind = kindOfFile(file);
  if (!link || !kind || !table.getState().loggedIn) return undefined;
  const name = decodeURIComponent(new URL(link).pathname.split("/").pop() || "") || file.name;
  return addToLibrary({ provider: "link", link, file_type: kind, title: name, file_extension: getFileExtension(link) ?? getFileExtension(file.name) })
    .catch(() => undefined);
}

/** Only a link was dropped (some browsers give no file): the picture is fetched through our server. */
async function fileOfLink(link: string): Promise<File | null> {
  if (!table.getState().loggedIn) return null;
  const res = await fetch(`/api/media/preview?provider=link&link=${encodeURIComponent(link)}`).catch(() => null);
  if (!res?.ok) return null;
  const blob = await res.blob();
  return new File([blob], decodeURIComponent(new URL(link).pathname.split("/").pop() || "") || "image", { type: blob.type });
}

export function setupDrop() {
  // keep the browser from opening dropped files itself
  for (const ev of ["dragenter", "dragover", "dragleave", "drop"]) document.addEventListener(ev, e => e.preventDefault());

  const may = () => plays(table.getState().role);
  const viewport = document.getElementById("viewport")!;
  viewport.addEventListener("dragover", () => { if (may()) viewport.classList.add("dragover"); });
  viewport.addEventListener("dragleave", () => viewport.classList.remove("dragover"));
  viewport.addEventListener("drop", e => {
    viewport.classList.remove("dragover");
    if (!may()) return toast(t("table.spectatorsCanTChange"), "info");
    const dt = e.dataTransfer!, files = [...dt.files], link = droppedLink(dt), at = { clientX: e.clientX, clientY: e.clientY };
    void (async () => {
      const file = files[0] ?? (link ? await fileOfLink(link) : null);
      if (!file) return;
      if (isUvtt(file) && isLight()) return toast(t("table.lightNoUvtt"), "info");
      if (isUvtt(file)) return canChangeMap(table.getState().role) ? void importUvtt(file) : toast(t("table.onlyManagersChangeMap"), "info");
      const music = files.filter(isMusic);
      if (music.length) return canManageMusic(table.getState().role) ? void addMusic(music) : toast(t("table.onlyManagersPlayMusic"), "info");
      const pdf = file.type === "application/pdf" || /\.json$/i.test(file.name), { role, loggedIn } = table.getState();
      if (!isPicture(file) && !pdf) return toast(t("table.dropWhat"), "info");
      const lib = pdf ? undefined : await libraryOf(file, link);
      const more = pdf ? [] : files.slice(1).filter(isPicture);
      if (canChangeMap(role)) return table.setState({ dropped: { file, at, lib, ...(more.length ? { more } : {}) } });
      if (pdf && isLight()) return toast(t("table.lightNoSheet"), "info");
      if (pdf && !loggedIn) return toast(t("table.logInBringSheet"), "info");
      startToken(pdf ? { sheet: file, at } : { file, at, lib });
    })();
  });
}
