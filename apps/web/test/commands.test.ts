// What people write in the chat: commands, names after "@", and what's suggested meanwhile.
import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM, handlesOf, initiativeRoll, mentionsIn, readAttack, readAttackName, readCommand, readName, readNames, splitMentions } from "@criticaltable/shared";
import { changedBy } from "../src/sessionSrc/panels/master/changedBy";
import { suggest, take, type Names } from "../src/sessionSrc/panels/chat/suggest";

const tokens = [["1", "Nortella"], ["2", "Goblin"], ["3", "goblin"], ["4", "Goblin King"], ["5", ""]].map(([id, name]) => ({ id: id!, name: name! }));
const handles = handlesOf(tokens);

describe("commands", () => {
  it("are told from dice", () => {
    expect(readCommand("initiative:@Nortella+8")).toEqual({ kind: "initiative", rest: "@Nortella+8" });
    expect(readCommand(" INIT +8")).toEqual({ kind: "initiative", rest: "+8" });
    expect(readCommand("effect: @goblin:blind:1")).toEqual({ kind: "effect", rest: "@goblin:blind:1" });
    for (const dice of ["1d20+5 initiative", "effects 1d4", "initiatives", ""]) expect(readCommand(dice)).toBeNull();
  });
  it("initiative is a d20 unless it says otherwise", () => {
    expect(["", "+8", " -1 ", ":2d6+1", ":15", "15"].map(t => initiativeRoll(t))).toEqual(["1d20", "1d20+8", "1d20-1", "2d6+1", "15", "15"]);
  });
});

describe("names", () => {
  it("are numbered when shared", () =>
    expect(handles.map(h => h.handle)).toEqual(["Nortella", "Goblin#1", "goblin#2", "Goblin King"]));
  it("are read whole, the longest first", () => {
    expect(readName("@nortella+8", handles)).toMatchObject({ who: [{ id: "1" }], rest: "+8" });
    expect(readName("Goblin King:blind:1", handles)).toMatchObject({ who: [{ id: "4" }], rest: ":blind:1" });
    expect(readName("@goblin#2-1", handles)).toMatchObject({ who: [{ id: "3" }], rest: "-1" });
    expect(readName("@GOBLIN+1", handles).who.map(h => h.id)).toEqual(["2", "3"]);
    expect(readName("@Gob+1", handles).who).toEqual([]);
    expect(readName("@goblins+1", handles).who).toEqual([]);
  });
  it("an attack command is read in parts: whose, which, on whom", () => {
    expect(readAttack("/r attack: @Nortella:Sword")).toEqual({ rest: "@Nortella:Sword", secret: false });
    expect(readAttack("/gm Ataque:Nortella")).toEqual({ rest: "Nortella", secret: true });
    for (const no of ["/r atk 1d6", "/r attack 1d20", "attack:@x"]) expect(readAttack(no)).toBeNull();
    const attacks = ["Sword", "Sword: two hands", "Shadow Bow"];
    expect(readAttackName(":sword:@Goblin#1", attacks)).toEqual({ attack: "Sword", asked: "Sword", rest: ":@Goblin#1" });
    expect(readAttackName(":Sword: two hands", attacks)).toMatchObject({ attack: "Sword: two hands", rest: "" });
    expect(readAttackName(": sha :@goblin", attacks)).toMatchObject({ attack: "Shadow Bow" });
    expect(readAttackName(":s", attacks)).toMatchObject({ attack: null, asked: "s" });
    expect(readAttackName("", attacks)).toMatchObject({ attack: null, asked: "" });
    expect(readNames(":@Goblin#1, @goblin#2 @Goblin King @Goblin#1", handles)).toEqual({ ids: ["2", "3", "4"] });
    expect(readNames("", handles)).toEqual({ ids: [] });
    expect(readNames(":@Nortella @orc", handles)).toMatchObject({ wrong: { name: "orc", many: [] } });
    expect(readNames(":@goblin", handles).wrong!.many).toHaveLength(2);
  });
  it("are found and shown apart in a message", () => {
    const people = [{ name: "Goblin", key: "u:1" }, { name: "Goblin King", key: "u:2" }, { name: "Ana", key: "u:3" }, { name: "", key: "u:4" }];
    const text = "@goblin king and @Ana, @anabel @";
    const found = mentionsIn(text, people);
    expect(found.map(f => f.key)).toEqual(["u:2", "u:3"]);
    expect(splitMentions(text, found).map(p => p.mention ? [p.text] : p.text)).toEqual([["@goblin king"], " and ", ["@Ana"], ", @anabel @"]);
    expect(splitMentions("plain", [])).toEqual([{ text: "plain" }]);
  });
});

