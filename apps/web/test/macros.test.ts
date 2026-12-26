// A macro's lines, with the token's names filled in.
import { describe, expect, it } from "vitest";
import { asksNumbers, asksToken, fillLines, type MacroLook } from "../src/shared/macroLines";

const have: Record<string, number> = { luta: 7, "temp hp": 3, for: -2, tropas: 12 };
const look: MacroLook = (name, max) => (max ? (name === "Tropas" ? 20 : undefined) : have[name.toLowerCase()]);
const fill = (...lines: string[]) => fillLines(lines, "Goblin#2", look);

describe("a macro's lines", () => {
  it("take the token's numbers", () => {
    expect(fill("/r 1d20+%Luta Fight", "I have %{Temp HP}", "/r %{ Luta }d6")).toEqual({ lines: ["/r 1d20+7 Fight", "I have 3", "/r 7d6"] });
    expect(fill("%Tropas of %Tropas.max.")).toEqual({ lines: ["12 of 20."] });
  });
  it("keep a negative number's sign right", () => {
    expect(fill("/r 1d20+%For", "/r 1d20 - %For", "%For")).toEqual({ lines: ["/r 1d20-2", "/r 1d20 +2", "-2"] });
  });
  it("leave dice and percentages alone", () => {
    const same = ["/r d%", "/r 1d%+5", "50% off", "100%sure"];
    expect(fill(...same)).toEqual({ lines: same });
    expect(asksToken(same)).toBe(false);
  });
  it("name the token itself, by the whole word", () => {
    expect(fill("/r attack:@me:Longsword", "@Mel and @me, @ME")).toEqual({ lines: ["/r attack:@Goblin#2:Longsword", "@Mel and @Goblin#2, @Goblin#2"] });
    expect([asksToken(["@Mel"]), asksToken(["hi", "@me"]), asksNumbers(["@me"]), asksNumbers(["%Luta"])]).toEqual([false, true, false, true]);
  });
  it("say every name the token hasn't, once", () => {
    expect(fill("/r 1d20+%Nope", "%Nope %Luta.max")).toEqual({ missing: ["%Nope", "%Luta.max"] });
  });
});
