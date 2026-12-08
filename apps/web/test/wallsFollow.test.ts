// Walls drawn on a map go with it: moved, resized, turned and mirrored, they stay on the same spots of its file.
import { describe, expect, it } from "vitest";
import { followPicture, pictureUnder, type Picture, type Wall } from "@criticaltable/shared";

const pic = (id: string, more: Partial<Picture> = {}) => ({ id, x: 0, y: 0, w: 200, h: 100, turn: 0, flipX: false, flipY: false, hidden: false, ...more } as Picture);
const wall = (id: string, ax: number, ay: number, bx: number, by: number, picture?: string): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, ...(picture === undefined ? {} : { picture }) });
const ends = (w: Wall) => [w.a.x, w.a.y, w.b.x, w.b.y];
/** As the page turns a map a quarter turn (store/actions.ts turnPicture): about its middle. */
function turn(p: Picture, clockwise: boolean): Picture {
  if (p.flipX !== p.flipY) clockwise = !clockwise;
  return { ...p, turn: ((p.turn + (clockwise ? 90 : 270)) % 360) as Picture["turn"], w: p.h, h: p.w, x: p.x + (p.w - p.h) / 2, y: p.y + (p.h - p.w) / 2 };
}
/** One change, as the server does it: the walls, and the map laid anew. */
function step(walls: Wall[], pictures: Picture[], change: (p: Picture) => Picture, id = "m") {
  const before = pictures.find(p => p.id === id)!, after = change(before);
  return { walls: followPicture(walls, pictures, before, after), pictures: pictures.map(p => (p === before ? after : p)) };
}

describe("walls on a map", () => {
  const map = pic("m"), on = wall("w", 10, 10, 50, 10, "m");

  it("move and resize with it", () => {
    expect(ends(followPicture([on], [map], map, { ...map, x: 30, y: -20 })[0]!)).toEqual([40, -10, 80, -10]);
    expect(ends(followPicture([on], [map], map, { ...map, w: 400, h: 50 })[0]!)).toEqual([20, 5, 100, 5]);
  });

  it("are mirrored with it", () => {
    expect(ends(followPicture([on], [map], map, { ...map, flipX: true })[0]!)).toEqual([190, 10, 150, 10]);
    expect(ends(followPicture([on], [map], map, { ...map, flipY: true })[0]!)).toEqual([10, 90, 50, 90]);
  });

  it("turn with it the way it's seen to turn, and come back after four turns", () => {
    let s = step([on], [map], p => turn(p, true));
    expect(ends(s.walls[0]!)).toEqual([140, -40, 140, 0]);           // the file's top-left corner is now top-right
    for (let i = 0; i < 3; i++) s = step(s.walls, s.pictures, p => turn(p, true));
    expect(ends(s.walls[0]!)).toEqual(ends(on));
  });

  it("stay put when mirrored, turned and moved and then put back", () => {
    let s = { walls: [on, wall("v", 5, 95, 195, 5, "m")], pictures: [map] };
    s = step(s.walls, s.pictures, p => ({ ...p, flipX: true }));
    s = step(s.walls, s.pictures, p => turn(p, false));
    s = step(s.walls, s.pictures, p => ({ ...p, flipY: true, x: p.x + 33, y: p.y - 7 }));
    // back: the same changes undone, in the reverse order
    s = step(s.walls, s.pictures, p => ({ ...p, flipY: false, x: p.x - 33, y: p.y + 7 }));
    s = step(s.walls, s.pictures, p => turn(p, true));
    s = step(s.walls, s.pictures, p => ({ ...p, flipX: false }));
    expect(s.pictures[0]).toMatchObject({ x: 0, y: 0, w: 200, h: 100, turn: 0 });
    expect(s.walls.map(ends)).toEqual([ends(on), [5, 95, 195, 5]]);
  });

  it("leave the walls of other maps and of none where they are", () => {
    const other = pic("o", { x: 300 }), walls = [wall("x", 310, 10, 350, 10, "o"), wall("y", 600, 600, 700, 600, "")];
    expect(followPicture(walls, [map, other], map, { ...map, x: 50 })).toBe(walls);
  });

  it("from before walls knew their map get the one on top under them, then go with it", () => {
    const top = pic("t", { x: 100 }), old = [wall("a", 110, 10, 150, 10), wall("b", 10, 10, 50, 10), wall("c", 900, 900, 950, 900)];
    const moved = followPicture(old, [map, top], map, { ...map, y: 100 });
    expect(moved.map(w => [w.picture, ...ends(w)])).toEqual([["t", 110, 10, 150, 10], ["m", 10, 110, 50, 110], ["", 900, 900, 950, 900]]);
  });

  it("are the same list when nothing changes, and wait while a map has no size yet", () => {
    const walls = [on];
    expect(followPicture(walls, [map], map, { ...map, name: "Cave" })).toBe(walls);
    const unsized = pic("m", { w: 0, h: 0 });
    expect(followPicture([wall("z", 1, 1, 2, 2)], [unsized], unsized, { ...unsized, x: 9 })[0]!.picture).toBeUndefined();
  });
});

describe("a new wall", () => {
  it("is on the map on top under its middle, on none, or not decided while a map has no size", () => {
    expect(pictureUnder([pic("m"), pic("t", { x: 100 })], wall("", 90, 10, 130, 10))).toBe("t");
    expect(pictureUnder([pic("m")], wall("", 300, 300, 400, 300))).toBe("");
    expect(pictureUnder([pic("m", { w: 0 })], wall("", 1, 1, 2, 2))).toBeUndefined();
  });
});
