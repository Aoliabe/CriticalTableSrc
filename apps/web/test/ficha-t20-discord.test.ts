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

describe("Ficha T20's choices, for a system file that does the numbers", () => {
  const source = readFileSync(new URL("../../../tools/ficha-t20-discord/ficha-t20-made-converter.js", import.meta.url), "utf8");
  const other = new Function(`${source}; return { accepts, convert }`)() as { accepts: (d: unknown) => boolean; convert: (d: unknown) => any };
  const read = (data: unknown) => parseSheetJson(JSON.stringify(other.convert(data)));
  const named = (s: ReturnType<typeof read>, label: string) => s.sections.flatMap(x => x.entries).find(e => e.label === label)!;

  it("writes the base scores, the race, the class with its level, the skills and what's worn", () => {
    expect(other.accepts(SWASHBUCKLER)).toBe(true);
    const s = read(SWASHBUCKLER);
    expect(s.made).toBe(true);
    expect(["Força", "Destreza", "Constituição"].map(l => named(s, l).value)).toEqual([1, 4, 1]);
    expect(named(s, "Elfo").from).toBe("Elfo");
    expect([named(s, "Bucaneiro").value, named(s, "Nível").value]).toEqual([8, 8]);
    expect(named(s, "Bucaneiro").picks).toMatchObject({ "1|Luta ou Pontaria": ["Luta"], "1|Perícias da classe": ["Acrobacia", "Furtividade", "Iniciativa"] });
    expect(["Luta", "Furtividade", "Vontade"].map(l => !!named(s, l).parts!.find(p => p.label === "treino")!.on)).toEqual([true, true, false]);
    expect(named(s, "Foco em Arma (Florete)").from).toBe("Foco em Arma");
    expect(named(s, "Couro batido").on).toBe(true);
    expect(s.notes).toBeUndefined();
  });

  it("keeps what was chosen in the race, and knows the races and classes of the other books", () => {
    const more = { atributosBase: { for: 3, des: 1, con: 2, int: 0, sab: 1, car: 0 }, inventario: { itens: [item("brunea", "vestido")] } };
    const human = read(sheet({ ...more, raca: { id: "humano", escolhas: { atributos: ["for", "con", "sab"] } }, niveis: [{ classe: "guerreiro" }] }));
    expect(named(human, "Humano").picks).toEqual({ "1|+1 em três atributos": ["Força +1", "Constituição +1", "Sabedoria +1"] });
    expect(String(named(human, "Defesa").value ?? named(human, "Defesa").formulas)).not.toContain("Destreza");
    const orc = read(sheet({ ...more, raca: { id: "orc", escolhas: {} }, niveis: [{ classe: "duelista" }] }));
    expect(orc.notes).not.toContain("Orc.");
    expect(named(orc, "Orc").from).toBe("Orc");                    // from v4 of the system file
    expect(named(orc, "Duelista").from).toBe("Duelista");          // a variant class, from v3
    const of = (raca: object) => read(sheet({ ...more, raca, niveis: [{ classe: "guerreiro" }] }));
    const fox = of({ id: "moreau", variante: "raposa", escolhas: { atributos: ["for", "con"] } });
    expect(named(fox, "Moreau").picks).toEqual({ "1|+1 em dois atributos": ["Força +1", "Constituição +1"], "1|Herança": ["Herança da Raposa"] });
    expect(named(fox, "Herança da Raposa").from).toBe("Herança da Raposa");
    const fey = of({ id: "duende", escolhas: { atributos: ["des", "car"], natureza: "vegetal", tamanho: "pequeno" } });
    expect(named(fey, "Duende").picks).toMatchObject({ "1|Natureza": ["Natureza Vegetal"], "1|Tamanho": ["Tamanho Pequeno (Duende)"] });
    expect(named(fey, "Tamanho Pequeno").from).toBe("Tamanho Pequeno (Duende)");
    expect(named(of({ id: "kallyanach", escolhas: { atributos: ["for"] } }), "Kallyanach").picks).toEqual({ "1|+2 em um atributo": ["Força +2"] });
    expect(named(of({ id: "kallyanach", escolhas: { atributos: ["for", "car"] } }), "Kallyanach").picks).toEqual({ "1|ou +1 em dois atributos": ["Força +1", "Carisma +1"] });
    expect(named(of({ id: "nagah", variante: "femea" }), "Nagah (fêmea)").from).toBe("Nagah (fêmea)");
  });
});
