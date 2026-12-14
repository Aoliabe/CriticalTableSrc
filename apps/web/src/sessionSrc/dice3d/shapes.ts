// 3D dice shapes, built in code: no model or texture files (nothing to license). Each die gets a three.js geometry with
// one texture atlas (numbers drawn on a canvas), a cannon-es convex shape for physics, and a way to read the top value.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import type { SkinGlass } from "@criticaltable/shared";

export type DieKind = "d4" | "d6" | "d8" | "d10" | "d100" | "d12" | "d20";
export const DIE_KINDS: DieKind[] = ["d4", "d6", "d8", "d10", "d100", "d12", "d20"];

/** skin: a picture that is each face (no body color under it), skinAlpha its opacity (0–1); skinId keeps the cache apart */
export interface DieTheme { body: string; ink: string; edge: string; skin?: CanvasImageSource; skinAlpha?: number; skinId?: string; glass?: SkinGlass | null; font?: string | null; inkAlpha?: number }
export const DEFAULT_THEME: DieTheme = { body: "#7a1426", ink: "#f4e7c6", edge: "#4a0a16" };

type V = [number, number, number];
interface Solid { verts: V[]; faces: number[][] }

export interface DieDef {
  kind: DieKind;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  shape: CANNON.ConvexPolyhedron;
  /** the value showing on top (y up) for a die turned by `q` */
  readTop(q: THREE.Quaternion): number;
  /** which face (d4: corner) is on top */
  topIndex(q: THREE.Quaternion): number;
  /** the face (d4: corner) that reads `value` (d10: 1–10, d100: 0–90), or -1 */
  indexOf(value: number): number;
  /** a turn of the die onto itself (same shape) taking face `want` to where face `landed` is */
  turn(landed: number, want: number): THREE.Quaternion;
}

const PHI = (1 + Math.sqrt(5)) / 2;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const centroid = (ps: V[]): V => scale(ps.reduce<V>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]), 1 / ps.length);

/** triangles whose three sides all have the solid's edge length (tetra, octa, icosa) */
function triangles(verts: V[]): number[][] {
  let edge = Infinity;
  for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) edge = Math.min(edge, len(sub(verts[i], verts[j])));
  const near = (i: number, j: number) => Math.abs(len(sub(verts[i], verts[j])) - edge) < 1e-6;
  const out: number[][] = [];
  for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) for (let k = j + 1; k < verts.length; k++)
    if (near(i, j) && near(j, k) && near(i, k)) out.push([i, j, k]);
  return out;
}

/** faces counter-clockwise seen from outside (what cannon-es needs) */
function orient(s: Solid): Solid {
  const faces = s.faces.map((f) => {
    const p = f.map((i) => s.verts[i]);
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    return dot(n, centroid(p)) < 0 ? [...f].reverse() : f;
  });
  return { verts: s.verts, faces };
}

