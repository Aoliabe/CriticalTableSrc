import { t } from "../../i18n/i18n";
// youtube.ts — YouTube's own player, for music and handouts from a YouTube link. Its terms want it seen (200 by 200 at least)
// with nothing over it, so music is a small box in a corner while it plays, never hidden, with its × above the video.
/* eslint-disable @typescript-eslint/no-explicit-any */

declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }

let api: Promise<any> | null = null;
function loadApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  api ??= new Promise((ok, no) => {
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { before?.(); ok(window.YT); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { api = null; script.remove(); no(new Error(t("music.youtubeDidnTLoad"))); };
    document.head.appendChild(script);
  });
  return api;
}

export const STATE = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 };
/** What YouTube's errors mean. */
const ERRORS: Record<number, string> = {
  2: t("table.isnTYoutubeVideo"), 5: t("table.browserCanTPlay"), 100: t("table.videoGonePrivate"),
  101: t("table.videoCanTPlay"), 150: t("table.videoCanTPlay"),
};

/** A player in an element of its own, with YouTube's buttons when `buttons`; `blocked`: the browser won't let it play before
 *  the person touched the page. */
export async function player(id: string, box: HTMLElement, on: { error?: (text: string) => void; state?: (state: number) => void; blocked?: () => void } = {}, buttons = false) {
  const YT = await loadApi(), spot = document.createElement("div");
  box.appendChild(spot);
  return new Promise<any>((ok, no) => {
    let ready = false;
    const p = new YT.Player(spot, {
      width: "100%", height: "100%", videoId: id,
      playerVars: { controls: buttons ? 1 : 0, disablekb: buttons ? 0 : 1, fs: buttons ? 1 : 0, rel: 0, playsinline: 1, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => { ready = true; ok(p); },
        onStateChange: (e: any) => on.state?.(e.data),
        onError: (e: any) => { const text = ERRORS[e.data] ?? t("table.youtubeCouldnTPlay"); if (ready) on.error?.(text); else no(new Error(text)); },
        onAutoplayBlocked: () => on.blocked?.(),
      },
    });
    p.getIframe?.()?.setAttribute("allow", "autoplay; encrypted-media; fullscreen; picture-in-picture");
  });
}

// ------------------------------------------------------------------ adding one
/** How long it is, and what it's called; throws what to tell people when it can't be played here. */
export async function probeYoutube(id: string): Promise<{ seconds: number; title: string }> {
  const box = document.createElement("div");
  box.className = "youtube-probe";
  document.body.appendChild(box);
  let p: any = null;
  try {
    return await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error(t("music.youtubeTooLong"))), 20000);
      const done = () => {
        const seconds = p?.getDuration?.() ?? 0;
        if (!(seconds > 0)) return;
        clearTimeout(timer);
        ok({ seconds, title: p.getVideoData?.()?.title || "YouTube" });
      };
      player(id, box, {
        error: text => { clearTimeout(timer); no(new Error(text)); },
        state: s => { if (s === STATE.playing) { p.pauseVideo(); done(); } },
      }).then(made => {
        p = made;
        done();
        p.mute();
        p.playVideo();                        // some only tell how long they are once they began (silently)
      }, err => { clearTimeout(timer); no(err); });
    });
  } finally {
    p?.destroy?.();
    box.remove();
  }
}

// ------------------------------------------------------------------ playing one
/** Like an <audio> element, as music.ts uses one. */
export class Tube {
  paused = true;
  seeking = false;
  loop = false;
  /** it won't go a little faster or slower: it jumps instead */
  readonly steady = true;
  private p: any = null;
  private box: HTMLDivElement;
  private closed = false;
  private wanted: { volume: number; at: number | null; playing: boolean } = { volume: 0, at: null, playing: false };
  private starting: { ok: () => void; no: (err: Error) => void; timer: number } | null = null;

  /** `stop`: this person closed it */
  constructor(private id: string, private title: string, stop: () => void, private broke: (text: string) => void) {
    this.box = document.createElement("div");
    this.box.className = "youtube-box";
    this.box.setAttribute("aria-label", t("music.theVideo"));
    const bar = document.createElement("div"), out = document.createElement("button");
    bar.className = "youtube-bar";
    bar.append(t("common.music"), out);
    Object.assign(out, { type: "button", className: "fw-btn", textContent: "×", title: t("music.stopForMe"), onclick: stop });
    out.setAttribute("aria-label", t("music.stopForMe"));
    this.box.append(bar);
    document.body.appendChild(this.box);
  }

  async open() {
    this.p = await player(this.id, this.box, {
      error: text => { this.fail(new Error(text)); this.broke(text); },
      state: s => this.changed(s),
      blocked: () => { const err = new Error("blocked"); err.name = "NotAllowedError"; this.fail(err); },
    });
    if (this.closed) return this.p.destroy();
    this.p.getIframe?.()?.setAttribute("title", this.title || "Music");
    this.p.setVolume(this.wanted.volume * 100);
    if (this.wanted.at !== null) this.p.seekTo(this.wanted.at, true);
    if (this.wanted.playing) this.p.playVideo();
  }

  private changed(s: number) {
    if (s === STATE.playing) { this.paused = false; this.starting?.ok(); this.clearStart(); }
    else if (s === STATE.ended) {
      if (this.loop) { this.p.seekTo(0, true); this.p.playVideo(); } else this.paused = true;
    }
  }
  private clearStart() { if (this.starting) clearTimeout(this.starting.timer); this.starting = null; }
  private fail(err: Error) { this.paused = true; this.wanted.playing = false; this.starting?.no(err); this.clearStart(); }

  get currentTime(): number { return this.p?.getCurrentTime?.() ?? this.wanted.at ?? 0; }
  set currentTime(at: number) { this.wanted.at = at; this.p?.seekTo(at, true); }
  set volume(v: number) { this.wanted.volume = v; this.p?.setVolume(Math.round(v * 100)); }
  set playbackRate(_r: number) { /* jumps instead */ }

  play(): Promise<void> {
    this.paused = false;
    this.wanted.playing = true;
    this.p?.playVideo();
    this.clearStart();
    return new Promise((ok, no) => {
      // a page nobody touched yet doesn't always say so: it just never begins
      const timer = window.setTimeout(() => {
        if (this.p?.getPlayerState?.() === STATE.unstarted) { const err = new Error("blocked"); err.name = "NotAllowedError"; this.fail(err); }
      }, 6000);
      this.starting = { ok, no, timer };
    });
  }
  pause() { this.paused = true; this.wanted.playing = false; this.p?.pauseVideo(); this.clearStart(); }

  close() {
    this.closed = true;
    this.clearStart();
    this.p?.destroy?.();
    this.box.remove();
  }
}