describe("a monster's HP field", () => {
  it("is set, or changed by what's typed", () => {
    const r = { v: 20, m: 30 };
    expect(["12", "-7", "+3", "+50", "-99", "- 5", "", "x", "1.5", "7,5", "+1.25", "1.555"].map(t => changedBy(t, r))).toEqual([12, 13, 23, 30, 0, 15, null, undefined, 1.5, 7.5, 21.25, undefined]);
    expect(changedBy("-4", { v: null, m: 10 })).toBe(6);
    expect(changedBy("+4", { v: null, m: null })).toBe(4);
  });
});

describe("suggestions", () => {
  const names: Names = { all: handles, mine: handles.filter(h => h.id === "1"), people: ["Nina", "nortella"], effects: ["blessed", "blind", "slow"], rolls: DEFAULT_SYSTEM.rolls };
  const labels = (text: string, caret = text.length) => suggest(text, caret, names)?.items.map(i => i.label) ?? null;

  it("commands after /r, and nothing in plain words", () => {
    expect(labels("/r ")).toHaveLength(8);
    expect(labels("/")).toHaveLength(8);
    expect(labels("/r in")).toEqual(["initiative:@name+8"]);
    expect(labels("/gm in")).toEqual(["initiative:@name+8"]);
    expect(labels("/gm")![0]).toBe("/gm +5 attack");
    for (const none of ["", "hello", "/r 1d20", "/r 1d20 in", "/x", "a@Nor", "@zzz"]) expect(labels(none), none).toBeNull();
  });
  it("after @: who you control for initiative, anyone for an effect, people too in plain words", () => {
    expect(labels("/r initiative:@")).toEqual(["Nortella"]);
    expect(labels("/r effect:@gob")).toEqual(["Goblin#1", "goblin#2", "Goblin King"]);
    expect(labels("hey @n")).toEqual(["nortella", "Nina"]);
    expect(labels("/r initiative:@Nortella")).toBeNull();                 // it's all there
    expect(labels("/r initiative:@Nortella+8")).toBeNull();
  });
  it("effects, once it's known on whom", () => {
    expect(labels("/r effect:@Goblin King:bl")).toEqual(["blessed", "blind"]);
    expect(labels("/r effect:@Goblin King:")).toHaveLength(3);
    expect(labels("/r effect:@Goblin King:blind:")).toBeNull();
    expect(labels("/r effect:@nobody:bl")).toBeNull();
  });
  it("take the place of what was typed, and go on from there", () => {
    const go = (text: string, caret = text.length) => { const s = suggest(text, caret, names)!; return take(text, caret, s.from, s.items[0]!); };
    expect(go("/r ini").text).toBe("/r initiative:@");
    expect(go("/r initiative:@no").text).toBe("/r initiative:@Nortella");
    expect(go("/r effect:@goblin k").text).toBe("/r effect:@Goblin King:");
    expect(go("/r effect:@Goblin King:bli").text).toBe("/r effect:@Goblin King:blind:");
    expect(go("hi @ni, well", 6)).toEqual({ text: "hi @Nina , well", caret: 9 });
  });
});