function tetra(): Solid {
  const verts: V[] = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];
  return { verts, faces: triangles(verts) };
}
function cube(): Solid {
  const verts: V[] = [];
  for (let i = 0; i < 8; i++) verts.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
  return { verts, faces: [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]] };
}
function octa(): Solid {
  const verts: V[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  return { verts, faces: triangles(verts) };
}
function icosa(): Solid {
  const verts: V[] = [];
  for (const a of [-1, 1]) for (const b of [-PHI, PHI]) verts.push([0, a, b], [a, b, 0], [b, 0, a]);
  return { verts, faces: triangles(verts) };
}
/** the dodecahedron is the icosahedron's dual: a vertex per icosa face, a face per icosa vertex */
function dodeca(): Solid {
  const ico = orient(icosa());
  const verts = ico.faces.map((f) => centroid(f.map((i) => ico.verts[i])));
  const faces = ico.verts.map((v, vi) => {
    const around = ico.faces.map((f, fi) => (f.includes(vi) ? fi : -1)).filter((fi) => fi >= 0);
    const n = unit(v);
    const ref = unit(sub(verts[around[0]], v));
    const side = cross(n, ref);
    return around.sort((a, b) => {
      const da = sub(verts[a], v), db = sub(verts[b], v);
      return Math.atan2(dot(da, side), dot(da, ref)) - Math.atan2(dot(db, side), dot(db, ref));
    });
  });
  return { verts, faces };
}
/** pentagonal trapezohedron: two apexes, a zig-zag ring of 10; e and h chosen so the kites are flat */
function trapezo(): Solid {
  const e = 0.105, c36 = Math.cos(Math.PI / 5);
  const h = (e * (1 + c36)) / (1 - c36);
  const verts: V[] = [[0, h, 0], [0, -h, 0]];
  for (let k = 0; k < 10; k++) verts.push([Math.cos((k * Math.PI) / 5), k % 2 ? -e : e, Math.sin((k * Math.PI) / 5)]);
  const r = (k: number) => 2 + (k % 10);
  const faces: number[][] = [];
  for (let k = 0; k < 5; k++) {
    faces.push([0, r(2 * k), r(2 * k + 1), r(2 * k + 2)]);
    faces.push([1, r(2 * k + 1), r(2 * k + 2), r(2 * k + 3)]);
  }
  return { verts, faces };
}

const SOLID: Record<DieKind, () => Solid> = { d4: tetra, d6: cube, d8: octa, d10: trapezo, d100: trapezo, d12: dodeca, d20: icosa };
/** circumradius in world units: shapes with few faces look small, so they get a bit more */
const SIZE: Record<DieKind, number> = { d4: 1.15, d6: 0.95, d8: 1.0, d10: 1.0, d100: 1.0, d12: 1.0, d20: 1.05 };
/** number height as a share of an atlas cell */
const TEXT: Record<DieKind, number> = { d4: 0.17, d6: 0.42, d8: 0.3, d10: 0.26, d100: 0.22, d12: 0.36, d20: 0.27 };

/** lowest values on one face, the highest on its opposite (opposite faces sum to n+1, d10 to 9) */
function faceValues(normals: V[]): number[] {
  const values = new Array<number>(normals.length).fill(-1);
  let low = 0, high = normals.length - 1;
  normals.forEach((n, i) => {
    if (values[i] >= 0) return;
    const opp = normals.findIndex((m, j) => j !== i && values[j] < 0 && dot(n, m) < -0.999);
    values[i] = low++;
    if (opp >= 0) values[opp] = high--;
  });
  return values;
}

function label(kind: DieKind, v: number): string {
  if (kind === "d100") return v === 0 ? "00" : String(v * 10);
  if (kind === "d10") return String(v);
  return String(v + 1);
}

/** one face as it is painted: in a square cell, "up" pointing at its first corner */
export interface FaceLayout {
  /** the face's place in the solid's face list */
  face: number;
  /** its cell, counted from 0: faces in order of what they read (d4: the corner not on the face; d10 1…10, 0 last;
   *  d100 10…90, 00 last) */
  cell: number;
  /** what the face reads (d4: the corner not on it) */
  label: string;
  /** corners in the cell, 0–1 (x right, y down), going round the face */
  corners: [number, number][];
  /** d4: the number at each corner (same order as corners) */
  cornerLabels?: string[];
  /** for the edge from corner k to corner k+1: the cell of the face across it */
  neighbours: number[];
}

/** how far a face reaches in its cell: corners at 0.5 ± 0.48 */
const REACH = 0.48;

interface Built { verts: V[]; faces: number[][]; normals: V[]; values: number[]; layout: FaceLayout[] }
const built = new Map<DieKind, Built>();

/** the die's corners, faces and values, and each face's cell (pure geometry: no canvas) */
function build(kind: DieKind): Built {
  const hit = built.get(kind);
  if (hit) return hit;
  const raw = orient(SOLID[kind]());
  const maxR = Math.max(...raw.verts.map(len));
  const verts = raw.verts.map((v) => scale(v, SIZE[kind] / maxR));
  const faces = raw.faces;
  const normals = faces.map((f) => { const p = f.map((i) => verts[i]); return unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))); });
  const values = faceValues(normals);
  // d4: the corner missing from the face; d10/d100: value 0 last
  const missing = (fi: number) => verts.findIndex((_, vi) => !faces[fi].includes(vi));
  const rank = (fi: number) => kind === "d4" ? missing(fi) : (kind === "d10" || kind === "d100") && values[fi] === 0 ? 10 : values[fi];
  const order = faces.map((_, fi) => fi).sort((a, b) => rank(a) - rank(b));
  const cellOf = new Array<number>(faces.length);
  order.forEach((fi, cell) => { cellOf[fi] = cell; });
  const layout = order.map((fi, cell): FaceLayout => {
    const f = faces[fi], p = f.map((i) => verts[i]);
    const c = centroid(p), n = normals[fi];
    const toFirst = sub(p[0], c);
    const up = unit(sub(toFirst, scale(n, dot(toFirst, n))));
    const right = cross(up, n);
    const r = Math.max(...p.map((q) => len(sub(q, c))));
    const corners = p.map((q): [number, number] => { const d = sub(q, c); return [0.5 + (dot(d, right) / r) * REACH, 0.5 - (dot(d, up) / r) * REACH]; });
    const neighbours = f.map((a, k) => {
      const b = f[(k + 1) % f.length];
      return cellOf[faces.findIndex((g, gi) => gi !== fi && g.includes(a) && g.includes(b))];
    });
    return {
      face: fi, cell, corners, neighbours,
      label: kind === "d4" ? String(missing(fi) + 1) : label(kind, values[fi]),
      ...(kind === "d4" ? { cornerLabels: f.map((vi) => String(vi + 1)) } : {}),
    };
  });
  const out = { verts, faces, normals, values, layout };
  built.set(kind, out);
  return out;
}

