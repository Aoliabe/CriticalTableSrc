// Entrance.tsx — the pages before you're in: a card, and beside it the drawings (assets/loginArt1.png, 2.jpg, 3.jpg…: any picture named loginArtN), one after the other.
import { useEffect, useState, type ReactNode } from "react";
import dice from "../../assets/diceMiniature.png";
import { LanguagePicker } from "./LanguagePicker";

const ARTS = Object.entries(import.meta.glob<string>("../../assets/loginArt*.{png,jpg,jpeg,webp}", { eager: true, query: "?url", import: "default" }))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([, url]) => url);
const EACH_MS = 9000;

function Art() {
  // a different one to begin with, each time
  const [at, setAt] = useState(() => Math.floor(Math.random() * ARTS.length));
  useEffect(() => {
    if (ARTS.length < 2) return;
    const t = setInterval(() => setAt(i => (i + 1) % ARTS.length), EACH_MS);
    return () => clearInterval(t);
  }, []);
  return <div className="entrance-art" aria-hidden="true">{ARTS.map((url, i) => <img key={url} src={url} alt="" className={i === at ? "now" : undefined} />)}</div>;
}

export function Entrance({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="entrance">
      <main className="entrance-card">
        <Art />
        <div className="entrance-words">
          <div className="entrance-top"><a className="entrance-brand" href="/"><img src={dice} alt="" />CriticalTable</a><LanguagePicker /></div>
          {title && <h1>{title}</h1>}
          {children}
        </div>
      </main>
    </div>
  );
}
