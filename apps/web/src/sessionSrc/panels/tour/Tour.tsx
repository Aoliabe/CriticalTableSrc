// Tour.tsx — the guided tour of the table: one part lit, the rest dimmed, and a few words beside it. It starts by itself the
// first time someone plays their copy of the tutorial table (sync.ts), and from the ? in the settings drawer at any table.
// Parts are found by their data-tour tag or class; a step whose part isn't on the page (a master's table, no token yet) is passed over.
// Some steps have the player do it (`until`): the lit part can be clicked, and the tour goes on by itself once it's done. Making a
// token from the tutorial library, opening its card and sheet, and attacking with it are such steps.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isLight, openChat, openSheet, openSide, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

type Step = {
  key: string;
  /** the part lit; none: the words in the middle */
  at?: () => Element | null;
  /** puts the page as the step wants it */
  open?: () => void;
  /** the player does it: the lit part takes clicks, and the tour goes on when this is true */
  until?: () => boolean;
  /** not now (it was done already) */
  skip?: () => boolean;
  /** a light table hasn't it (sheets, target rolls) */
  full?: true;
  /** its words differ on a light table: tour.<key>.light */
  light?: true;
};

const tagged = (name: string) => () => document.querySelector(`[data-tour="${name}"]`);
/** The token's card and sheets put away: they'd cover the panels the next steps light. */
const putAway = () => table.setState({ card: null, sheets: [] });
const side = (s: "adventure" | "notes" | "settings" | null, adventureTab?: "turns" | "characters" | "tools") => () => {
  putAway();
  openChat(false);
  openSide(s);
  if (adventureTab) table.setState({ adventureTab });
};
const found = (selector: string) => () => document.querySelector(selector);
const mine = () => { const { tokens, myKey } = table.getState(); return Object.values(tokens).find(x => x.owner === myKey) ?? null; };
const myToken = () => { const m = mine(); return m ? document.querySelector(`#tokenLayer [data-id="${CSS.escape(m.id)}"]`) : null; };
const hasToken = () => !!mine();
/** Its card open, for its sheet button. */
const myCard = () => { const m = mine(); if (m && table.getState().card !== m.id && !table.getState().sheets.length) table.setState({ card: m.id }); };
/** Its sheet open, for its attacks. */
const mySheet = () => { const m = mine(); if (m?.character && !table.getState().sheets.some(x => x.character === m.character)) openSheet(m.id); };

export const STEPS: Step[] = [
  { key: "welcome", open: side(null) },
  { key: "map", open: side(null) },
  { key: "adventure", at: tagged("adventure-button"), open: side(null) },
  { key: "characters", at: tagged("adventure"), open: side("adventure", "characters"), skip: hasToken, light: true },
  { key: "pickSheet", at: found(".token-new .td-sheet .library-row select"), open: side("adventure", "characters"), skip: hasToken, full: true,
    until: () => !!document.querySelector(".token-new .td-sheet-file.new") },
  { key: "pickPicture", at: found(".token-new .token-picture .library-row select"), skip: hasToken,
    until: () => !!document.querySelector(".token-new .token-editor-slot") },
  { key: "place", at: found(".token-new .td-place"), skip: hasToken, until: hasToken },
  { key: "token", at: myToken, open: side(null), until: () => { const m = mine(); return !!m && table.getState().card === m.id; } },
  { key: "sheet", at: found(".token-card .tc-sheet"), open: myCard, full: true, until: () => table.getState().sheets.length > 0 },
  { key: "attack", at: found(".json-sheet .json-attack"), open: mySheet, full: true, until: () => table.getState().aiming !== null },
  { key: "roll", at: found(".target-roll"), full: true, until: () => table.getState().aiming === null },
  { key: "tools", at: tagged("adventure"), open: side("adventure", "tools"), light: true },
  { key: "turns", at: tagged("adventure"), open: side("adventure", "turns") },
  { key: "chat", at: tagged("chat"), open: () => { putAway(); openSide(null); openChat(true); } },
  { key: "dice", at: tagged("dice"), open: () => { putAway(); openSide(null); openChat(true); }, light: true },
  { key: "dicePanel", at: tagged("dice-panel"), open: () => { putAway(); openSide(null); openChat(false); } },
  { key: "notes", at: tagged("notes"), open: side("notes"), light: true },
  { key: "settings", at: tagged("settings"), open: side("settings") },
  { key: "music", at: tagged("music"), open: side(null), full: true },
  { key: "done", open: side(null) },
];

const doneKey = () => `ct-tour-done:${table.getState().myKey}`;
/** Passed over now: done already, or not at a light table. */
const skipped = (s: Step) => (!!s.full && isLight()) || !!s.skip?.();
/** Its words: a light table's, when they differ. */
const words = (s: Step, part: "title" | "text") => t(part === "text" && s.light && isLight() ? `tour.${s.key}.light` : `tour.${s.key}.${part}`);

export const tourDone = () => { try { return localStorage.getItem(doneKey()) === "1"; } catch { return false; } };