/** each face of the die in cell order: where it sits in a painted sheet, its corners and its neighbours */
export function faceLayout(kind: DieKind): FaceLayout[] { return build(kind).layout; }

const CELL = 192;
const cache = new Map<string, DieDef>();

export function dieDef(kind: DieKind, theme: DieTheme = DEFAULT_THEME): DieDef {
  const key = `${kind}|${theme.body}|${theme.ink}|${theme.edge}|${theme.skinId ?? ""}|${theme.skinAlpha ?? 1}|${theme.font ?? ""}|${theme.inkAlpha ?? 1}|${theme.glass ? JSON.stringify(theme.glass) : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { verts, faces, normals, values, layout } = build(kind);
  const ambiguous = (s: string) => (s === "6" || s === "9") && kind !== "d6" && kind !== "d8" && kind !== "d4";

  const cols = Math.ceil(Math.sqrt(faces.length)), rows = Math.ceil(faces.length / cols);
  const canvas = document.createElement("canvas");
  canvas.width = cols * CELL; canvas.height = rows * CELL;
  const g = canvas.getContext("2d")!;
  // a skin is the face itself: no color under it, so its own transparency (and opacity) shows through the die
  if (!theme.skin) { g.fillStyle = theme.body; g.fillRect(0, 0, canvas.width, canvas.height); }
  g.textAlign = "center"; g.textBaseline = "middle";

  const pos: number[] = [], uv: number[] = [];
  layout.forEach(({ face: fi, cell, corners }) => {
    const f = faces[fi];
    const p = f.map((i) => verts[i]);
    const col = cell % cols, row = Math.floor(cell / cols);
    // corner positions in canvas pixels
    const px = corners.map(([x, y]) => [(col + x) * CELL, (row + y) * CELL] as const);
    g.beginPath(); px.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    // soft rounded-edge look: a light band fading inward, then a thin dark rim
    g.save(); g.clip();
    if (theme.skin) { g.globalAlpha = theme.skinAlpha ?? 1; g.drawImage(theme.skin, col * CELL, row * CELL, CELL, CELL); g.globalAlpha = 1; }
    for (let k = 6; k >= 1; k--) { g.strokeStyle = `rgba(255,255,255,${0.05})`; g.lineWidth = CELL * 0.022 * k; g.stroke(); }
    g.restore();
    g.strokeStyle = theme.edge; g.lineWidth = CELL * 0.015; g.stroke();

    g.fillStyle = theme.ink; g.strokeStyle = theme.ink;
    if (theme.skin) { g.shadowColor = "rgba(0,0,0,0.85)"; g.shadowBlur = CELL * 0.04; }
    g.globalAlpha = theme.inkAlpha ?? 1;
    const BASE = `system-ui, "Segoe UI", Arial, sans-serif`;
    const font = (h: number, family = BASE) => `700 ${Math.round(h * CELL)}px ${family}`;
    // another font: fit s in the box the default font takes (each font is wider, taller or set lower), centered on its ink
    const write = (s: string, h: number, x: number, y: number) => {
      if (!theme.font) { g.font = font(h); g.fillText(s, x, y); return g.measureText(s).width; }
      g.font = font(h); const want = g.measureText(s), wantH = want.actualBoundingBoxAscent + want.actualBoundingBoxDescent;
      g.font = font(h, `"${theme.font}", ${BASE}`); let m = g.measureText(s);
      const k = Math.min(1.15 * want.width / (m.width || 1), 1.1 * wantH / ((m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 1));
      g.font = font(h * k, `"${theme.font}", ${BASE}`); m = g.measureText(s);
      g.textBaseline = "alphabetic";
      g.fillText(s, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      g.textBaseline = "middle";
      return m.width;
    };
    const cx = col * CELL + CELL / 2, cy = row * CELL + CELL / 2;
    if (kind === "d4") {
      // a d4 is read at the top corner: each face shows its three corners' numbers, pointing at them
      f.forEach((vi, k) => {
        const [x, y] = px[k];
        const tx = cx + (x - cx) * 0.52, ty = cy + (y - cy) * 0.52;
        g.save(); g.translate(tx, ty); g.rotate(Math.atan2(x - cx, -(y - cy))); write(String(vi + 1), TEXT.d4, 0, 0); g.restore();
      });
    } else {
      const s = label(kind, values[fi]);
      const w = write(s, TEXT[kind], cx, cy);
      if (ambiguous(s)) {
        const y = cy + TEXT[kind] * CELL * 0.55;
        g.lineWidth = CELL * 0.025; g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx + w / 2, y); g.stroke();
      }
    }
    g.shadowColor = "transparent"; g.shadowBlur = 0; g.globalAlpha = 1;
    const uvOf = (k: number) => [px[k][0] / canvas.width, 1 - px[k][1] / canvas.height];
    for (let k = 1; k + 1 < f.length; k++) for (const j of [0, k, k + 1]) { pos.push(...p[j]); uv.push(...uvOf(j)); }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = theme.skin && theme.glass ? glassOf(canvas, map, theme.glass, SIZE[kind])
    : new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.05, transparent: !!theme.skin, side: theme.skin ? THREE.DoubleSide : THREE.FrontSide });

  const shape = new CANNON.ConvexPolyhedron({ vertices: verts.map((v) => new CANNON.Vec3(...v)), faces: faces.map((f) => [...f]) });

  // what can end up on top: a face (its normal) or, for a d4, a corner; and the value each one reads
  const points = (kind === "d4" ? verts.map(unit) : normals).map((v) => new THREE.Vector3(...v));
  const valueAt = (i: number) => kind === "d4" ? i + 1 : kind === "d10" ? (values[i] === 0 ? 10 : values[i]) : kind === "d100" ? values[i] * 10 : values[i] + 1;
  const corners = verts.map((v) => new THREE.Vector3(...v));
  const tmp = new THREE.Vector3();
  const topIndex = (q: THREE.Quaternion) => {
    let best = -Infinity, at = 0;
    points.forEach((p, i) => { const y = tmp.copy(p).applyQuaternion(q).y; if (y > best) { best = y; at = i; } });
    return at;
  };
  /** a frame with `n` as one axis and the direction to corner `c` (flattened across n) as another */
  const frame = (n: THREE.Vector3, c: THREE.Vector3) => {
    const x = c.clone().sub(n.clone().multiplyScalar(c.dot(n))).normalize();
    const z = new THREE.Vector3().crossVectors(x, n);
    return new THREE.Matrix4().makeBasis(x, n, z);
  };
  const cornersOf = (i: number) => kind === "d4" ? corners.filter((_, j) => j !== i) : faces[i].map((j) => corners[j]);
  /** a turn of the die onto itself that brings point `want` to where point `landed` is */
  const turn = (landed: number, want: number) => {
    const from = frame(points[want], cornersOf(want)[0]);
    const inv = from.clone().invert();
    for (const c of cornersOf(landed)) {
      const m = frame(points[landed], c).multiply(inv);
      const fits = corners.every((v) => { const w = v.clone().applyMatrix4(m); return corners.some((u) => u.distanceToSquared(w) < 1e-6); });
      if (fits) return new THREE.Quaternion().setFromRotationMatrix(m);
    }
    return new THREE.Quaternion();
  };
  const indexOf = (value: number) => points.findIndex((_, i) => valueAt(i) === value);

  const readTop = (q: THREE.Quaternion) => valueAt(topIndex(q));
  const def: DieDef = { kind, geometry, material, shape, readTop, topIndex, indexOf, turn };
  cache.set(key, def);
  return def;
}

/** A glass die: where the faces are see-through (alpha below 1) light passes, bent and tinted; the rest shows the picture.
 *  three.js's physical material does it: transmission (refraction of what's behind, the stage's snapshot of the table),
 *  attenuation (tint growing with thickness), roughness (frost: a cheap blur of what's behind), dispersion (color fringes). */
function glassOf(canvas: HTMLCanvasElement, map: THREE.CanvasTexture, gl: SkinGlass, size: number) {
  const g = canvas.getContext("2d")!, img = g.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const clear = 255 - d[i + 3]; d[i] = d[i + 1] = d[i + 2] = clear; d[i + 3] = 255; }
  const mask = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  mask.getContext("2d")!.putImageData(img, 0, 0);
  // the see-through parts take the tint as their color; the picture stays over it
  g.globalCompositeOperation = "destination-over"; g.fillStyle = gl.tint; g.fillRect(0, 0, canvas.width, canvas.height); g.globalCompositeOperation = "source-over";
  map.needsUpdate = true;
  // see-through: the clear parts fade, so the live screen (token text, bars) shows behind the bent map
  let alphaMap: THREE.CanvasTexture | null = null;
  if (gl.see > 0) {
    const a = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }), ai = new ImageData(canvas.width, canvas.height), k = gl.see / 100;
    for (let i = 0; i < d.length; i += 4) { const v = 255 - k * d[i]!; ai.data[i] = ai.data[i + 1] = ai.data[i + 2] = v; ai.data[i + 3] = 255; }
    a.getContext("2d")!.putImageData(ai, 0, 0);
    alphaMap = new THREE.CanvasTexture(a);
  }
  const thick = gl.thick / 100;
  return new THREE.MeshPhysicalMaterial({
    map, transmissionMap: new THREE.CanvasTexture(mask), transmission: gl.refract / 100, ior: gl.ior / 100, thickness: size * 1.2,
    attenuationColor: new THREE.Color(gl.tint), attenuationDistance: thick > 0 ? size * (0.3 + 6 * (1 - thick) ** 2) : Infinity,
    roughness: 0.04 + 0.6 * (gl.frost / 100), metalness: 0, dispersion: gl.fringe / 10, specularIntensity: 1, clearcoat: 0.6, clearcoatRoughness: 0.1,
    transparent: !!alphaMap, alphaMap, depthWrite: !alphaMap,
    emissive: new THREE.Color(gl.glowColor), emissiveIntensity: 1.5 * (gl.glow / 100), emissiveMap: gl.glow ? new THREE.CanvasTexture(mask) : null,
  });
}
