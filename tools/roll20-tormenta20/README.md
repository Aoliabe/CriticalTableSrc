# Roll20 Tormenta20 → CriticalTable sheet

Converts Roll20 character exports into `criticaltable-sheet` JSON (see `docs/character-sheet-json.md`), ready to import on
a token. Two Roll20 sheets are understood: the older **"Tormenta20"** (attribute *scores*, e.g. FOR 9, CAR 26) and the
official **"Tormenta20 - Jogo do Ano"** (attribute *modifiers*). Which one is told from the sheet HTML given.

```
node tools/roll20-tormenta20/convert.mjs <tormenta20.html> <out dir> <character.json>...
```

`tormenta20.html` is that sheet's own HTML (Roll20's `roll20-character-sheets` repo: folder "Tormenta20" for the older
one — the one the Coração de Rubi characters use — or "Tormenta20 - Jogo do Ano"). Its autocalc formulas and select
defaults are read from it, so skill totals follow the sheet's formulas.

### As a table's converter script

```
node tools/roll20-tormenta20/convert.mjs <tormenta20.html> --script tormenta20-converter.js
```

writes the same conversion as one self-contained script (the sheet's formulas inlined, and which sheet it is). Add it in
Game master panel → System → Sheets, and players can give their tokens the Roll20 export as it is
(docs/sheet-converter-script.md). The part of `convert.mjs` between `core:` and `core end` goes into it as is, so keep
that part free of Node (`fs`, `path`).

Each script is made for one of the two sheets; a table playing with exports of both adds both, and each script's
`accepts(data)` takes only its own sheet's exports:

- `tormenta20-Roll20-converter.js` — from the older sheet's HTML (`oldSheet = true`): attributes are scores, modifier worked out.
- `tormenta20-jogo-do-ano-Roll20-converter.js` — from Jogo do Ano's HTML (`oldSheet = false`): attributes are already modifiers (e.g. the
  Bravos e Destemidos characters: FOR 0, DES 5 on Roll20 come in as +0, +5).

`sheetModel(doc)` tells them apart by the export: the older one stores `defesadestreza` (or `for_mod_fake`,
`equipweight`); Jogo do Ano's `fakefor`, `cstype`, `modatributodefesa`, `equipslot` or `menace_*`; failing those, scores
average around 10 and modifiers around 2. Converting from the command line warns when an export is from the other sheet.

## What maps where

