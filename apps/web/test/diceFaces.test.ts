// Painted dice sheets depend on this order: a change here moves every painted face. Change only on purpose.
import { describe, expect, it } from "vitest";
import { DIE_KINDS, faceLayout } from "../src/sessionSrc/dice3d/shapes";

const short = (kind: (typeof DIE_KINDS)[number]) => faceLayout(kind).map((f) => {
  const n = f.neighbours.map((c) => faceLayout(kind)[c].label).join(",");
  return `${f.label}${f.cornerLabels ? `(${f.cornerLabels.join(",")})` : ""}:${n}`;
});

describe("face layout", () => {
  it("puts cells in reading order", () => {
    expect(faceLayout("d6").map((f) => f.label)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(faceLayout("d10").map((f) => f.label)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]);
    expect(faceLayout("d100").map((f) => f.label).at(-1)).toBe("00");
    expect(faceLayout("d20").map((f) => f.label)).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
    expect(faceLayout("d4").map((f) => f.label)).toEqual(["1", "2", "3", "4"]);
  });

  it("knows every edge's neighbour, both ways", () => {
    for (const kind of DIE_KINDS) for (const f of faceLayout(kind)) {
      expect(f.neighbours).toHaveLength(f.corners.length);
      for (const c of f.neighbours) expect(faceLayout(kind)[c].neighbours).toContain(f.cell);
    }
  });

  it("keeps corners inside the cell", () => {
    for (const kind of DIE_KINDS) for (const f of faceLayout(kind)) for (const [x, y] of f.corners) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(1);
    }
  });

  it("stays the same (labels, d4 corners, neighbours from the up corner round)", () => {
    expect(Object.fromEntries(DIE_KINDS.map((k) => [k, short(k)]))).toMatchSnapshot();
  });
});