/** From the first step, whatever happened before. */
export const startTour = () => { shownSteps.clear(); void go(0, 1); };

function end() {
  try { localStorage.setItem(doneKey(), "1"); } catch { /* private browsing: it may show again */ }
  table.setState({ tour: null });
  side(null)();
}

const frame = () => new Promise(done => requestAnimationFrame(done));
let going = 0;
/** The steps shown this time: still counted once done (the token's, skipped when there is one). */
const shownSteps = new Set<number>();
/** To step n, or on in the direction `by` when it's skipped or its part isn't there (a panel just opened gets a few frames to show). */
async function go(n: number, by: 1 | -1) {
  const me = ++going;
  for (let i = n; i >= 0 && i < STEPS.length; i += by) {
    const s = STEPS[i]!;
    if (skipped(s)) continue;
    s.open?.();
    for (let f = 0; f < 12 && s.at && !s.at(); f++) { await frame(); if (me !== going) return; }
    const part = s.at?.();
    part?.scrollIntoView({ block: "nearest" });                    // in a panel's scroll (Place on table, at the bottom)
    if (!s.at || part) { shownSteps.add(i); return table.setState({ tour: i }); }
  }
  if (by > 0) end();
}

/** "3 / 12": counting only the steps not skipped (or shown already). */
const counted = (n: number) => {
  const shown = STEPS.map((s, i) => i === n || shownSteps.has(i) || !skipped(s));
  return { at: shown.slice(0, n + 1).filter(Boolean).length, of: shown.filter(Boolean).length };
};

type Box = { x: number; y: number; w: number; h: number };
const PAD = 6, GAP = 12;

export function Tour() {
  const n = useTable(s => s.tour);
  const [hole, setHole] = useState<Box | null>(null);
  const bubble = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const step = n === null ? null : STEPS[n];

  // the part moves (panels slide in, the window changes): follow it every frame
  useEffect(() => {
    if (!step) return;
    let frame = 0, last = "";
    const look = () => {
      const r = step.at?.()?.getBoundingClientRect();
      const box = r && r.width + r.height > 0 ? { x: r.x - PAD, y: r.y - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 } : null;
      const key = JSON.stringify(box);
      if (key !== last) { last = key; setHole(box); }
      frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // a step the player does: on when it's done
  useEffect(() => {
    if (n === null || !step?.until) return;
    let frame = 0;
    const look = () => { if (step.until!()) void go(n + 1, 1); else frame = requestAnimationFrame(look); };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [n, step]);

  // the words beside the part: where there's room, else below or above it, always on the screen
  useLayoutEffect(() => {
    const b = bubble.current;
    if (!b) return;
    const W = innerWidth, H = innerHeight, bw = b.offsetWidth, bh = b.offsetHeight;
    const clamp = (v: number, most: number) => Math.max(GAP, Math.min(v, most - GAP));
    if (!hole) return setSpot({ left: (W - bw) / 2, top: (H - bh) / 2 });
    const middle = hole.y + hole.h / 2 - bh / 2;
    if (hole.x - GAP - bw >= GAP) return setSpot({ left: hole.x - GAP - bw, top: clamp(middle, H - bh) });
    if (hole.x + hole.w + GAP + bw <= W - GAP) return setSpot({ left: hole.x + hole.w + GAP, top: clamp(middle, H - bh) });
    const left = clamp(hole.x + hole.w / 2 - bw / 2, W - bw);
    setSpot({ left, top: hole.y + hole.h + GAP + bh <= H - GAP ? hole.y + hole.h + GAP : clamp(hole.y - GAP - bh, H - bh) });
  }, [hole, n]);

  useEffect(() => {
    if (n === null) return;
    next.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      else if (STEPS[n]?.until) return;                  // the arrows are the player's: a list may be open
      else if (e.key === "ArrowRight") void go(n + 1, 1);
      else if (e.key === "ArrowLeft" && n > 0) void go(n - 1, -1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [n]);

  if (n === null || !step) return null;
  const last = n === STEPS.length - 1, count = counted(n);
  return (
    <div className={step.until ? "tour tour-do" : "tour"} role="dialog" aria-modal={!step.until} aria-labelledby="tourTitle">
      {hole ? <div className="tour-hole" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} /> : <div className="tour-dim" />}
      <div ref={bubble} className="tour-bubble" style={spot ? { left: spot.left, top: spot.top } : { visibility: "hidden" }}>
        <h3 id="tourTitle">{words(step, "title")}</h3>
        <p>{words(step, "text")}</p>
        <div className="tour-buttons">
          <span className="tour-count">{count.at} / {count.of}</span>
          {!last && <button type="button" className="grey-button btn-compact" onClick={end}>{t("tour.skip")}</button>}
          {n > 0 && <button type="button" className="grey-button btn-compact" onClick={() => void go(n - 1, -1)}>{t("tour.back")}</button>}
          <button ref={next} type="button" className="gold-button btn-compact" onClick={() => (last ? end() : void go(n + 1, 1))}>{t(last ? "tour.finish" : "tour.next")}</button>
        </div>
      </div>
    </div>
  );
}
