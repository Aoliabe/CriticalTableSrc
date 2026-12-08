import { describe, expect, it } from "vitest";
import type { ChatMessage, RollPart } from "@criticaltable/shared";
import { createHooks } from "../src/core/hooks";
import { naturalMax } from "../src/features/extensions/cheer";
import { startExtensions } from "../src/features/extensions/extensions";

const d = (sides: number, ...values: number[]): RollPart =>
  ({ kind: "dice", sign: 1, count: values.length, sides, keep: null, rolls: values.map(value => ({ value, kept: true })), subtotal: 0 });
const rolled = (...parts: RollPart[]): ChatMessage =>
  ({ id: 1, author: "u:1", name: "Lia", kind: "roll", body: "", result: { expression: "", label: "", parts, total: 0 }, mentions: [], at: "" });
const settle = () => new Promise(r => setTimeout(r, 0));

describe("hooks", () => {
  it("tells every listener later, and one that throws doesn't stop the others", async () => {
    const hooks = createHooks(), got: string[] = [];
    hooks.on("turn", () => { throw new Error("boom"); });
    const off = hooks.on("turn", e => { got.push(e.token.name); });
    hooks.emit("turn", { sessionId: "s", token: { id: "t", name: "Orc", owner: "" } });
    expect(got).toEqual([]);                                  // not while the table waits
    await settle();
    expect(got).toEqual(["Orc"]);
    off();
    hooks.emit("turn", { sessionId: "s", token: { id: "t", name: "Elf", owner: "" } });
    await settle();
    expect(got).toEqual(["Orc"]);
  });
});

describe("cheer", () => {
  it("finds a natural max on a d20 or bigger", () => {
    expect(naturalMax(rolled(d(20, 20)))).toBe(20);
    expect(naturalMax(rolled(d(6, 6), d(100, 100)))).toBe(100);
    expect(naturalMax(rolled(d(20, 19)))).toBeNull();
    expect(naturalMax(rolled(d(6, 6)))).toBeNull();
  });

  it("runs only when named, and cheers in the chat", async () => {
    const hooks = createHooks(), said: string[] = [];
    expect(startExtensions("cheer, nothing", { hooks, announce: async (_s, body) => { said.push(body); } })).toEqual(["cheer"]);
    hooks.emit("roll", { sessionId: "s", message: rolled(d(20, 20)) });
    hooks.emit("roll", { sessionId: "s", message: rolled(d(20, 3)) });
    await settle();
    expect(said).toEqual(["Natural 20 for Lia!"]);
  });
});
