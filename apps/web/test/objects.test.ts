// Objects (roofs, treetops): pictures under or over the tokens, see-through around them, and never holding walls.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, cleanPicturePatch, patched, pictureUnder, type Picture } from "@criticaltable/shared";
import { circleOf, fades, maskOf } from "../src/sessionSrc/engine/seeThrough";

const pic = (id: string, more: Partial<Picture> = {}) => ({ id, x: 0, y: 0, w: 200, h: 100, turn: 0, flipX: false, flipY: false, hidden: false, ...more } as Picture);

describe("objects", () => {
  it("take a layer and see-through, and go back to being maps", () => {
    expect(cleanPicturePatch({ layer: "above", seeThrough: false })).toEqual({ layer: "above", seeThrough: false });
    expect(cleanPicturePatch({ layer: "roof" })).toEqual({});
    const roof = patched(pic("r"), { layer: "above" });
    expect(roof.layer).toBe("above");
    expect("layer" in patched(roof, { layer: null })).toBe(false);
  });

  it("don't take walls: a wall drawn over a roof goes on the map under it", () => {
    const map = pic("m", { w: 400, h: 400 }), roof = pic("r", { layer: "above" });
    expect(pictureUnder([map, roof], { a: { x: 10, y: 10 }, b: { x: 50, y: 10 } })).toBe("m");
  });

  it("fade around tokens: a circle as wide as the token and a quarter square more, at 35%", () => {
    const c = circleOf(DEFAULT_GRID, { x: 70, y: 0, size: 1 });           // one square of 70 px
    expect(c).toEqual({ x: 105, y: 35, r: 52.5 });
    const mask = maskOf({ x: 50, y: 0, w: 200, h: 100 }, [c, { x: 900, y: 900, r: 50 }]);   // the far one doesn't touch it
    expect(mask).toBe("radial-gradient(circle 52.5px at 55px 35px, rgba(0,0,0,0.35) 0, rgba(0,0,0,0.35) 35px, #000 52.5px)");
    expect(maskOf({ x: 0, y: 0, w: 10, h: 10 }, [])).toBe("");
    expect(fades({ layer: "above" })).toBe(true);
    expect(fades({ layer: "above", seeThrough: false })).toBe(false);
    expect(fades({ layer: "below" })).toBe(false);
  });
});
