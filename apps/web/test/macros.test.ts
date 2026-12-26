// A macro's lines, with the token's names filled in.
import { describe, expect, it } from "vitest";
import { answered, asksNumbers, asksTargets, asksToken, fillLines, questionsIn, type MacroLook } from "../src/shared/macroLines";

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

describe("what a macro asks", () => {
  it("is read once each, with what there is to choose", () => {
    expect(questionsIn(["/r 1d20+?{Bonus|0} ?{ Why }", "/r ?{bonus}d6 ?{Which|%For|%{Temp HP}}", "?{} {x}"])).toEqual([
      { text: "Bonus", options: ["0"] }, { text: "Why", options: [] }, { text: "Which", options: ["%For", "%{Temp HP}"] }]);
    expect(questionsIn(["?{Bonus}", "?{Bonus|1|2}"])).toEqual([{ text: "Bonus", options: ["1", "2"] }]);
  });
  const ask = (line: string, ...answers: string[]) => answered([line], questionsIn([line]), answers)[0];
  it("is answered everywhere it's asked, signs kept right", () => {
    expect(ask("/r 1d20+?{B} ?{b|9}", "3")).toBe("/r 1d20+3 3");
    expect([ask("1d20+?{B}", "-2"), ask("1d20 - ?{B}", "-2"), ask("1d20-?{B}", "+2"), ask("1d20+?{B}", "")]).toEqual(["1d20-2", "1d20 +2", "1d20-2", "1d20"]);
    expect(ask("?{Cost|$1|$&}", "$&")).toBe("$&");
  });
  it("may be answered with a name of the token's", () => {
    expect(fill(ask("/r 1d20+?{Which|%For|%{Temp HP}}", "%{Temp HP}")!)).toEqual({ lines: ["/r 1d20+3"] });
  });
});

it("@target is every marked target", () => {
  expect(fillLines(["/r attack:@me:Sword:@target", "@targets"], "Nor", look, ["Goblin#1", "Orc Chief"])).toEqual({ lines: ["/r attack:@Nor:Sword:@Goblin#1 @Orc Chief", "@targets"] });
  expect([asksTargets(["@Target!"]), asksTargets(["@targets"]), asksToken(["@target"])]).toEqual([true, false, false]);
});
