// Resources that only some kinds of token have.
import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM, forKind, holdsResource, namedFor, readSystemFile, systemFile, type TokenKind } from "@criticaltable/shared";
import { cardResources } from "../src/sessionSrc/panels/tokens/fields";

const res = (id: number, name: string, more: { for?: TokenKind[]; pinned?: boolean } = {}) => ({ id, name, color: "#ff0000", kind: "bar" as const, ...more });
const hp = res(1, "HP", { pinned: true }), troops = res(2, "Troops", { for: ["monster"] }), mana = res(3, "Mana", { for: ["pc", "npc"] }), luck = res(4, "Luck");

describe("resources by kind", () => {
  it("each kind gets its own; those for everyone say nothing", () => {
    expect(forKind([hp, troops, mana], "monster")).toEqual([hp, troops]);
    expect(forKind([hp, troops, mana], "pc")).toEqual([hp, mana]);
  });
  it("one that isn't the token's has no name to be found by", () => {
    expect(namedFor([hp, troops], "pc").map(r => [r.id, r.name])).toEqual([[1, "HP"], [2, ""]]);
    const all = [hp, troops];
    expect(namedFor(all, "monster")).toBe(all);
  });
  it("go with a system file; all kinds, or unknown ones, mean everyone", () => {
    const read = readSystemFile(JSON.stringify(systemFile("Mine", DEFAULT_SYSTEM, [troops, hp])))!;
    expect(read.resources?.map(r => r.for)).toEqual([["monster"], undefined]);
    const raw = { name: "x", resources: [{ name: "A", for: ["pc", "npc", "monster"] }, { name: "B", for: ["dragon"] }, { name: "C", for: ["monster", "dragon"] }] };
    expect(readSystemFile(JSON.stringify(raw))?.resources?.map(r => r.for)).toEqual([undefined, undefined, ["monster"]]);
  });
  it("a card shows the pinned ones and those with a value; the rest are in the drop-down", () => {
    const own = [hp, luck, troops];
    expect(cardResources(own, { 2: { v: 40, m: null }, 4: { v: null, m: null } }, null)).toEqual({ top: [hp, troops], others: [luck], shown: undefined });
    expect(cardResources(own, { 4: { v: 1, m: null } }, 4)).toEqual({ top: [hp], others: [luck, troops], shown: luck });   // being typed: it stays put
  });
  it("a bar of 0 of 0 is as if it weren't there, unless it's pinned; a spent one stays", () => {
    const zero = { v: 0, m: 0 }, own = [hp, luck, mana, troops];
    expect(cardResources(own, { 1: zero, 2: { v: 0, m: 3 }, 3: zero, 4: { v: null, m: 0 } }, null)).toEqual({ top: [hp, troops], others: [luck, mana], shown: undefined });
    expect(holdsResource(hp, { v: 5, m: 0 })).toBe(true);                       // temporary HP above its maximum
    expect(holdsResource(hp, { v: 0, m: null })).toBe(true);                    // no maximum known: it may be HP at 0
    expect(holdsResource({ kind: "value" }, { v: 0, m: null })).toBe(true);     // a Defense of 0 is a number
  });
});
