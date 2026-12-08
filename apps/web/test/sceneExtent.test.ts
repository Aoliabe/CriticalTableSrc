// The scene's extent: what its maps cover, from a corner that never passes 0, 0.
import { describe, expect, it } from "vitest";
import { extentOf, type Picture } from "@criticaltable/shared";

const pic = (x: number, y: number, w: number, h: number) => ({ id: `${x} ${y}`, x, y, w, h } as unknown as Picture);

describe("extentOf", () => {
  it("starts at 0, 0 for maps right of and below it", () => {
    expect(extentOf([pic(0, 0, 640, 480), pic(640, 0, 640, 480)])).toEqual({ x: 0, y: 0, w: 1280, h: 480 });
  });
  it("reaches maps left of and above 0, 0", () => {
    expect(extentOf([pic(0, 0, 640, 480), pic(-640, -100, 640, 480)])).toEqual({ x: -640, y: -100, w: 1280, h: 580 });
  });
  it("is empty without sized maps", () => {
    expect(extentOf([])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    expect(extentOf([pic(-50, -50, 0, 0)])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});
