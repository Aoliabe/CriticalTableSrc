// TubeHandout.tsx — a YouTube handout: YouTube's own player with its buttons. Each person plays, pauses and closes it for themselves.
import { useEffect, useRef, useState } from "react";
import { STATE, player } from "../../engine/youtube";
import { holdMusic, table } from "../../store/tableStore";

/** The one that plays: another pauses it (YouTube takes one at a time). */
let playing: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any

/** `away`: its window is minimized, so it pauses and the music comes back. */
export function TubeHandout({ id, title, away }: { id: string; title: string; away: boolean }) {
  const box = useRef<HTMLDivElement>(null), made = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const hidden = useRef(away);
  const [error, setError] = useState("");
  hidden.current = away;

  useEffect(() => (away ? undefined : holdMusic()), [away]);
  useEffect(() => { if (away) made.current?.pauseVideo(); }, [away]);
  useEffect(() => {
    const at = box.current!.appendChild(document.createElement("div"));      // goes with it: one that loads late isn't seen
    let gone = false;
    setError("");
    player(id, at, {
      error: setError,
      state: s => {
        if (s !== STATE.playing || !made.current) return;
        if (playing && playing !== made.current) playing.pauseVideo();
        playing = made.current;
      },
    }, true).then(p => {
      if (gone) return p.destroy();
      made.current = p;
      p.getIframe()?.setAttribute("title", title);
      const { myVolume, muted } = table.getState();
      p.setVolume(Math.round(myVolume * 100));
      if (muted) p.mute(); else p.unMute();
      if (!hidden.current) p.playVideo();              // when the browser won't, its own play button is there
    }, (err: Error) => { if (!gone) setError(err.message); });
    return () => {
      gone = true;
      if (playing === made.current) playing = null;
      made.current?.destroy();
      made.current = null;
      at.remove();
    };
  }, [id]);
  return <>{error && <p className="sw-empty" role="alert">{error}</p>}<div ref={box} className="fw-tube" /></>;
}
