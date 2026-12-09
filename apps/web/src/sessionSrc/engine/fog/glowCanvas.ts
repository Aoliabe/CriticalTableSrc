// glowCanvas.ts — the glow of lights that have a color (the master's, and those tokens carry through effects): brightest in the middle,
// fading to nothing at its reach, and not past a wall that stops sight. Everyone sees it; the fog and the black of what isn't seen lie
// over it, so a player sees only the glow in what their characters see. Color-blended over the maps (#glowCanvas in session.css): the map takes the glow's hue and keeps its own light and detail, so a dark red shows as well as a yellow.
import { carriedLights, cleanGrid, lightCells, roundCell, sightStoppedBy, visibilityPolygon, type MapLight } from "@criticaltable/shared";
import { table } from "../../store/tableStore";

const MOST = 1400;                 // pixels on its longer side; it's stretched over the map
const STRONG = 0.65;               // the glow's strength in its middle
const WHOLE = 0.3;                 // a light of the whole scene: an even tint

let canvas: HTMLCanvasElement;

const rgba = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

function paint() {
  const { map, grid, tokens, system, walls: all } = table.getState();
  const lights: MapLight[] = [...table.getState().lights, ...carriedLights(Object.values(tokens), system.effects ?? [], grid)].filter(l => l.color);
  canvas.hidden = !lights.length || !map.w;
  if (canvas.hidden) return;
  const scale = Math.min(1, MOST / Math.max(map.w, map.h)), per = cleanGrid(grid).perCell, { x: w, y: h } = roundCell(grid), walls = sightStoppedBy(all);
  Object.assign(canvas, { width: Math.ceil(map.w * scale), height: Math.ceil(map.h * scale) });
  Object.assign(canvas.style, { left: `${map.x}px`, top: `${map.y}px`, width: `${map.w}px`, height: `${map.h}px` });
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "lighter";                                       // two glows add up
  for (const l of lights) {
    const color = l.color!, cells = lightCells(l, per);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, -map.x * scale, -map.y * scale);
    if (walls.length) {
      const p = visibilityPolygon({ x: Math.round(l.x), y: Math.round(l.y) }, walls, map);
      ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.clip();
    }
    if (!Number.isFinite(cells)) {
      ctx.fillStyle = rgba(color, WHOLE);
      ctx.fillRect(map.x, map.y, map.w, map.h);
    } else if (cells > 0) {
      // in cells around the light, so a grid with wide cells makes an oval as the light's reach does
      ctx.transform(w, 0, 0, h, l.x, l.y);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, cells);
      g.addColorStop(0, rgba(color, STRONG));
      g.addColorStop(0.45, rgba(color, STRONG * 0.55));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, cells, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
  }
}

export function setupGlow() {
  canvas = document.createElement("canvas");
  canvas.id = "glowCanvas";
  canvas.hidden = true;
  document.getElementById("fogCanvas")!.before(canvas);
  let frame = 0;
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(paint); };
  table.subscribe((s, was) => {
    if (s.lights !== was.lights || s.map !== was.map || s.grid !== was.grid || s.walls !== was.walls || s.mapId !== was.mapId
      || s.system !== was.system || (s.tokens !== was.tokens && s.system.effects?.some(e => e.light?.color))) later();
  });
  paint();
}
