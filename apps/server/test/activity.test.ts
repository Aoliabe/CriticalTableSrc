import { describe, expect, it } from "vitest";
import { createActivity } from "../src/features/moderation/activity";

describe("active hours of the week", () => {
  it("adds the weeks up per hour, Sunday 00:00 UTC first, over exactly 4 weeks", async () => {
    const hour = (iso: string) => Date.parse(iso) / 3_600_000;
    let from = 0;
    const db = { rows: async (_sql: string, args?: unknown[]) => {
      from = Number(args![0]);
      return [{ h: hour("2026-12-18T21:00Z"), tables: 2 }, { h: hour("2026-12-25T21:00Z"), tables: "3" }, { h: hour("2026-12-27T00:00Z"), tables: 1 }] as any[];
    } };
    const a = await createActivity(db, () => Date.parse("2026-12-30T14:20Z")).week();
    expect(new Date(from * 1000).toISOString()).toBe("2026-12-02T15:00:00.000Z");
    const friday = 5 * 24 + 21;
    expect([a.total[friday], a.busiest[friday], a.total[0]]).toEqual([5, 3, 1]);
    expect(a.total.reduce((x, y) => x + y)).toBe(6);
  });
});
