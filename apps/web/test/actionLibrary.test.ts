import { describe, expect, it } from "vitest";
import { actionsInJson, mergeLibrary } from "../src/shared/sheet/actionLibrary";

const fire = { kind: "Magia", steps: [{ do: "atk", dice: "6d6" }] };

describe("actions taken from a file", () => {
  it("finds them in a system file, a sheet, copied entries and a list", () => {
    expect(actionsInJson(JSON.stringify({ format: "criticaltable-system", actions: { kinds: [], library: [{ label: "Bola de Fogo", text: "Boom.", action: fire }] } })))
      .toEqual([{ label: "Bola de Fogo", text: "Boom.", action: fire }]);
    const sheet = { format: "criticaltable-sheet", name: "Ana", sections: [{ title: "Magias", entries: [{ label: "Luz", action: { steps: [{ do: "say", label: "Brilha." }] } }, { label: "Força", value: 3 }] }] };
    expect(actionsInJson(JSON.stringify(sheet)).map(x => x.label)).toEqual(["Luz"]);
    expect(actionsInJson(JSON.stringify({ label: "Cura", action: { steps: [{ do: "heal", dice: "2d8" }] } })).map(x => x.label)).toEqual(["Cura"]);
    expect(actionsInJson(JSON.stringify([{ label: "A", action: fire }, { label: "a", action: fire }, { label: "", action: fire }])).length).toBe(1);
  });

  it("refuses what isn't JSON, and finds none in a plain object", () => {
    expect(() => actionsInJson("nope")).toThrow();
    expect(actionsInJson(JSON.stringify({ name: "x" }))).toEqual([]);
  });

  it("replaces the same name where it stands and adds the rest", () => {
    const had = [{ label: "Luz", action: { steps: [] } }, { label: "Cura", action: { steps: [] } }];
    const got = mergeLibrary(had, [{ label: "luz", action: fire }, { label: "Novo", action: fire }]);
    expect(got.list.map(x => x.label)).toEqual(["luz", "Cura", "Novo"]);
    expect([got.added, got.replaced, got.left]).toEqual([1, 1, 0]);
  });
});
