import type { GameSystem } from "./types";

const attribute = (short: string) => new RegExp(`^(mod|modificador)?[ _.]?(de )?${short}$`, "i");

export const TORMENTA20: GameSystem = {
  id: "tormenta20",
  skills: [
    ["Acrobacia"], ["Adestramento"], ["Atletismo"], ["Atuação"], ["Cavalgar"], ["Conhecimento"], ["Cura"], ["Diplomacia"], ["Enganação"],
    ["Fortitude"], ["Furtividade"], ["Guerra"], ["Iniciativa"], ["Intimidação"], ["Intuição"], ["Investigação"], ["Jogatina"], ["Ladinagem"],
    ["Luta"], ["Misticismo"], ["Nobreza"], ["Ofício"], ["Percepção"], ["Pilotagem"], ["Pontaria"], ["Reflexos"], ["Religião"],
    ["Sobrevivência"], ["Vontade"],
  ],
  attributes: [
    ["Força", attribute("for(ça)?")], ["Destreza", attribute("des(treza)?")], ["Constituição", attribute("con(stituição)?")],
    ["Inteligência", attribute("int(eligência)?")], ["Sabedoria", attribute("sab(edoria)?")], ["Carisma", attribute("car(isma)?")],
  ],
};
