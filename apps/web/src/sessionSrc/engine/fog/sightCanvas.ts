// sightCanvas.ts — black beyond what one's characters see, in the light there is (the map's, painted, or a light's). Those who run the table see it only when they look as players do.
import { MOST_VISION, brighter, carriedLights, effectZones, cleanGrid, lightCells, roundCell, seesHidden, shadesIn, sightStoppedBy, visibilityPolygon, type Eye, type FogMask, type Light, type LightZone, type MapLight, type Point, type Shades, type Wall } from "@criticaltable/shared";
import { table, type Area } from "../../store/tableStore";
import { centerOf } from "../cells";

const MOST = 1400;                 // pixels on its longer side; it's stretched over the map
const SOFT = 0.3;                  // cells, to both sides of the edge
const EASE = 0.3;                  // of the way, on every frame

let canvas: HTMLCanvasElement;
/** Where the circles are drawn, on their way to where they belong. */
type Circle = { x: number; y: number; cells: number; lit?: Eye["lit"] };
let shown = new Map<string, Circle>();
let frame = 0;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Null: nothing is black. */
function wanted(): Map<string, Circle> | null {
  const { eyes, tokens, grid, map, role, fogPreview } = table.getState();
  if (!eyes || !map.w || (seesHidden(role) && !fogPreview)) return null;
  return new Map(eyes.flatMap(e => { const t = tokens[e.id]; return t ? [[e.id, { ...centerOf(grid, t, t), cells: e.cells, ...(e.lit && { lit: e.lit }) }] as const] : []; }));
}

/** What walls let be seen from a point; kept while neither moves. */
let polygons = new Map<string, Point[]>(), polygonsOf: readonly Wall[] = [];
function seenFrom(at: Point, walls: readonly Wall[], map: Area): Point[] {
  if (walls !== polygonsOf) { polygons = new Map(); polygonsOf = walls; }
  const key = `${Math.round(at.x)} ${Math.round(at.y)} ${map.x} ${map.y} ${map.w} ${map.h}`;
  let p = polygons.get(key);
  if (!p) {
    if (polygons.size > 200) polygons = new Map();
    p = visibilityPolygon({ x: Math.round(at.x), y: Math.round(at.y) }, walls, map);
    polygons.set(key, p);
  }
  return p;
}

/** A cell mask in table pixels: its own small canvas, stretched over where it lies. */
function maskImage(m: FogMask) {
  const c = document.createElement("canvas");
  Object.assign(c, { width: m.cols, height: m.rows });
  const ctx = c.getContext("2d")!, image = ctx.createImageData(m.cols, m.rows);
  m.bits.forEach((bit, i) => { if (bit) image.data[i * 4 + 3] = 255; });
  ctx.putImageData(image, 0, 0);
  return { c, m };
}

/** Where each light is (an effect's zone, painted darkness, then twilight, then the map's), on canvases as big as this one; kept while they
 *  don't change. `zone`: its strength, if it's an effect's zone: only stronger lights brighten it. */
