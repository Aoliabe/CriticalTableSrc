// The areas players come in by and go out of.
import { describe, expect, it } from "vitest";
import { LIMITS, cleanExits, entranceFrom, exitOfAll } from "@criticaltable/shared";

const area = { x: 0, y: 0, w: 140, h: 70 }, scenes = new Set(["cave"]);

describe("entrance and exits", () => {
  it("an entrance that was a point becomes the cells around it", () => {
    const a = entranceFrom({ x: 105, y: 105 }, { width: 70, height: 70 })!;
    expect([a.w, a.h, a.x + a.w / 2, a.y + a.h / 2]).toEqual([210, 210, 105, 105]);
    expect(entranceFrom(area, { width: 70, height: 70 })).toEqual(area);
    expect(entranceFrom("here", { width: 70, height: 70 })).toBeNull();
  });
  it("exits lead only to scenes there are, each id once, up to the limit", () => {
    expect(cleanExits([{ id: "a", ...area, to: "cave" }, { id: "b", ...area, to: "gone" }, { id: "a", ...area }, { id: "c", x: 1 }], scenes))
      .toEqual([{ id: "a", ...area, to: "cave" }, { id: "b", ...area, to: null }]);
    expect(cleanExits(Array.from({ length: 50 }, (_, i) => ({ id: `e${i}`, ...area })), scenes)).toHaveLength(LIMITS.exits);
    expect(cleanExits("x", scenes)).toEqual([]);
  });
  it("everyone is at an exit only when all are in the same one, and it leads somewhere", () => {
    const a = { id: "a", ...area, to: "cave" }, b = { id: "b", ...area, x: 500, to: null };
    expect(exitOfAll([b, a], [{ x: 35, y: 35 }, { x: 105, y: 35 }])).toBe(a);
    expect(exitOfAll([a, b], [{ x: 35, y: 35 }, { x: 535, y: 35 }])).toBeNull();
    expect(exitOfAll([b], [{ x: 535, y: 35 }])).toBeNull();
    expect(exitOfAll([a], [])).toBeNull();
  });
});
