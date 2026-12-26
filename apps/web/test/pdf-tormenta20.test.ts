// The converter of Tormenta20's fillable PDF ("Ficha Básica" 1.2, tools/pdf-tormenta20), given the fields as a form has them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveSheet, numberOnSheet, parseSheetJson } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { pdfForm } from "../src/shared/sheet/pdfForm";

const code = readFileSync(new URL("../../../tools/pdf-tormenta20/tormenta20-ficha-basica-PDF-converter.js", import.meta.url), "utf8");
const { accepts, convert } = new Function(`${code}; return { accepts, convert }`)() as { accepts: (d: unknown) => boolean; convert: (d: unknown) => any };

const EMPTY = { Personagem: "", "Acro Treino": false, "Ofic_2 Total": "0", "Arm Def": "0", "MAGIA.0": "", Nivel: "1", "Escola.0": "Trans", "Escola.1": "Trans", "Resistencia.0": "-" };
const FILLED = {
  ...EMPTY, Personagem: "Nortella", Classe: "Arcanista", Nivel: "5", Divindade: "Wynna", For: "1", Des: "2", Con: "1", Int: "4", Sab: "0", Car: "-1",
  PV: "18", "Max PV": "23", PM: "10", "Max PM": "30", "Des Def": true, Armadura: "Couro", "Arm Def": "2", "Arm Pen": "1", "Outros Def": "1", Defesa: "15",
  "Acro Treino": true, "Acro Outros": "1", "Acro Total": "6", "Luta Total": "9", "Mist Treino": true, "Ofic Treino": true, "Ofício": "Alquimia",
  "ATAQUES 1": "Adaga", "1": "+3", "1_2": "1d4+1", "1_3": "19/x2", "1_4": "Perf.", "1_5": "Curto",
  "ATAQUES 2": "Besta", "2": "1d20 + 6", "2_2": "1d8", "2_3": "19", "2_5": "36m",
  "HABILIDADES  MAGIAS": "Caminho do Arcanista (Mago)", "1_9": "Voo", "1_10": "Vontade forte: +2 em Vontade",
  "EQUIPAMENTO 1": "2x Bálsamo restaurador, Mochila", "EQUIPAMENTO 2": "Tochas (3)", Tibares: "120", CD: "17", "Atr Chave": "INT",
  "MAGIA.0": "Bola de fogo", "MAGIA.1": "Raio do Bardo", "Execucao.1": "padrão", "Alcance.1": "30m", "Efeito.1": "2d6 elétrico",
};
const made = (fields: Record<string, string | boolean>) => {
  const data = JSON.parse(pdfForm("Ficha", fields));
  expect(accepts(data)).toBe(true);
  return parseSheetJson(JSON.stringify(convert(data)));
};
const entries = (s: ReturnType<typeof made>, title: string) => s.sections.find(x => x.title === title)!.entries;

describe("Tormenta20's PDF sheet", () => {
  it("takes only its own fields", () => {
    expect(accepts({ format: "pdf-form", fields: { Personagem: "x" } })).toBe(false);
    expect(accepts({ attribs: [] })).toBe(false);
  });
  it("an empty one is an empty sheet, with the skills to train", () => {
    const s = made(EMPTY);
    expect(entries(s, "Perícias")).toHaveLength(28);
    expect(s.sections.filter(x => x.kind).flatMap(x => x.entries)).toEqual([]);
    expect(s.notes).toBeUndefined();
  });
  it("works out the totals, and tells those the PDF has different", () => {
    const s = liveSheet(withEdits(made(FILLED), {}), []).sheet;
    expect(numberOnSheet(s, "Defesa")).toBe(15);
    expect(numberOnSheet(s, "Acrobacia")).toBe(6);                     // 2 + 2 + 2 + 1 - 1
    expect(numberOnSheet(s, "Ofício (Alquimia)")).toBe(8);
    expect(s.notes).toContain("Luta: 3 (no PDF, 9)");
    expect(s.notes).not.toContain("Acrobacia");
  });
  it("armour goes by its name, with its numbers added up, and the load is worked out", () => {
    const s = liveSheet(withEdits(made(FILLED), {}), []).sheet, [couro, ...others] = s.sections.find(x => x.title === "Armadura e Escudo")!.entries;
    expect(others).toEqual([]);
    expect(couro).toMatchObject({ label: "Couro", check: true, on: true, action: { kind: "Armadura", fields: { Tipo: "Armadura leve", Defesa: 2, Penalidade: 1 } } });
    expect(s.sections.flatMap(x => x.entries).find(e => e.label === "Carga")).toMatchObject({ value: 0, max: 12 });
  });
  it("attacks follow their skill, dice and bonus apart", () => {
    const [dagger, bow] = entries(made(FILLED), "Ataques");
    expect(dagger!.cells).toMatchObject({ "Perícia utilizada": "Luta", "Bônus Ataque": 0, Dano: "1d4", "Dano Extra": 1, Crítico: 19, Multiplicador: 2, "Tipo de Dano": "Perfuração", Alcance: "Curto" });
    expect(bow!.cells).toMatchObject({ "Perícia utilizada": "Pontaria", "Bônus Ataque": 2, Dano: "1d8", "Dano Extra": 0 });
    expect(bow!.text).toBe("Alcance: 36m");
  });
  it("spells go to their circle; abilities and items are named as the library has them", () => {
    const s = made(FILLED);
    expect(entries(s, "Magias de 2º círculo")[0]).toMatchObject({ label: "Bola de fogo", from: "Bola de Fogo" });
    expect(entries(s, "Magias de 3º círculo")[0]).toMatchObject({ label: "Voo" });
    expect(entries(s, "Magias de 1º círculo")[0]).toMatchObject({ label: "Raio do Bardo", text: "2d6 elétrico\nAlcance: 30m" });
    expect(entries(s, "Magias de 1º círculo")[0]!.from).toBeUndefined();
    expect(entries(s, "Habilidades").map(e => [e.label, e.from, e.text])).toEqual([["Caminho do Arcanista (Mago)", "Caminho do Arcanista", undefined], ["Vontade forte", "Vontade forte", "+2 em Vontade"]]);
    expect(entries(s, "Equipamento").map(e => [e.label, e.cells?.Quantidade])).toEqual([["Bálsamo restaurador", 2], ["Mochila", undefined], ["Tochas", 3]]);
  });

  it("weighs any coin by how many take a space, and puts each section on a tab", () => {
    const raw = made({ ...FILLED, Tibares: "2120" }), money = raw.sections.find(x => x.title === "Dinheiro")!;
    expect(money.entries.map(e => [e.label, e.cells?.Quantidade])).toEqual([["T$", 2120], ["TO$", undefined]]);
    const ryo = "Dinheiro/+ryo", added = { [`${ryo}|new`]: "", [`${ryo}|label`]: "Ryō", [`${ryo}|c:Quantidade`]: "250", [`${ryo}|c:Por espaço`]: "100" };
    const s = liveSheet(withEdits(raw, added), []).sheet;
    expect(entries(s, "Dinheiro").map(e => e.cells?.Peso)).toEqual([2.12, 0, 2.5]);
    expect(entries(s, "Personagem").find(e => e.label === "Carga")).toMatchObject({ value: 4 });
    expect([...new Set(s.sections.map(x => x.tab))]).toEqual(["Personagem", "Perícias", "Ataques", "Poderes", "Magias", "Itens"]);
  });
});
