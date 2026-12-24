// music.ts — plays what the table plays, where the table is in it, as loud as the table and this person want it.
import { musicAt, youtubeOf, type Music } from "@criticaltable/shared";
import { mediaUrl } from "../files/mediaUrls";
import { ensureAsset } from "../files/transfer";
import { table } from "../store/tableStore";
import { Tube } from "./youtube";

const FADE_MS = 1200;               // from one to another
const JUMP = 0.5;                   // this many seconds apart from the table: go there
const TUBE_JUMP = 1.5;              // (YouTube's player takes a moment to get there, and can't go a little faster)
const DRIFT = 0.1;                  // less than that: a little faster or slower, until it's caught up
const PACE = 0.04;
const CHECK_MS = 1000;
const TICK = 40;

const { getState: get, setState: set } = table;

// ------------------------------------------------------------------ one that's heard
/** A file in an <audio>, or YouTube's player. */
type Voice = HTMLAudioElement | Tube;
type Sound = { id: number; audio: Voice | null; /** 0 to 1 */ fade: number; target: number; timer?: number };

/** Ears hear it in steps, not in halves. */
const loudness = (s: Sound) => {
  const { music, myVolume, muted } = get();
  return muted ? 0 : Math.min(1, ((music?.volume ?? 0) * myVolume) ** 2 * s.fade);
};
const turn = (s: Sound) => { if (s.audio) s.audio.volume = loudness(s); };

function fadeTo(s: Sound, target: number, then?: () => void) {
  clearInterval(s.timer);
  s.target = target;
  const step = TICK / FADE_MS;
  s.timer = window.setInterval(() => {
    s.fade = target > s.fade ? Math.min(target, s.fade + step) : Math.max(target, s.fade - step);
    turn(s);
    if (s.fade !== target) return;
    clearInterval(s.timer);
    then?.();
  }, TICK);
}

function cut(s: Sound) {
  clearInterval(s.timer);
  if (s.audio instanceof Tube) s.audio.close();
  else { s.audio?.pause(); s.audio?.removeAttribute("src"); }
  s.audio = null;
}
const end = (s: Sound) => fadeTo(s, 0, () => cut(s));

// ------------------------------------------------------------------ what the table plays
let sound: Sound | null = null;

/** Not on this page: this person stopped it, or watches a YouTube handout. */
const quiet = () => get().musicStopped || get().videosOpen > 0;

function follow() {
  const { music } = get();
  if (quiet()) {
    if (sound) { cut(sound); sound = null; }
    return problem(null);
  }
  if (sound && sound.id !== music?.track?.id) { end(sound); sound = null; }
  if (!music?.track) return problem(null);
  if (!sound) { sound = { id: music.track.id, audio: null, fade: 0, target: 0 }; void load(sound, music); }
  else if (!sound.audio) { if (get().musicProblem === "missing") void load(sound, music); }
  else keepUp(sound, music);
}

const problem = (musicProblem: "blocked" | "missing" | "youtube" | null) => { if (get().musicProblem !== musicProblem) set({ musicProblem }); };

async function load(s: Sound, { track }: Music) {
  problem(null);
  const video = youtubeOf(track!.asset);
  if (video) return loadTube(s, video, track!.title);
  try {
    const url = await mediaUrl(track!.asset);
    if (s !== sound || s.audio) return;
    s.audio = new Audio(url);
    s.audio.preload = "auto";
    const { music } = get();
    if (music) { keepUp(s, music); if (music.next && !youtubeOf(music.next)) ensureAsset(music.next).catch(() => { /* it's asked for again when it plays */ }); }
  } catch {
    if (s === sound) problem("missing");
  }
}

async function loadTube(s: Sound, video: string, title: string) {
  const tube = new Tube(video, title, () => set({ musicStopped: true }), text => { if (s === sound) { set({ musicError: text }); problem("youtube"); } });
  s.audio = tube;
  try {
    await tube.open();
  } catch (err) {
    if (s === sound) { set({ musicError: (err as Error).message }); problem("youtube"); }
    return;
  }
  const { music } = get();
  if (s === sound && music) keepUp(s, music);
}

function keepUp(s: Sound, music: Music) {
  const audio = s.audio!;
  audio.loop = music.repeat === "one";
  turn(s);
  if (!music.playing) {
    if (s.target) fadeTo(s, 0, () => audio.pause());
    else if (audio.paused) audio.currentTime = where();
    return;
  }
  const at = where();
  if (audio.paused) audio.currentTime = at; else stayClose(audio, music, at);
  if (!s.target) fadeTo(s, 1);
  if (!audio.paused || at >= music.track!.seconds) return;
  audio.play().then(() => { if (s === sound) problem(null); }, (err: Error) => {
    if (s === sound && err.name === "NotAllowedError") problem("blocked");       // not before the person touched the page
  });
}

/** Pages begin at their own speed, and their clocks differ. */
function stayClose(audio: Voice, music: Music, at: number) {
  const long = music.track!.seconds;
  let off = at - audio.currentTime;
  if (audio.loop && Math.abs(off) > long / 2) off -= Math.sign(off) * long;       // one of them is around already
  const jump = audio instanceof Tube ? TUBE_JUMP : JUMP;
  if (Math.abs(off) > jump && at < long - jump) audio.currentTime = at;
  if (audio instanceof Tube) return;
  audio.playbackRate = Math.abs(off) > DRIFT && Math.abs(off) <= JUMP ? 1 + Math.sign(off) * PACE : 1;
}
function check() {
  const { music } = get(), audio = sound?.audio;
  if (music?.track && music.playing && audio && !audio.paused && !audio.seeking) stayClose(audio, music, where());
}

/** Where the table is in it, in seconds. */
export function where(): number {
  const { music, musicTold } = get();
  return music ? musicAt(music, performance.now() - musicTold) : 0;
}

export function setupMusic() {
  table.subscribe((s, before) => {
    if (s.music !== before.music || s.musicStopped !== before.musicStopped || s.videosOpen !== before.videosOpen) follow();
    if ((s.myVolume !== before.myVolume || s.muted !== before.muted) && sound) turn(sound);
  });
  setInterval(check, CHECK_MS);
  const touched = () => { if (get().musicProblem === "blocked") follow(); };
  for (const event of ["pointerup", "keydown"]) document.addEventListener(event, touched);
}
