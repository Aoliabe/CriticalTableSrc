// The converter of the "Ficha T20" app's sheets (tools/ficha-t20-discord), given made-up characters. The totals expected here
// are the ones the app itself shows for the same characters (compared 2026-12-28).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveSheet, numberOnSheet, parseSheetJson } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";

const code = readFileSync(new URL("../../../tools/ficha-t20-discord/ficha-t20-converter.js", import.meta.url), "utf8");
const { accepts, convert } = new Function(`${code}; return { accepts, convert }`)() as { accepts: (d: unknown) => boolean; convert: (d: unknown) => any };

const power = (id: string, parametros?: Record<string, unknown>) => ({ id, obtidaPor: "classe", nivelAquisicao: 1, ...(parametros && { parametros }) });
const skills = (...ids: string[]) => ids.map(id => ({ id, obtidaPor: "classe" }));
const item = (base: string, estado: string, more = {}) => ({ instanciaId: `${base}-0001`, base, quantidade: 1, estado, ...more });
const sheet = (more: Record<string, unknown>) => ({
  tipoDocumento: "ficha", versaoEsquema: "1.17.0", catalogos: [], identidade: { nomeCompleto: "Teste" }, magias: [], habilidades: [],
  estado: { pvTemporarios: [], pmTemporarios: [], condicoes: [], interruptores: [], contadores: {}, pv: 10, pm: 5 }, efeitosAtivos: [], alteracoesPermanentes: [], ...more,
});
const SWASHBUCKLER = sheet({
  atributosBase: { for: 1, des: 4, con: 1, int: 1, sab: 0, car: 2 }, raca: { id: "elfo", escolhas: {} },
  niveis: Array.from({ length: 8 }, () => ({ classe: "bucaneiro", escolhas: [] })),
  habilidades: [power("acuidadeComArma"), power("esgrimista"), power("estiloDeUmaArma"), power("focoEmArma", { arma: "florete" }), power("vitalidade"), power("especializacaoEmArma", { arma: "florete" })],
  periciasTreinadas: skills("luta", "reflexos", "acrobacia", "furtividade", "iniciativa"),
  inventario: { moedas: { cobre: 0, prata: 0, ouro: 0 }, itens: [
    item("florete", "empunhado", { mao: "principal", melhorias: [{ id: "certeira" }, { id: "cruel" }] }), item("couroBatido", "vestido"), item("adaga", "carregado"),
  ] },
});

const made = (data: unknown) => {
  expect(accepts(data)).toBe(true);
  return parseSheetJson(JSON.stringify(convert(data)));
};
const num = (s: ReturnType<typeof made>, name: string) => numberOnSheet(liveSheet(withEdits(s, {}), []).sheet, name);
const entries = (s: ReturnType<typeof made>, title: string) => s.sections.find(x => x.title === title)!.entries;

describe("Ficha T20's sheets", () => {
  it("takes only its own files", () => {
    expect(accepts(SWASHBUCKLER)).toBe(true);
    for (const other of [null, {}, [], { tipoDocumento: "catalogo" }, { format: "criticaltable-sheet" }]) expect(accepts(other)).toBe(false);
  });

  it("works out race, class and powers", () => {
    const s = made(SWASHBUCKLER);
    expect(["Defesa", "PV", "PM"].map(n => num(s, n))).toEqual([24, 10, 5]);
    const text = JSON.stringify(entries(s, "Personagem"));
    expect(text).toContain("52");
    expect(text).toContain("32");
  });

  it("puts what a weapon gets from elsewhere on it as mods", () => {
    const rapier = entries(made(SWASHBUCKLER), "Ataques").find(e => e.label === "Florete")!;
    const mods = (rapier as any).mods.map((m: any) => m.label ?? m);
    expect(mods).toEqual(expect.arrayContaining(["Certeira", "Cruel", "Foco em Arma (arma)", "Especialização em Arma (arma)"]));
  });

  it("doesn't fail on what it doesn't know", () => {
    const odd = { ...SWASHBUCKLER, raca: { id: "novaRaca", escolhas: {} }, habilidades: [power("poderNovo")], inventario: { moedas: {}, itens: [item("coisaNova", "vestido")] } };
    expect(made(odd).sections.length).toBeGreaterThan(3);
  });
});