type Region = { level: Light; c: HTMLCanvasElement; zone?: number };
let regions: { key: unknown[]; of: Region[] } | null = null;
function regionsOf(base: Light, shades: Shades, zones: LightZone[], scale: number, map: Area): Region[] {
  const key = [base, shades.twilight, shades.dark, JSON.stringify(zones), scale, map.x, map.y, canvas.width, canvas.height];
  if (regions && regions.key.every((k, i) => k === key[i])) return regions.of;
  const at = (img: ReturnType<typeof maskImage>, ctx: CanvasRenderingContext2D) =>
    ctx.drawImage(img.c, (img.m.x0 - map.x) * scale, (img.m.y0 - map.y) * scale, img.m.cols * img.m.cw * scale, img.m.rows * img.m.ch * scale);
  const zone = (ctx: CanvasRenderingContext2D, z: LightZone) => {
    ctx.setTransform(scale, 0, 0, scale, -map.x * scale, -map.y * scale);
    ctx.beginPath(); z.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  const tw = shades.twilight && maskImage(shades.twilight), dk = shades.dark && maskImage(shades.dark);
  const of = new Map<Light, HTMLCanvasElement>();
  for (const level of [base, ...shadesIn(shades)] as Light[]) {
    const c = of.get(level) ?? Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }), ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    if (level === base) {                                                        // all but what's painted
      ctx.globalCompositeOperation = "source-over";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = "destination-out";
      if (tw) at(tw, ctx);
      if (dk) at(dk, ctx);
    }
    ctx.globalCompositeOperation = "source-over";
    if (level === "twilight" && tw) {                                            // painted twilight, but not under darkness
      const t = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }), tc = t.getContext("2d")!;
      at(tw, tc);
      tc.globalCompositeOperation = "destination-out";
      if (dk) at(dk, tc);
      ctx.drawImage(t, 0, 0);
    }
    if (level === "dark" && dk) at(dk, ctx);
    of.set(level, c);
  }
  const out: Region[] = [...of].map(([level, c]) => ({ level, c }));
  if (zones.length) {
    for (const r of out) { const ctx = r.c.getContext("2d")!; ctx.globalCompositeOperation = "destination-out"; zones.forEach(z => zone(ctx, z)); }
    for (const [i, z] of zones.entries()) {                                     // a later zone wins where they overlap
      let r = out.find(x => x.zone === z.strength && x.level === z.level);
      if (!r) out.push(r = { level: z.level, c: Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }), zone: z.strength });
      const ctx = r.c.getContext("2d")!;
      ctx.globalCompositeOperation = "source-over";
      zone(ctx, z);
      for (const other of out) if (other !== r && other.zone !== undefined) {
        const octx = other.c.getContext("2d")!;
        octx.globalCompositeOperation = "destination-out";
        zone(octx, zones[i]!);
      }
    }
  }
  regions = { key, of: out };
  return out;
}
const scratch = document.createElement("canvas");

function paint() {
  const { map, grid, light: base, shades, tokens, system } = table.getState(), walls = sightStoppedBy(table.getState().walls), { x: w, y: h } = roundCell(grid);
  const scale = Math.min(1, MOST / Math.max(map.w, map.h)), main = canvas.getContext("2d")!, per = cleanGrid(grid).perCell;
  // the master's, and those the tokens carry through their effects (a torch, a light spell)
  const lights = [...table.getState().lights, ...carriedLights(Object.values(tokens), system.effects ?? [], grid)];
  const zones = effectZones(table.getState().drawings, Object.values(tokens), system.effects ?? [], grid);
  const whole = Math.hypot(map.w / w, map.h / h) + 1;                              // cells: a light reaching the whole scene
  main.setTransform(1, 0, 0, 1, 0, 0);
  main.globalCompositeOperation = "source-over";
  main.fillStyle = "#000";
  main.fillRect(0, 0, canvas.width, canvas.height);

  const toMap = (ctx: CanvasRenderingContext2D) => ctx.setTransform(scale, 0, 0, scale, -map.x * scale, -map.y * scale);
  const inCells = (ctx: CanvasRenderingContext2D, at: Point) => ctx.setTransform(scale * w, 0, 0, scale * h, scale * (at.x - map.x), scale * (at.y - map.y));
  const clipTo = (ctx: CanvasRenderingContext2D, points: Point[]) => { toMap(ctx); ctx.beginPath(); points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip(); };
  const disc = (ctx: CanvasRenderingContext2D, at: Point, r: number) => {
    inCells(ctx, at);
    const out = r + SOFT, g = ctx.createRadialGradient(0, 0, Math.max(0, r - SOFT), 0, 0, out);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, out, 0, 2 * Math.PI);
    ctx.fill();
  };
  /** what's seen in that light: near enough each eye, or in a brighter light of the master's near enough for its light */
  const seen = (ctx: CanvasRenderingContext2D, reach: (c: Circle) => number, lamps: MapLight[], lampReach: (c: Circle, l: MapLight) => number | undefined) => {
    for (const c of shown.values()) {
      ctx.save();
      if (walls.length) clipTo(ctx, seenFrom(c, walls, map));                   // walls: nothing beyond them
      disc(ctx, c, reach(c));
      ctx.restore();
    }
    for (const l of lamps) {
      const r = Math.min(lightCells(l, per), whole);
      if (r <= 0) continue;
      for (const c of shown.values()) {
        const far = lampReach(c, l);
        if (far === undefined) continue;
        ctx.save();
        if (walls.length) { clipTo(ctx, seenFrom(c, walls, map)); clipTo(ctx, seenFrom(l, walls, map)); }
        if (far < MOST_VISION) { inCells(ctx, c); ctx.beginPath(); ctx.arc(0, 0, far + SOFT, 0, 2 * Math.PI); ctx.clip(); }
        disc(ctx, l, r);
        ctx.restore();
      }
    }
  };

  const painted = shadesIn(shades);
  if (!painted.length && !zones.length) {                                                         // the map's light everywhere
    main.globalCompositeOperation = "destination-out";
    seen(main, c => c.cells, lights, (c, l) => c.lit?.[l.level]);
    return;
  }
  const reachIn = (c: Circle, level: Light) => (level === base ? c.cells : c.lit?.[level] ?? c.cells);
  Object.assign(scratch, { width: canvas.width, height: canvas.height });
  const tmp = scratch.getContext("2d")!;
  for (const { level, c: region, zone } of regionsOf(base, shades, zones, scale, map)) {
    tmp.setTransform(1, 0, 0, 1, 0, 0);
    tmp.globalCompositeOperation = "source-over";
    tmp.clearRect(0, 0, scratch.width, scratch.height);
    seen(tmp, c => reachIn(c, level), lights.filter(l => (zone === undefined || (l.strength ?? 0) > zone) && brighter(l.level, level)), (c, l) => reachIn(c, l.level));
    tmp.setTransform(1, 0, 0, 1, 0, 0);
    tmp.globalCompositeOperation = "destination-in";                             // only where it's that light
    tmp.drawImage(region, 0, 0);
    main.globalCompositeOperation = "destination-out";
    main.drawImage(scratch, 0, 0);
  }
}

