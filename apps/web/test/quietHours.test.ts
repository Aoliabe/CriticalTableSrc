import { describe, expect, it } from "vitest";
import { quietest } from "../src/adminSrc/quietHours";

describe("quietest hours of the week", () => {
  const busy = () => Array<number>(168).fill(1);
  it("finds the empty stretches, one per day, in the viewer's time", () => {
    const week = busy();
    for (const i of [30, 31, 32, 33, 34, 100, 101, 102, 167, 0, 1]) week[i] = 0;
    // UTC-3: 31 (the middle of 30–34) is Monday 04:00; 100 is Thursday 01:00; 167 is Saturday 20:00
    expect(quietest(week, -3)).toEqual([{ day: 1, hour: 4, total: 0 }, { day: 4, hour: 1, total: 0 }, { day: 6, hour: 20, total: 0 }]);
  });
  it("still answers when no hour is empty", () => {
    const week = busy().map(() => 5);
    week[50] = 2;
    const found = quietest(week, 0);
    expect(found).toHaveLength(3);
    expect(found.some(q => q.day === 2 && q.hour <= 2 && q.hour + 3 > 2 && q.total === 12)).toBe(true);
  });
});
