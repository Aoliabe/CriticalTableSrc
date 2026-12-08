// fogCanvas.ts — the fog of war as it's seen: black for players, see-through for those who run the table (unless they look as
// players do). The mask's cells are drawn a few times bigger and blurred a little, so its edges are soft and round; it fades as
// it changes.
import { seesHidden, type FogMask } from "@criticaltable/shared";
import { table } from "../../store/tableStore";

const FADE_MS = 350;
const PAD = 3;                     // cells around it, like its edge: the blur ends beyond the map

let canvas: HTMLCanvasElement;
const cells = document.createElement("canvas");
/** Pixels per cell. */
const fine = (m: FogMask) => (Math.max(m.cols, m.rows) > 260 ? 2 : 4);
/** What's shown, cell by cell (0 to 255), and the mask it goes to. */
let shown: Uint8ClampedArray | null = null;
let mask: FogMask | null = null;
let frame = 0;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const sameShape = (a: FogMask, b: FogMask) => a.cols === b.cols && a.rows === b.rows && a.x0 === b.x0 && a.y0 === b.y0 && a.cw === b.cw && a.ch === b.ch;

function paint() {
  if (!mask || !shown) { canvas.hidden = true; return; }
  const { cols, rows } = mask, w = cols + 2 * PAD, h = rows + 2 * PAD, k = fine(mask);
  const small = cells.getContext("2d")!, image = small.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const row = Math.min(rows - 1, Math.max(0, y - PAD)) * cols;
    for (let x = 0; x < w; x++) image.data[(y * w + x) * 4 + 3] = shown[row + Math.min(cols - 1, Math.max(0, x - PAD))]!;      // black, as opaque as the fog is there
  }
  small.putImageData(image, 0, 0);
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.filter = `blur(${k * 0.7}px)`;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cells, 0, 0, w * k, h * k);
  canvas.hidden = false;
}

/** Towards the mask, a little more on every frame. */
function fade(from: Uint8ClampedArray, began: number) {
  cancelAnimationFrame(frame);
  const step = (now: number) => {
    if (!mask || !shown) return;
    const k = Math.min(1, (now - began) / FADE_MS);
    for (let i = 0; i < shown.length; i++) { const to = mask.bits[i]! * 255; shown[i] = from[i]! + (to - from[i]!) * k; }
    paint();
    if (k < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

function show(next: FogMask | null, at: boolean) {
  const before = mask;
  mask = next;
  if (!next) {
    cancelAnimationFrame(frame);
    shown = null;
    return paint();
  }
  if (!before || !shown || !sameShape(before, next)) {
    shown = Uint8ClampedArray.from(next.bits, b => b * 255);
    const { x0, y0, cw, ch } = next, w = next.cols + 2 * PAD, h = next.rows + 2 * PAD, k = fine(next);
    Object.assign(cells, { width: w, height: h });
    Object.assign(canvas, { width: w * k, height: h * k });
    Object.assign(canvas.style, { left: `${x0 - PAD * cw}px`, top: `${y0 - PAD * ch}px`, width: `${w * cw}px`, height: `${h * ch}px` });
    return paint();
  }
  if (at) {                                                       // whoever draws it sees it at once
    cancelAnimationFrame(frame);
    shown = Uint8ClampedArray.from(next.bits, b => b * 255);
    return paint();
  }
  fade(shown.slice(), performance.now());
}

export function setupFog() {
  canvas = document.createElement("canvas");
  canvas.id = "fogCanvas";
  canvas.hidden = true;
  document.getElementById("gridCanvas")!.after(canvas);
  const look = () => {
    const { role, fogPreview } = table.getState();
    canvas.classList.toggle("see-through", seesHidden(role) && !fogPreview);
  };
  table.subscribe((s, before) => {
    if (s.role !== before.role || s.fogPreview !== before.fogPreview) look();
    if (s.fog !== before.fog || s.mapId !== before.mapId) {
      // another map's is there at once, before its picture
      if (s.mapId !== before.mapId) { cancelAnimationFrame(frame); mask = null; shown = null; }
      show(s.fog, calm() || seesHidden(s.role));
    }
  });
  look();
  show(table.getState().fog, true);
}
