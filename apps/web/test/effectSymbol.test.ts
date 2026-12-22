import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM, cleanSymbol, cleanSystem, gameLists } from "@criticaltable/shared";
import { effectLook, effectSymbol } from "../src/shared/effectLook";

describe("an effect's symbol", () => {
  it("is one character as people see it", () => {
    for (const s of ["🔥", "毒", "é", "🇧🇷", "👨‍👩‍👧‍👦", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "❤️", "x"]) expect(cleanSymbol(` ${s} `)).toBe(s);
    expect(cleanSymbol("🔥🔥")).toBe("🔥");
    expect(cleanSymbol("毒物")).toBe("毒");
    for (const s of ["", "  ", "\u200d", "\u0301", `a${"\u0301".repeat(60)}`, 5, null]) expect(cleanSymbol(s)).toBe("");
  });

  it("is kept with the system, and shown before the first letter", () => {
    const sys = cleanSystem({ effects: [{ name: "Em Chamas", mods: [], symbol: "🔥!" }, { name: "Caído", mods: [] }] });
    expect(sys.effects.map(e => e.symbol)).toEqual(["🔥", undefined]);
    expect(effectLook("em chamas", sys.effects)).toMatchObject({ letter: "🔥" });
    expect(effectLook("Caído", sys.effects).letter).toBe("C");
    expect(effectLook("By hand", sys.effects).letter).toBe("B");
    expect(effectSymbol("Caído", sys.effects)).toBeUndefined();
  });
});

it("the game's list of effects has all a system may have", () => {
  const list = gameLists(DEFAULT_SYSTEM.targets, [], Array.from({ length: 600 }, (_, i) => ({ name: `E${i}` }))).find(l => l.name === "@effects")!;
  expect(list.options).toHaveLength(600);
});