| CriticalTable | Roll20 |
|---|---|
| Personagem | as the Tormenta20 model sheet: Jogador `playername`, Raça `trace`, Origem `torigin`, Classe `tlevel` (each even when empty), Nível `charnivel` and Experiência `xp` (Jogo do Ano; said in the chat). Atributo-chave: `=%<attribute>` (Jogo do Ano: `cdatributo`; older sheet: the attribute its spells' CDs name most, else the highest of Int/Sab/Car) |
| PV / PM | `vida` / `vidatotal + vidatemp`, `mana` / `manatotal + manatemp` |
| Defesa | a formula, `=10+%Destreza+%{Armadura e Escudo.Defesa}+N` (the attribute when Roll20 counts it; N the rest), so taking off the armor lowers it; Roll20's parts in its `text`: 10 + `armaduradefesa1` + `armaduradefesa2` + `defesaoutros` + an attribute. Older sheet: Destreza when `defesadestreza` is Sim (1, the default). Jogo do Ano: `modatributodefesa` (Destreza by default) when `defesaatributo` is 1 |
| CD de magia | Jogo do Ano only: `cdtotal` formula |
| Atributos | numbers. Older sheet: the score, modifier = floor(score / 2) − 5 (9 → −1, 26 → +8). Jogo do Ano: the value is the modifier |
| Perícias | `parts`: the attribute (`of` its Atributos entry), ½ nível, treino (a box, ticked when trained), outros, on Acrobacia, Furtividade and Ladinagem the penalty of the armor and shield worn (a formula on their Penalidade column), and any other adjustment (`carga`: the load's); the table adds them up, so a changed attribute or ticked box moves the total. ½ nível and treino are formulas on `%Nível`, so a new level moves every skill. Iniciativa is `kind: initiative` |
| Ataques | `kind: Ataque` (the system's attack kind, its fields as columns; the kind rolls hit and damage): Bônus Ataque `bonusataque`; Dano `danoataque` (the weapon's: a critical multiplies its dice); Dano Extra `dadoextraataque` + `danoextraataque` as written (`1d8+1d8+4`, a formula the player may edit; added once); Atributo no dano; Crítico `margemcriticoataque`; Multiplicador `multiplicadorcriticoataque`; Perícia utilizada the skill of `ataquepericia`; Tipo de Dano; Alcance; text `ataquedescricao`. One with no dice is the hit alone (its own steps). Divider rows are skipped |
| Habilidades, Poderes | `kind: Poder`: Tipo from the name ("(Bardo 2)" → Classe, "Origem - …" → Origem, "Raça - …" → Raça, a god or Devoção → Concedido); Custo PM and Execução from Jogo do Ano's `skillpm`/`skillexecucao`, else from the text ("pode gastar uma ação de movimento e 2 PM"); Pré-requisito from "Pré-requisito: …" in the text; with a Custo PM, Dano or Cura from "N pontos de dano/vida". Rows with no letters and "--- dividers ---" get no cells. Each names its saved action (`from`, below) |
| Magias 1–5 | sections "Magias de Nº círculo" of `kind: Magia`: cells Círculo, Escola, Execução, Alcance, Duração (the system's list names: "padrão" → Padrão, "(Necromancia)" → Necromancia), Alvo or Área (linha, cone, esfera…), Resistência ("Fortitude reduz à metade" → Fortitude Metade), Dano or Cura (dice in the text before the "+N PM:" improvements). The PM cost and the save come from the kind. CD: left to the kind's (10 + ½ nível + Atributo-chave) when it's that; otherwise the older sheet's `spellcd` as a formula (`[[12+@{metade_do_nivel}+@{int_mod}]]` → `=12+floor(%Nível/2)+%Inteligência`), Jogo do Ano's `=%{CD de magia}+spellcd`. "-" counts as none. All five sections are there, empty ones too, to add spells to. Each names its saved action (`from`) |
| Armadura e Escudo | `kind: Armadura`: one entry each for `armadura1` and `armadura2`, when there are, by the item's own name, ticked (its bonuses count): Tipo, Defesa, Penalidade; Espaços to fill in |
| Equipamento | `repeating_equipment` (addable): cells Quantidade (`equipquantity`) and Espaços (`equipweight` on the older sheet, `equipslot` on Jogo do Ano; totaled), Vestido unticked. Personagem has Carga (all the Espaços and the coins' Peso rounded down, out of 10 + 2 × Força) and Itens vestidos (out of 4) |
| Dinheiro | one entry a coin (addable, for a campaign's own): T$ `ts`, TO$ `to` in Quantidade, one that isn't a number in the entry's text. Por espaço: how many take one space, blank is 1000. Peso = Quantidade / Por espaço, totaled. Joias `joia`, when there are, as text (no weight) |
| Notes | proficiencies, `charnotes`, the Roll20 macros (not imported as rolls) |

Tabs: Personagem (with Atributos, Armadura e Escudo, Deslocamento, Proficiências), Perícias, Ataques, Poderes (with
Habilidades), Magias (by círculo), Itens (Equipamento, Dinheiro); the notes get their own, the last.

### Powers and spells from the system

Each power and spell names the system's saved action it is (`from`, docs/character-sheet-json.md), its name cleaned of
what players add on Roll20: "Nv2: Autoridade 1PM" → Autoridade, "Treinamento: Zelo" → Zelo, "Médico de Campo - Origem" →
Médico de Campo, "Bola de fogo (Mago 5) *" → "Bola de fogo (Arcanista)" (a class in parentheses is kept, as the classes'
powers of one name have it: "Conhecimento Mágico (Arcanista)"; Mago, Bruxo and Feiticeiro are Arcanista). At a table whose
system has it, the entry's fields, steps and text are the saved action's; elsewhere the cells read here stay. The table
finds it by name, without accents, without the label's prefix ("Julgamento Divino: Zelo") and loosely ("Tentáculos de
Trevas"), of the section's kind only. On the sample sheets, about 6 in 10 are found; the rest are items, notes and
homebrew written as powers.

Recomputed instead of trusted (sheet-worker values, often stale or duplicated in exports — Roll20 then shows modifiers
of 0): attribute modifiers, `bonus_treino` (2 / 4 from level 7 / 6 from level 15 / 8 from level 22),
`penalidades_armadura`, the older sheet's load penalty (2 when Carga is over 3 × the Força score), Defense. Temporary
buffs and conditions count as 0. A training box never ticked on Roll20 isn't in the export at all; it counts as unticked (0), not as the box's
value (1). A Defense that differs from the stored one is printed so it can be checked.
