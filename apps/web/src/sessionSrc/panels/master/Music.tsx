// Music.tsx — the table's music, for those who run it: what plays, how loud, and the list.
import { useEffect, useState } from "react";
import { LIMITS, REPEATS, type Music as Playing, type Repeat, type Track } from "@criticaltable/shared";
import deleteIcon from "../../../../assets/deleteIcon.png";
import playIcon from "../../../../assets/playIcon.png";
import { libFile } from "../../../shared/libCache";
import { Confirm } from "../../../ui/ActionButton";
import { DropZone } from "../../../ui/files/DropZone";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { useReorder } from "../../../ui/useReorder";
import { where } from "../../engine/music";
import { MUSIC_ACCEPT, newMusic, newYoutubeMusic } from "../../files/newMusic";
import { moveTrack, pauseMusic, playMusic, removeTrack, renameTrack, seekMusic, setMusic, skipMusic, stopMusic } from "../../store/actions";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { Volume } from "../music/Volume";
import { t as tr } from "../../../i18n/i18n";

const TRACK = "application/x-ct-track";
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function Music() {
  const tracks = useTable(s => s.tracks), music = useTable(s => s.music);
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message);
  const reorder = useReorder(TRACK, tracks.map(t => String(t.id)), (id, before) => void run(() => moveTrack(Number(id), before === null ? null : Number(before))));
  return (
    <div className="maps">
      {music?.track && <Player music={music} track={music.track} />}
      <Add />
      <InlineNotice notice={notice} />
      <ul className={reorder.last ? "map-list reorder drop-last" : "map-list reorder"} {...reorder.list}>
        {tracks.map((t, i) => {
          const here = music?.track?.id === t.id, playing = here && !!music?.playing;
          return (
            <li key={t.id} className={["track-row grabs", here && "here", reorder.isHere(String(t.id)) && "drop-here"].filter(Boolean).join(" ")} {...reorder.row(String(t.id), i)}>
              {reorder.grip(String(t.id), i, t.title)}
              <button type="button" className="track-play" title={playing ? tr("gm.pause") : tr("gm.play")} aria-label={`${playing ? "Pause" : "Play"} ${t.title}`}
                      onClick={() => void run(() => (playing ? pauseMusic() : here ? playMusic() : playMusic(t.id)))}>
                {playing ? <Glyph name="pause" /> : <img src={playIcon} alt="" draggable={false} />}
              </button>
              <SavedInput className="track-title" maxLength={LIMITS.trackTitle} aria-label={tr("common.title")} value={t.title} onSave={title => void run(() => renameTrack(t.id, title))} />
              <span className="track-time">{clock(t.seconds)}</span>
              <Remove track={t} run={run} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Remove({ track, run }: { track: Track; run: (work: () => Promise<void>) => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  if (asking) return <Confirm question="" yes={tr("common.delete")} compact onNo={() => setAsking(false)} onYes={() => void run(() => removeTrack(track.id))} />;
  return <IconButton className="track-out" icon={deleteIcon} title={tr("gm.delete3", { title: track.title })} onClick={() => setAsking(true)} />;
}

// ------------------------------------------------------------------ adding
function Add() {
  const { run, busy, notice } = useAction(async (files: File[]) => {
    const failed: string[] = [];
    for (const f of files) await newMusic(f).catch((err: Error) => { failed.push(files.length > 1 ? `${f.name}: ${err.message}` : err.message); });
    if (failed.length) throw new Error(failed.join(" "));
  }, err => err.message || tr("gm.couldNotAddMusic"));
  return (
    <>
      <DropZone className="map-drop map-add" aria-label={tr("gm.addMusic")} accept={MUSIC_ACCEPT} disabled={busy} onFiles={files => void run(files)}>
        <strong>{busy ? tr("gm.adding") : tr("gm.addMusic")}</strong><span>{tr("gm.mp3OggM4aWav")}</span>
      </DropZone>
      <InlineNotice notice={notice} />
      <LibraryRow kinds={["audio"]} onPick={async (id, title) => {
        const name = title.replace(/\.\w{2,4}$/, ""), file = await libFile(id, name);
        await newMusic(new File([file], name, { type: file.type }), id);
      }} onYoutube={newYoutubeMusic} />
    </>
  );
}

// ------------------------------------------------------------------ what plays
const REPEAT_SAYS: Record<Repeat, string> = { list: tr("gm.playsWholeListAgain"), one: tr("gm.playsOneAgainAgain"), off: tr("gm.stopsAfterLastOne") };

function Player({ music: m, track }: { music: Playing; track: Track }) {
  const { run, notice } = useAction((work: () => Promise<void>) => work(), err => err.message);
  const problem = useTable(s => s.musicProblem), error = useTable(s => s.musicError), stopped = useTable(s => s.musicStopped);
  const button = (name: GlyphName, title: string, work: () => Promise<void>, extra = "") => (
    <button type="button" className={`player-button ${extra}`} title={title} aria-label={title} onClick={() => void run(work)}><Glyph name={name} /></button>
  );
  return (
    <section className="player" aria-label={tr("gm.playingNow")}>
      <strong className="player-title" title={track.title}>{track.title}</strong>
      <Seek track={track} onSeek={to => void run(() => seekMusic(to))} />
      <div className="player-buttons">
        {button("back", tr("report.back"), () => skipMusic(true))}
        {m.playing ? button("pause", tr("gm.pause"), pauseMusic, "big") : button("play", tr("gm.play"), () => playMusic(), "big")}
        {button("next", tr("list.next"), () => skipMusic())}
        {button("stop", tr("gm.stop"), stopMusic)}
        <button type="button" className={`player-button repeat ${m.repeat}`} title={REPEAT_SAYS[m.repeat]} aria-label={REPEAT_SAYS[m.repeat]}
                onClick={() => void run(() => setMusic({ repeat: REPEATS[(REPEATS.indexOf(m.repeat) + 1) % REPEATS.length]! }))}><Glyph name={m.repeat === "one" ? "one" : "repeat"} /></button>
      </div>
      <Volume label={tr("gm.everyoneSVolume")} value={m.volume} late onChange={volume => void run(() => setMusic({ volume }))} />
      {problem === "missing" && <p className="player-problem">{tr("gm.nobodyHereHasFile")}</p>}
      {problem === "youtube" && <p className="player-problem">{error}</p>}
      {stopped && <p className="player-problem">{tr("music.stoppedForMe")} <button type="button" className="link-button" onClick={() => table.setState({ musicStopped: false })}>{tr("music.playForMe")}</button></p>}
      <InlineNotice notice={notice} />
    </section>
  );
}

function Seek({ track, onSeek }: { track: Track; onSeek: (to: number) => void }) {
  const [now, setNow] = useState(where);
  const [held, setHeld] = useState<number | null>(null);         // while it's being dragged
  const told = useTable(s => s.musicTold);
  useEffect(() => {
    setNow(where());
    const t = setInterval(() => setNow(where()), 500);
    return () => clearInterval(t);
  }, [told]);
  const drop = () => { if (held !== null) { onSeek(held); setNow(held); setHeld(null); } };
  const at = held ?? now;
  return (
    <div className="player-seek">
      <span>{clock(at)}</span>
      <input type="range" min={0} max={track.seconds} step={1} value={at} aria-label={tr("gm.where")} aria-valuetext={clock(at)}
             onChange={e => setHeld(Number(e.target.value))} onPointerUp={drop} onKeyUp={drop} onBlur={drop} />
      <span>{clock(track.seconds)}</span>
    </div>
  );
}

// ------------------------------------------------------------------ in the style of the other icons
const GLYPHS = {
  play: <path d="M8.5 5.5v13l10-6.5z" />,
  pause: <><rect x="6.5" y="5.5" width="4" height="13" rx="1" /><rect x="13.5" y="5.5" width="4" height="13" rx="1" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" />,
  next: <><path d="M5.5 5.5v13l9.5-6.5z" /><rect x="15.5" y="5.5" width="3" height="13" rx="1" /></>,
  back: <><path d="M18.5 5.5v13L9 12z" /><rect x="5.5" y="5.5" width="3" height="13" rx="1" /></>,
  repeat: <path d="M4 11.5V10a4 4 0 0 1 4-4h9V3l4.5 4.2L17 11.4V8.5H8A1.5 1.5 0 0 0 6.5 10v1.5zM20 12.5V14a4 4 0 0 1-4 4H7v3l-4.5-4.2L7 12.6v2.9h9a1.5 1.5 0 0 0 1.5-1.5v-1.5z" />,
  one: <><path d="M4 11.5V10a4 4 0 0 1 4-4h9V3l4.5 4.2L17 11.4V8.5H8A1.5 1.5 0 0 0 6.5 10v1.5zM20 12.5V14a4 4 0 0 1-4 4H7v3l-4.5-4.2L7 12.6v2.9h9a1.5 1.5 0 0 0 1.5-1.5v-1.5z" /><path d="M11 10l2-1h.6v6H12v-4.2l-1 .4z" /></>,
};
type GlyphName = keyof typeof GLYPHS;
const Glyph = ({ name }: { name: GlyphName }) => <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">{GLYPHS[name]}</svg>;
