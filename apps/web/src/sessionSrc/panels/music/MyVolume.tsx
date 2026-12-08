// MyVolume.tsx — how loud this person hears the table's music. Only there while there's some.
import { useEffect, useRef, useState } from "react";
import { seesHidden } from "@criticaltable/shared";
import musicIcon from "../../../../assets/musicIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { setMyVolume, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { Volume } from "./Volume";
import { t } from "../../../i18n/i18n";

export function MyVolume() {
  const there = useTable(s => !!s.music?.track), runs = useTable(s => seesHidden(s.role));
  const volume = useTable(s => s.myVolume), muted = useTable(s => s.muted), problem = useTable(s => s.musicProblem);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key, true); };
  }, [open]);
  if (!there) return null;

  const silent = muted || !volume;
  const says = problem === "missing" ? t("music.musicHasnTArrived") : problem === "blocked" ? t("music.clickHearMusic") : problem === "youtube" ? t("music.youtubeCouldnTPlay") : silent ? t("music.musicSilent") : t("common.music");
  return (
    <div ref={box} className={`music-mine${runs ? " lower" : ""}`}>
      <IconButton data-tour="music" className={["music-open-button", open && "active", silent && "silent", problem].filter(Boolean).join(" ")} icon={musicIcon} title={says}
                  aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="music-box" role="dialog" aria-label={t("common.music")}>
          <Volume label={t("music.volume")} value={muted ? 0 : volume} onChange={v => setMyVolume(v)} />
          <label className="music-mute"><input type="checkbox" checked={muted} onChange={e => table.setState({ muted: e.target.checked })} /> {t("music.silent")}</label>
        </div>
      )}
    </div>
  );
}
