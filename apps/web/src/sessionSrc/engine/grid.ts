// grid.ts — the grid, drawn over the whole scene (every map in it) whenever it or the scene changes.
import { table } from "../store/tableStore";
import { drawGrid } from "./gridLines";

function draw() {
  const canvas = document.getElementById("gridCanvas") as HTMLCanvasElement;
  const { grid, map } = table.getState();
  if (!map.w || !map.h) { canvas.width = canvas.height = 0; return; }    // no map yet: nothing to line up with
  // the canvas starts where the lines repeat, at or before the scene's corner, so they stay where they were drawn from 0, 0
  const hex = grid.type === "hex", across = hex ? 1.5 * grid.width : grid.width, down = hex ? Math.sqrt(3) * grid.height / 2 : grid.height;
  const ox = Math.floor(map.x / across) * across, oy = Math.floor(map.y / down) * down;
  const w = Math.ceil(map.x + map.w - ox), h = Math.ceil(map.y + map.h - oy);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.style.left = `${ox}px`;
  canvas.style.top = `${oy}px`;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = grid.alpha;
  ctx.strokeStyle = grid.color;
  ctx.lineWidth = Math.max(1, Math.round(Math.min(grid.width, grid.height) / 70));
  drawGrid(ctx, grid.type, grid.width, grid.height, grid.show, w, h, grid.xOffset - ox, grid.yOffset - oy);
  ctx.restore();
}

export function setupGrid() {
  table.subscribe((s, before) => { if (s.grid !== before.grid || s.map !== before.map) draw(); });
}
