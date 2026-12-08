// music.service.ts — the music of a session. The server only keeps the time: which track began when; the pages play it.
import {
  LIMITS, YOUTUBE_MIME, canManageMusic, clampNumber, isMusicType, isRepeat, isYoutubeId, musicAt, personKey, seesHidden, youtubeAsset,
  type AssetMeta, type Identity, type Music, type Track,
} from "@criticaltable/shared";
import { idOf, oneLine } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Access } from "../sessions/access";
import type { KeptMusic, MusicRepository } from "./music.repository";

export type MusicNeeds = {
  repo: MusicRepository;
  access: Access;
  live: Live;
  /** checks a file someone puts on the table */
  cleanAsset(who: Identity, raw: unknown): Promise<AssetMeta>;
};

/** The clock of a table's music. */
type Clock = KeptMusic & { timer?: NodeJS.Timeout };
const SILENCE: KeptMusic = { track: null, playing: false, from: 0, at: 0, repeat: "list", volume: 0.5 };
/** Going back after this long goes to the beginning of what's playing. */
const BEGUN = 4;

export function createMusicService({ repo, access, live, cleanAsset }: MusicNeeds) {
  const clocks = new Map<string, Promise<Clock>>();

  // ---------------------------------------------------------------- one thing at a time, at each table
  const busy = new Map<string, Promise<unknown>>();
  function inTurn<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    const mine = (busy.get(sessionId) ?? Promise.resolve()).then(work, work);
    busy.set(sessionId, mine);
    const done = () => { if (busy.get(sessionId) === mine) busy.delete(sessionId); };
    mine.then(done, done);
    return mine;
  }

  // ---------------------------------------------------------------- the clock
  const current = (c: Clock, tracks: Track[]) => tracks.find(t => t.id === c.track) ?? null;
  const positionOf = (c: Clock, track: Track | null) =>
    musicAt({ track, playing: c.playing, position: c.from, repeat: c.repeat }, Date.now() - c.at);
  /** What comes after it, or before. */
  function beside(c: Clock, tracks: Track[], step: 1 | -1): Track | null {
    const i = tracks.findIndex(t => t.id === c.track);
    if (i < 0) return null;
    return tracks[i + step] ?? (c.repeat === "off" ? null : tracks[step > 0 ? 0 : tracks.length - 1] ?? null);
  }
  function put(c: Clock, track: Track | null, from: number, playing: boolean) {
    Object.assign(c, { track: track?.id ?? null, playing: playing && !!track, from: track ? Math.max(0, Math.min(from, track.seconds)) : 0, at: Date.now() });
  }
  /** Rings when the track is over. */
  function wind(sessionId: string, c: Clock, tracks: Track[]) {
    clearTimeout(c.timer);
    const track = current(c, tracks);
    if (!track || !c.playing) return;
    const left = (track.seconds - positionOf(c, track)) * 1000;
    c.timer = setTimeout(() => { inTurn(sessionId, () => over(sessionId)).catch(err => console.error("music:", err)); }, Math.max(100, left));
    c.timer.unref();
  }

  function clockOf(sessionId: string): Promise<Clock> {
    let c = clocks.get(sessionId);
    if (!c) {
      c = (async () => {
        const clock: Clock = { ...SILENCE, ...await repo.state(sessionId) }, tracks = await repo.tracks(sessionId), track = current(clock, tracks);
        if (!track) put(clock, null, 0, false);
        else if (clock.playing && Date.now() - clock.at > (track.seconds - clock.from) * 1000) put(clock, track, 0, false);      // it ended while the server was away
        wind(sessionId, clock, tracks);
        return clock;
      })();
      c.catch(() => clocks.delete(sessionId));
      clocks.set(sessionId, c);
    }
    return c;
  }

  /** The track ended. */
  async function over(sessionId: string) {
    const c = await clockOf(sessionId), tracks = await repo.tracks(sessionId), track = current(c, tracks);
    if (!c.playing) return;
    if (!live.someone(sessionId)) {                              // nobody is listening
      put(c, track, 0, false);
      if (tracks.length) await keep(sessionId, c);               // (the session itself may be gone)
    } else if (c.repeat === "one" && track) {                    // the pages go around by themselves
      put(c, track, 0, true);
      wind(sessionId, c, tracks);
      await keep(sessionId, c);
    } else {
      put(c, beside(c, tracks, 1), 0, true);
      await changed(sessionId, c, tracks);
    }
  }

  const keep = (sessionId: string, { timer: _, ...state }: Clock) => repo.save(sessionId, state);
  async function changed(sessionId: string, c: Clock, tracks: Track[]) {
    wind(sessionId, c, tracks);
    const music = seen(c, tracks), theirs = untold(music);
    live.toRunners(sessionId).emit("music:state", music);
    await live.toEach(sessionId, (role, _key, emit) => { if (!seesHidden(role)) emit("music:state", theirs); });
    await keep(sessionId, c);
  }

  // ---------------------------------------------------------------- what people get
  function seen(c: Clock, tracks: Track[]): Music {
    const track = current(c, tracks), next = c.repeat === "one" ? null : beside(c, tracks, 1);
    return {
      track, playing: c.playing, position: positionOf(c, track), repeat: c.repeat, volume: c.volume,
      next: next && next.id !== track?.id ? next.asset : null,
    };
  }
  /** Without names. */
  const untold = (m: Music): Music => ({
    ...m, track: m.track && { ...m.track, title: "", asset: { ...m.track.asset, name: "" } }, next: m.next && { ...m.next, name: "" },
  });

  // ---------------------------------------------------------------- those who run the table
  function runner(seat: Seat | null): Seat {
    if (!seat || !canManageMusic(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
    return seat;
  }
  /** Does `work` with the table's music; then everyone hears what it is now. `list`: the tracks changed too. */
  function manage(seat: Seat | null, work: (c: Clock, tracks: Track[], sessionId: string) => Promise<void> | void, list = false) {
    const { sessionId } = runner(seat);
    return inTurn(sessionId, async () => {
      const c = await clockOf(sessionId), before = await repo.tracks(sessionId);
      await work(c, before, sessionId);
      const tracks = list ? await repo.tracks(sessionId) : before;
      if (list) live.toRunners(sessionId).emit("music:tracks", { tracks });
      await changed(sessionId, c, tracks);
    });
  }
  function one(tracks: Track[], id: unknown): Track {
    const t = tracks.find(x => x.id === idOf(id));
    if (!t) throw notFound("That track is gone");
    return t;
  }

  return {
    /** What's playing, for anyone who belongs to the table; and all of it, for those who run it. */
    async get(sessionId: string, who: Identity): Promise<{ music: Music; tracks: Track[] | null }> {
      const role = await access.belongs(sessionId, who);
      const c = await clockOf(sessionId), tracks = await repo.tracks(sessionId), music = seen(c, tracks);
      return seesHidden(role) ? { music, tracks } : { music: untold(music), tracks: null };
    },

    // -------------------------------------------------------------- the list
    async add(seat: Seat | null, raw: any) {
      const { who } = runner(seat), title = oneLine(raw?.title, LIMITS.trackTitle) || "Music";
      let asset: AssetMeta;
      if (raw?.asset?.mime === YOUTUBE_MIME) {                     // YouTube's player plays it: there's no file
        const id = String(raw.asset.assetId ?? "").slice("youtube:".length);
        if (!isYoutubeId(id)) throw invalid("That isn't a YouTube video");
        asset = { ...youtubeAsset(id, title), by: personKey(who) };
      } else {
        asset = { ...(await cleanAsset(who, raw?.asset)), by: personKey(who) };
        if (!isMusicType(asset.mime)) throw invalid("That isn't a music file");
        if (asset.size > LIMITS.musicBytes) throw invalid("That file is too large (max 60 MB)");
      }
      const seconds = Number(raw?.seconds);
      if (!(seconds > 0) || seconds > LIMITS.trackSeconds) throw invalid("That file can't be played");
      await manage(seat, async (_c, tracks, sessionId) => {
        if (tracks.length >= LIMITS.tracks) throw invalid("That's a lot of music: delete some first");
        await repo.add(sessionId, { title, seconds, asset });
      }, true);
    },
    rename: async (seat: Seat | null, id: unknown, raw: unknown) => manage(seat, async (_c, tracks) => {
      const t = one(tracks, id), title = oneLine(raw, LIMITS.trackTitle);
      if (!title) throw invalid("Give it a title");
      await repo.rename(t.id, title);
    }, true),
    move: async (seat: Seat | null, id: unknown, before: unknown) => manage(seat, async (_c, tracks) => {
      const t = one(tracks, id), rest = tracks.filter(x => x !== t), i = rest.findIndex(x => x.id === idOf(before));
      rest.splice(i < 0 ? rest.length : i, 0, t);
      await repo.order(rest.map(x => x.id));
    }, true),
    remove: async (seat: Seat | null, id: unknown) => manage(seat, async (c, tracks) => {
      const t = one(tracks, id);
      await repo.remove(t.id);
      if (c.track === t.id) put(c, null, 0, false);
    }, true),

    // -------------------------------------------------------------- playing it
    /** That one from its beginning, or on with the one that's paused. */
    play: async (seat: Seat | null, id: unknown) => manage(seat, (c, tracks) => {
      if (id !== undefined && id !== null) return put(c, one(tracks, id), 0, true);
      const t = current(c, tracks) ?? tracks[0] ?? null;
      if (!t) throw invalid("Add some music first");
      const at = positionOf(c, t);
      put(c, t, at >= t.seconds ? 0 : at, true);
    }),
    pause: async (seat: Seat | null) => manage(seat, (c, tracks) => { const t = current(c, tracks); put(c, t, positionOf(c, t), false); }),
    stop: async (seat: Seat | null) => manage(seat, c => put(c, null, 0, false)),
    seek: async (seat: Seat | null, position: unknown) => manage(seat, (c, tracks) => {
      const t = current(c, tracks), to = typeof position === "number" ? position : NaN;
      if (!t || !Number.isFinite(to)) throw invalid("Nothing is playing");
      put(c, t, Math.min(to, t.seconds - 0.5), c.playing);
    }),
    /** The next one, or the one before. */
    skip: async (seat: Seat | null, back: boolean) => manage(seat, (c, tracks) => {
      const t = current(c, tracks);
      if (!t) throw invalid("Nothing is playing");
      const to = !back ? beside(c, tracks, 1) : positionOf(c, t) > BEGUN ? t : beside(c, tracks, -1) ?? t;
      put(c, to, 0, c.playing);
    }),
    set: async (seat: Seat | null, { repeat, volume }: { repeat?: unknown; volume?: unknown }) => manage(seat, (c, tracks) => {
      const t = current(c, tracks), at = positionOf(c, t);
      if (isRepeat(repeat)) c.repeat = repeat;
      c.volume = clampNumber(volume ?? c.volume, 0, 1, c.volume);
      put(c, t, at, c.playing);
    }),

    // -------------------------------------------------------------- its files
    /** The library item a file can be fetched from; players only get what plays, and what's next. */
    async sourceOf(sessionId: string, who: Identity, assetId: string): Promise<number | null> {
      const tracks = await repo.tracks(sessionId), t = tracks.find(x => x.asset.assetId === assetId && x.asset.lib);
      if (!t) return null;
      if (seesHidden(await access.roleOf(sessionId, who))) return t.asset.lib!;
      const { track, next } = seen(await clockOf(sessionId), tracks);
      return track?.asset.assetId === assetId || next?.assetId === assetId ? t.asset.lib! : null;
    },
    /** A copy of a file was saved there. */
    async attachSource(sessionId: string, assetId: string, lib: number) {
      for (const t of await repo.tracks(sessionId))
        if (t.asset.assetId === assetId && t.asset.lib !== lib) await repo.setAsset(t.id, { ...t.asset, lib });
    },
  };
}
export type MusicService = ReturnType<typeof createMusicService>;