function move() {
  cancelAnimationFrame(frame);
  const to = wanted();
  canvas.hidden = !to;
  if (!to) { shown = new Map(); return; }
  let near = true;
  shown = new Map([...to].map(([id, t]) => {
    const c = shown.get(id);
    if (!c || calm()) return [id, t];
    const next = { ...t, x: c.x + (t.x - c.x) * EASE, y: c.y + (t.y - c.y) * EASE, cells: c.cells + (t.cells - c.cells) * EASE };
    if (Math.hypot(next.x - t.x, next.y - t.y) < 1 && Math.abs(next.cells - t.cells) < 0.02) return [id, t];
    near = false;
    return [id, next];
  }));
  paint();
  if (!near) frame = requestAnimationFrame(move);
}

export function setupSight() {
  canvas = document.createElement("canvas");
  canvas.id = "sightCanvas";
  canvas.hidden = true;
  document.getElementById("fogCanvas")!.after(canvas);
  const size = () => {
    const { map } = table.getState(), scale = Math.min(1, MOST / Math.max(map.w, map.h, 1));
    Object.assign(canvas, { width: Math.ceil(map.w * scale), height: Math.ceil(map.h * scale) });
    Object.assign(canvas.style, { left: `${map.x}px`, top: `${map.y}px`, width: `${map.w}px`, height: `${map.h}px` });
  };
  table.subscribe((s, before) => {
    if (s.mapId !== before.mapId) shown = new Map();
    if (s.map !== before.map) size();
    if (s.eyes !== before.eyes || s.map !== before.map || s.grid !== before.grid || s.walls !== before.walls || s.role !== before.role || s.fogPreview !== before.fogPreview || s.mapId !== before.mapId
      || s.lights !== before.lights || s.drawings !== before.drawings || s.system !== before.system || s.shades !== before.shades || s.light !== before.light || (s.eyes && s.tokens !== before.tokens)) move();
  });
  size();
  move();
}
