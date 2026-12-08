import { describe, expect, it } from "vitest";
import { addRollables, cleanBook, emptyBook, mergeBooks, rollableNames, removeEffect, saveEffect } from "../src/shared/effectsBook";

describe("a master's effects book", () => {
  it("takes only an effects file, cleaned", () => {
    expect(cleanBook({ effects: [] })).toBeNull();
    expect(cleanBook("x")).toBeNull();
    const b = cleanBook({
      format: "criticaltable-effects", rollables: ["Luta", " Luta ", "", 3, "Fortitude"],
      effects: [{ id: "a", name: "  Bênção ", mods: [{ rollable: "Luta", value: 2.7 }, { rollable: "Fortitude", value: 0 }, { rollable: "Reflexos", value: 5000 }] },
                { id: "a", name: "Medo", mods: [{ rollable: "Vontade", value: -2 }] }, { name: "", mods: [] }],
    })!;
    expect(b.rollables).toEqual(["Fortitude", "Luta"]);
    expect(b.effects.map(e => e.name)).toEqual(["Bênção", "Medo"]);
    expect(b.effects[0]!.mods).toEqual([{ rollable: "Luta", value: 2 }, { rollable: "Reflexos", value: 999 }]);
    expect(b.effects[1]!.id).not.toBe("a");
  });

  it("keeps new rollables, and is the same book when there are none", () => {
    const b = addRollables(emptyBook(), ["Luta", "Iniciativa"]);
    expect(b.rollables).toEqual(["Iniciativa", "Luta"]);
    expect(addRollables(b, ["Luta"])).toBe(b);
  });

  it("saves, changes and removes an effect", () => {
    let b = saveEffect(emptyBook(), { id: "x", name: "Bênção", mods: [{ rollable: "Luta", value: 1 }] });
    expect(b.rollables).toEqual(["Luta"]);
    b = saveEffect(b, { id: "x", name: "Bênção", mods: [{ rollable: "Luta", value: 2 }] });
    expect(b.effects).toEqual([{ id: "x", name: "Bênção", mods: [{ rollable: "Luta", value: 2 }] }]);
    expect(removeEffect(b, "x").effects).toEqual([]);
  });

  it("brings another book in without doubling what's the same", () => {
    const mine = saveEffect(emptyBook(), { id: "x", name: "Bênção", mods: [{ rollable: "Luta", value: 1 }] });
    const other = { ...emptyBook(), rollables: ["Pontaria"], effects: [
      { id: "x", name: "Bênção", mods: [{ rollable: "Luta", value: 1 }] },
      { id: "x", name: "Fúria", mods: [{ rollable: "Luta", value: 2 }] },
    ] };
    const b = mergeBooks(mine, other);
    expect(b.effects.map(e => e.name)).toEqual(["Bênção", "Fúria"]);
    expect(new Set(b.effects.map(e => e.id)).size).toBe(2);
    expect(b.rollables).toEqual(["Luta", "Pontaria"]);
  });

  it("names a damage roll apart from its attack", () => {
    expect(rollableNames([{ label: "Espada", kind: "attack" }, { label: "Espada", kind: "damage" }, { label: "Espada", kind: "attack" }], n => `${n} (dano)`))
      .toEqual(["Espada", "Espada (dano)"]);
  });
});

describe("effects that change resources", () => {
  it("keep their resources, a shield only with something it gives, and the fight or scene as durations", () => {
    const book = saveEffect(emptyBook(), { id: "s", name: "Shield", mods: [], duration: "fight", spent: true,
      res: [{ resource: "Temp HP", value: 10, when: "while" }, { resource: "HP", value: 3, when: "turn" }, { resource: "", value: 2, when: "while" }, { resource: "Mana", value: 0, when: "turn" }] });
    expect(book.effects[0]).toMatchObject({ duration: "fight", spent: true, res: [{ resource: "Temp HP", value: 10, when: "while" }, { resource: "HP", value: 3, when: "turn" }] });
    const aura = saveEffect(emptyBook(), { id: "a", name: "Aura", mods: [], duration: "scene", spent: true, res: [{ resource: "HP", value: 3, when: "turn" }] });
    expect(aura.effects[0]).not.toHaveProperty("spent");
    expect(aura.effects[0]!.duration).toBe("scene");
  });
});
