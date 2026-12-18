import { describe, expect, it } from "vitest";
import { withReactionOptions } from "../src/sessionSrc/panels/chat/RollResult";

describe("a reaction's options", () => {
  it("each time adds to every cost and to the amount, up to its times", () => {
    const r = { name: "Força dos Penhascos", does: "cut" as const, n: 10, costs: [{ res: 2, n: 1 }], options: [{ name: "Mais PM", times: 3, cost: 1, adds: 10 }] };
    expect(withReactionOptions(r, [2])).toMatchObject({ n: 30, costs: [{ res: 2, n: 3 }] });
    expect(withReactionOptions(r, [9])).toMatchObject({ n: 40, costs: [{ res: 2, n: 4 }] });
    expect(withReactionOptions(r, [])).toMatchObject({ n: 10, costs: [{ res: 2, n: 1 }] });
  });
});
