import { describe, expect, it } from "vitest";
import { aimedRoll, rollemGroups } from "@criticaltable/shared";

describe("Rollem rolls", () => {
  it("reads groups, labels and repeats", () => {
    expect(rollemGroups("[2d20dl1+35+3+2 Pancada crítico 17] [3d6+2d8+12+2+3+d12+4+2 Essência]")).toEqual([
      { dice: "2d20dl1+35+3+2", label: "Pancada crítico 17" }, { dice: "3d6+2d8+12+2+3+d12+4+2", label: "Essência" }]);
    expect(rollemGroups("[2#d20+5]")).toEqual([{ dice: "d20+5", label: "" }, { dice: "d20+5", label: "" }]);
    expect(rollemGroups("2d6 [x]")).toBeNull();
    expect(rollemGroups("[sword]")).toBeNull();
  });
  it("opens an attack with its test, damage and threat", () => {
    expect(aimedRoll("/r atk [2d20dl1+35+3+2 Pancada crítico 17] [3d6+2d8+12+2+3+d12+4+2 Essência Ignora 40 de RD] [9d6 bônus se crítico]")).toEqual({
      way: "hurt", hit: "2d20dl1+35+3+2", dice: "3d6+2d8+12+2+3+d12+4+2", threat: 17,
      label: "Pancada crítico 17 Essência Ignora 40 de RD [9d6 bônus se crítico]" });
    expect(aimedRoll("/r heal [2d8+3 Cura]")).toEqual({ way: "heal", dice: "2d8+3", label: "Cura" });
    expect(aimedRoll("/r atk 2d6+4 Sword")).toEqual({ way: "hurt", dice: "2d6+4", label: "Sword" });
  });
});
