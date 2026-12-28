// Monsters of a bestiary onto the table: their names, those already there, and where they go.
import { describe, expect, it } from "vitest";
import { DEFAULT_GRID, type Character, type Grid, type Monster } from "@criticaltable/shared";
import { baseName, freeSpots, monstersHere, monstersOf, namesFor, repeated, sizeOf, type Opened } from "../src/sessionSrc/panels/bestiary/placing";

const monster = (name: string, more: Partial<Monster> = {}) => ({ name, keywords: [], sheet: {}, ...more }) as unknown as Monster;

describe("names", () => {
  it("one alone keeps its name; several are numbered", () => {
    expect(namesFor("Goblin", 1, ["Orc"])).toEqual(["Goblin"]);
    expect(namesFor("Goblin", 3, [])).toEqual(["Goblin 1", "Goblin 2", "Goblin 3"]);
  });
  it("go on from those there, whatever their case", () => {
    expect(namesFor("Goblin", 2, ["goblin", "Goblin Boss"])).toEqual(["Goblin 2", "Goblin 3"]);
    expect(namesFor("Goblin", 1, ["Goblin 4", "Goblin 2"])).toEqual(["Goblin 5"]);
  });
  it("lose their number to find what they are", () => expect([baseName("Goblin 12"), baseName(" Goblin Boss ")]).toEqual(["goblin", "goblin boss"]));
});

describe("monsters here", () => {
  const opened = (link: string, ...monsters: Monster[]) => ({ from: { link }, file: { monsters } }) as unknown as Opened;
  const all = monstersOf([opened("a", monster("Goblin"), monster("Orc", { id: "orc" }))]);
  it("by the token's name, or by the sheet it brought", () => {
    const renamed = { id: 7, files: [{ part: "Orc" }] } as unknown as Character;
    expect([...monstersHere(all, [{ name: "Goblin 2" }, { name: "Bruna" }, { name: "The brute", character: 7 }], [renamed])]).toEqual(["a Goblin", "a Orc"]);
  });
  it("one with the same name in another file is another monster, and is told apart", () => {
    const two = monstersOf([opened("a", monster("Goblin"), monster("Orc")), opened("b", monster("goblin"))]);
    expect(two.map(m => m.key)).toEqual(["a Goblin", "a Orc", "b goblin"]);
    expect([...repeated(two)]).toEqual(["goblin"]);
    expect([...monstersHere(two, [{ name: "Goblin" }], [])]).toEqual(["a Goblin", "b goblin"]);
  });
});

describe("sizes", () => {
  it("in squares, or one when there's none", () => expect([sizeOf(monster("a", { size: 3 }), undefined as never), sizeOf(monster("a"), undefined as never)]).toEqual([{ size: 3 }, { size: 1 }]));
});

describe("where they go", () => {
  const square: Grid = { ...DEFAULT_GRID, width: 50, height: 50 }, from = { x: 500, y: 500 };
  const apart = (at: { x: number; y: number }[], sizes: number[]) => at.every((a, i) => at.every((b, j) => i === j
    || Math.max(Math.abs(a.x + sizes[i]! * 25 - b.x - sizes[j]! * 25), Math.abs(a.y + sizes[i]! * 25 - b.y - sizes[j]! * 25)) >= (sizes[i]! + sizes[j]!) * 25 - 1));
  it("the first in the middle, the others beside it, none over another", () => {
    const sizes = [4, 2, 1, 1, 1, 0.5], at = freeSpots(square, sizes, from, []);
    expect(freeSpots(square, [1], from, [])).toEqual([from]);
    expect(apart(at, sizes)).toBe(true);
  });
  it("not over the tokens there", () => {
    const there = { ...from, size: 3 }, [at] = freeSpots(square, [2], from, [there]);
    expect(apart([there, at!], [3, 2])).toBe(true);
  });
  it.each(["hex", "isometric"] as const)("also on a %s grid", type => {
    const at = freeSpots({ ...square, type }, Array(9).fill(1), from, []);
    expect(new Set(at.map(p => `${p.x} ${p.y}`)).size).toBe(9);
  });
  it("on the same spot when there's no room", () => expect(freeSpots(square, [1], from, [{ x: -5000, y: -5000, size: 400 }])).toEqual([from]));
});
