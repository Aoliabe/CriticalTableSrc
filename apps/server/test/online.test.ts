import { describe, expect, it } from "vitest";
import { createOnline } from "../src/features/moderation/online";

const io = (data: object[]) => ({ sockets: { sockets: new Map(data.map((d, i) => [`s${i}`, { id: `s${i}`, data: d }])) } }) as any;

describe("online now", () => {
  it("counts a person in two tabs once, guests apart, and the tables someone is at", async () => {
    const online = createOnline({
      io: io([{ userId: 1, sessionId: "a" }, { userId: 1, sessionId: "a" }, { userId: 2, sessionId: "b" }, { guest: { id: "g1", name: "G" }, sessionId: "a" }, { userId: 3 }]),
      tableName: async id => (id === "a" ? "Thriller Night" : null),
    });
    expect(await online.now()).toEqual({
      people: 4, guests: 1, connections: 5,
      tables: [{ id: "a", name: "Thriller Night", people: 2 }, { id: "b", name: "b", people: 1 }],
    });
  });
});
