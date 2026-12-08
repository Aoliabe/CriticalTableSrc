// shadeCanvas.ts — the twilight and darkness the master painted, tinted, for those who run the table (not while they look as players
// do: then the black of what isn't seen shows it). Soft edges, like the fog.
import { SHADES, seesHidden, type FogMask, type Shade } from "@criticaltable/shared";
import { table } from "../../store/tableStore";

const COLOR: Record<Shade, [number, number, number, number]> = { twilight: [40, 70, 160, 90], dark: [20, 0, 40, 150] };
const K = 4;                       // pixels per cell

const canvases = {} as Record<Shade, HTMLCanvasElement>;
const cells = document.createElement("canvas");

function paint(shade: Shade, m: FogMask | null) {
  const canvas = canvases[shade], { role, fogPreview } = table.getState();
  if (!m || !m.bits.includes(1) || !seesHidden(role) || fogPreview) { canvas.hidden = true; return; }
  Object.assign(cells, { width: m.cols, height: m.rows });
  const small = cells.getContext("2d")!, image = small.createImageData(m.cols, m.rows), [r, g, b, a] = COLOR[shade];
  m.bits.forEach((bit, i) => { if (bit) image.data.set([r, g, b, a], i * 4); });
  small.putImageData(image, 0, 0);
  Object.assign(canvas, { width: m.cols * K, height: m.rows * K });
  Object.assign(canvas.style, { left: `${m.x0}px`, top: `${m.y0}px`, width: `${m.cols * m.cw}px`, height: `${m.rows * m.ch}px` });
  const ctx = canvas.getContext("2d")!;
  ctx.filter = `blur(${K * 0.6}px)`;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cells, 0, 0, m.cols * K, m.rows * K);
  canvas.hidden = false;
}

export function setupShades() {
  let before = document.getElementById("fogCanvas")!;
  for (const shade of SHADES) {
    const c = document.createElement("canvas");
    c.className = "shade-canvas";
    c.hidden = true;
    before.before(c);                                            // under the fog
    canvases[shade] = c;
    before = c;
  }
  const all = () => SHADES.forEach(k => paint(k, table.getState().shades[k]));
  table.subscribe((s, was) => {
    if (s.role !== was.role || s.fogPreview !== was.fogPreview) return all();
    for (const k of SHADES) if (s.shades[k] !== was.shades[k]) paint(k, s.shades[k]);
  });
  all();
}
