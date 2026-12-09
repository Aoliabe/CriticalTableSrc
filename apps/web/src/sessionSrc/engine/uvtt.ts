// uvtt.ts — Universal VTT files (.uvtt / .dd2vtt / .df2vtt): a map's image (base64), its grid size, its walls, its doors and its lights.
// Only reading.

export const isUvtt = (file: { name: string }) => /\.(uvtt|dd2vtt|df2vtt)$/i.test(file.name);

const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
const typeOf = (b: Uint8Array): keyof typeof TYPES => (b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : "image/webp");

/** Why a file was refused; the page says it in its own language. */
export class UvttError extends Error {
  constructor(readonly why: "notValid" | "noImage" | "damaged", message: string) { super(message); }
}

type P = { x: number; y: number };
/** A wall or door of the file, in the image's own pixels. `open`: a door that's open (a portal not "closed"). */
export type UvttWall = { a: P; b: P; door?: { open: boolean } };

/** A light of the file: where (the image's pixels), how far (in cells), and how bright (dim ones are twilight). */
export type UvttLight = { at: P; cells: number; level: "normal" | "twilight"; color?: string };
/** A file's color ("ffeccd8b": alpha then red, green, blue; or plain "eccd8b") as "#eccd8b". */
const colorOf = (raw: unknown) => { const m = typeof raw === "string" && /^#?(?:[0-9a-f]{2})?([0-9a-f]{6})$/i.exec(raw.trim()); return m ? `#${m[1]!.toLowerCase()}` : undefined; };

/** Its walls (line_of_sight, objects_line_of_sight) and doors (portals), in the image's pixels; `size`: the image's, in cells. */
function wallsOf(data: any, pixels: number): { walls: UvttWall[]; lights: UvttLight[]; size: P | null } {
  if (!pixels) return { walls: [], lights: [], size: null };
  const origin = point(data.resolution?.map_origin) ?? { x: 0, y: 0 }, size = point(data.resolution?.map_size);
  const px = (q: P): P => ({ x: Math.round((q.x - origin.x) * pixels), y: Math.round((q.y - origin.y) * pixels) });
  const walls: UvttWall[] = [];
  for (const line of [...list(data.line_of_sight), ...list(data.objects_line_of_sight)]) {
    const pts = list(line).map(point).filter((q): q is P => !!q).map(px);
    for (let i = 1; i < pts.length; i++) if (pts[i - 1]!.x !== pts[i]!.x || pts[i - 1]!.y !== pts[i]!.y) walls.push({ a: pts[i - 1]!, b: pts[i]! });
  }
  for (const portal of list(data.portals)) {
    const [a, b] = list(portal?.bounds).map(point);
    if (a && b) walls.push({ a: px(a), b: px(b), door: { open: portal.closed === false } });
  }
  const lights = list(data.lights).flatMap((l): UvttLight[] => {
    const at = point(l?.position), cells = Number(l?.range), bright = Number(l?.intensity ?? 1);
    const color = colorOf(l?.color);
    return at && cells > 0 && Number.isFinite(cells) ? [{ at: px(at), cells, level: bright < 0.5 ? "twilight" : "normal", ...(color ? { color } : {}) }] : [];
  });
  return { walls, lights, size };
}
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const point = (v: any): P | null => (v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y)) ? { x: Number(v.x), y: Number(v.y) } : null);

/** Throws a UvttError, readable for people, when it isn't one. `pixelsPerCell` is 0 when the file doesn't say. */
export function readUvtt(name: string, text: string): { image: File; pixelsPerCell: number; walls: UvttWall[]; lights: UvttLight[]; size: P | null } {
  let data: any;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!data || typeof data !== "object") throw new UvttError("notValid", "That file isn't a valid .uvtt / .dd2vtt map.");
  if (typeof data.image !== "string" || !data.image) throw new UvttError("noImage", "This map file has no image inside.");
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = Uint8Array.from(atob(data.image.replace(/^data:[^,]+,/, "")), c => c.charCodeAt(0)); }
  catch { throw new UvttError("damaged", "The image inside this map file is damaged."); }
  const type = typeOf(bytes), pixels = Number(data.resolution?.pixels_per_grid ?? data.pixels_per_grid ?? 0);
  return {
    image: new File([bytes], `${name.replace(/\.\w+$/, "")}.${TYPES[type]}`, { type }),
    pixelsPerCell: pixels > 0 ? pixels : 0,
    ...wallsOf(data, pixels > 0 ? pixels : 0),
  };
}
