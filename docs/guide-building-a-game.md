# Building a game, step by step

This guide builds a small **D&D 5th edition** game from the free SRD 5.1: its rules in the **System workshop**, then a level 3
Fighter and a level 3 Wizard in the **Sheet workshop**, two monsters, and a fight at the table. Each step names the tab and the fields to fill
in, then shows the JSON that step writes in the system file.

The finished files are in [`docs/examples`](examples/):

| File | What it is |
| --- | --- |
| [`dnd5e-system.json`](examples/dnd5e-system.json) | The rules: all the steps below |
| [`dnd5e-fighter.json`](examples/dnd5e-fighter.json) | Bruna Ironhand, Human Fighter (Champion) 3 |
| [`dnd5e-wizard.json`](examples/dnd5e-wizard.json) | Ilyra Vance, Human Wizard (Evocation) 3 |
| [`dnd5e-goblin.json`](examples/dnd5e-goblin.json) | A goblin: a simple monster |
| [`dnd5e-adult-red-dragon.json`](examples/dnd5e-adult-red-dragon.json) | An adult red dragon: two damage types, a breath, legendary actions |
| [`dnd5e-2014-monsters`](examples/dnd5e-2014-monsters/) | The SRD's 317 monsters and NPCs, one sheet each, ready to drop on a token |
| [`dnd5e-2024-system.json`](examples/dnd5e-2024-system.json) | The 2024 rules (SRD 5.2.1), whole: see [The 2024 rules](#the-2024-rules) |
| [`dnd5e-2024-fighter.json`](examples/dnd5e-2024-fighter.json), [`-wizard`](examples/dnd5e-2024-wizard.json), [`-goblin`](examples/dnd5e-2024-goblin.json), [`-adult-red-dragon`](examples/dnd5e-2024-adult-red-dragon.json) | The same four creatures by the 2024 rules |
| [`dnd5e-2024-monsters`](examples/dnd5e-2024-monsters/) | The SRD 5.2.1's 330 monsters and NPCs, one sheet each |
| [`pathfinder2-system.json`](examples/pathfinder2-system.json) | Pathfinder 2e, from the Player Core: see [Pathfinder 2e](#pathfinder-2e) |

They're also on each workshop's **Shelf**, under **Ready-made**: **Try it** opens one right away, **Clone** saves a copy in your cloud to edit. You can open them in the workshops with **Open file** and follow along, or start from **New** and build it yourself. Every
field is explained in [System files](system-file.md) and [Character sheets in JSON](character-sheet-json.md).

> In a hurry? Load `dnd5e-system.json` on a table (**Game master panel → System → Saved systems**, where you can also drop it),
> drop the two sheets on two tokens, and skip to [At the table](#13-at-the-table).

---

## Part 1 · The rules (System workshop)

Open **Profile → Create → System workshop**, then click **New**. The tabs, left to right, are the steps below.

### 1. Basics

Give the game a name and say how distances work. 5e measures in feet, and a diagonal square counts as one square.

- **Name**: `D&D 5e (SRD 5.1)`
- **Measuring** → **Unit**: *Feet* · **A diagonal counts as**: *one square*

```json
"name": "D&D 5e (SRD 5.1)",
"measures": { "unit": "ft", "diagonals": "one" }
```

### 2. Rolls

5e rolls one d20, adds a modifier and compares the total with a number: an AC, or a save DC. It has advantage and
disadvantage, and no exploding dice.

- **Main die**: d20 · **How many dice**: 1 · the total counts
- **Advantage and disadvantage**: on
- **Criticals**:
  - **Critical when the d20 shows**: 20, with *Use the sheet's range if wider* on. A Champion crits on 19.
  - **Critical damage**: *Multiply the dice, not bonus or extra*, with **Critical multiplier** at 2
  - A natural 1 always misses, and a natural 20 always hits.
  - *Also multiply damage added by effects* is on (Hex, Divine Favor…). It covers an attack's own second damage too, like the fire in a dragon's bite.
  - **Effects every critical applies** and **Damage type on a critical** stay empty: 5e has no such rule. A game where criticals always bleed names its
    effect here; an attack with its own on a critical uses its own.

```json
"rolls": { "way": "total", "count": 1, "die": 20, "advantage": true, "luck": "cancel", "explode": false },
"criticals": { "threat": 20, "sheetThreat": true, "effect": "dice", "times": 2, "sheetTimes": false,
               "confirm": false, "missOn1": true, "hitOnBest": true, "extra": true }
```

**Turns** live on this tab too. Each 5e turn has a move, an action, a bonus action and a reaction. *Warn* tells you when a token
goes over them; it doesn't stop it.

- Mode *Warn* · moves 1 · actions 1 · bonus 1 · reactions 1 · speed from the resource **Speed**

```json
"turns": { "mode": "warn", "moves": 1, "actions": 1, "bonus": 1, "reactions": 1,
           "movesAsActions": false, "actionsAsMoves": true, "splitMoves": true, "speed": "Speed" }
```

### 3. Resources

Resources are the numbers on a token: bars like HP, and single values like AC. Make them before Damage, because damage and
defense pick them from a list. A sheet entry with the same name fills the token's resource. That's how the sheets below set
HP and AC.

Click **＋ Add resource** for each:

| Resource name | Kind | Why |
| --- | --- | --- |
| HP | Bar: now / max | Hit points. Damage lands here. Pinned. |
| Temp HP | Bar: now / max | Temporary hit points. Damage takes these first. |
| AC | Single value | Armor Class: what an attack has to reach. Pinned. |
| Speed | Single value | Feet per move |
| Slot 1 … Slot 9 | Bar: now / max | Spell slots. A wizard 3 has 4 and 2. |
| Pact slots | Bar: now / max | A warlock's |
| Hit Dice | Bar: now / max | Spent on a short rest |
| Second Wind | Bar: now / max | The fighter's once-per-rest heal |
| Rage, Bardic Inspiration, Channel Divinity, Wild Shape, Ki, Lay on Hands, Sorcery Points | Bar: now / max | The other classes' uses and points |
| Legendary actions, Legendary Resistance | Bar: now / max | Monsters and NPCs |

Slots are for every kind of token: a lich casts too. Pact slots, Hit Dice and the classes' resources are for characters and NPCs.
A token shows only the ones its sheet has. If a token's kind can't have a resource, its actions don't charge it.

```json
"resources": [
  { "name": "HP", "color": "#e53935", "kind": "bar", "target": true, "pinned": true },
  { "name": "Temp HP", "color": "#fdd835", "kind": "bar", "target": true },
  { "name": "AC", "color": "#43a047", "kind": "value", "pinned": true },
  { "name": "Speed", "color": "#4caf50", "kind": "value" },
  { "name": "Slot 1", "color": "#1e88e5", "kind": "bar", "for": ["pc", "npc", "monster"], "pinned": true },
  ...
]
```

### 4. Damage

This tab says how an attack lands.

- **Attacks against**: *AC* · **Hits when the attack is**: *Equal or higher*
- **Damage types**: acid, bludgeoning, cold, fire, force, lightning, necrotic, piercing, poison, psychic, radiant, slashing,
  thunder. Leave the elements empty: 5e has one list.
- **Damage after a save**: *half*. Dexterity half on a Burning Hands. **Effects after a save**: *none*.
- **Each target rolls its own save** (`saveBy`): the roll's pop-up has *Roll all saves*.
- **Attack rolls from**: `Melee attack`, `Ranged attack`, `Finesse attack`, `Spell attack`. These are the sheet entries an attack can roll with,
  so the pop-up offers them.
- **Damage adds from**: `STR` … `CHA`. **Saving throws with**: `Strength save` … `Charisma save`.
- **Damage goes through (in order)**: *Temp HP*, then *HP*.
- **Rules** that come with an effect: *Fire resistance* halves fire damage (resist 50 %), *Fire immunity* takes it all off,
  *Fire vulnerability* doubles it (100 %). The file has the three for every damage type. Name each after the effect you make in step 6.

```json
"targets": {
  "players": "apply", "defense": "AC", "beats": "ge", "margin": 0,
  "types": ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing",
            "poison", "psychic", "radiant", "slashing", "thunder"],
  "elements": [], "save": "half", "saveEffects": "none", "saveBy": "targets",
  "attackFrom": ["Melee attack", "Ranged attack", "Finesse attack", "Spell attack"],
  "damageFrom": ["STR", "DEX", "CON", "INT", "WIS", "CHA"],
  "saveFrom": ["Strength save", "Dexterity save", "Constitution save",
               "Intelligence save", "Wisdom save", "Charisma save"],
  "soak": ["Temp HP", "HP"],
  "rules": [{ "name": "Fire resistance", "kind": "resist", "types": ["fire"], "value": 50 },
            { "name": "Fire immunity", "kind": "immune", "types": ["fire"] },
            { "name": "Fire vulnerability", "kind": "vuln", "types": ["fire"], "value": 100 }, ...],
  ...
}
```

### 5. Health

**Death & Faint** says when a token goes down. A character falls unconscious at 0 HP, and dies when the damage past 0 reaches
their maximum. Monsters and NPCs simply die at 0.

| | Faints at | Dies at |
| --- | --- | --- |
| Players' characters | `0` | `-%HP.max` |
| NPCs, monsters | | `0` |

```json
"down": { "pc": { "faint": "0", "dead": "-%HP.max" },
          "npc": { "faint": "", "dead": "0" }, "monster": { "faint": "", "dead": "0" } }
```

### 6. Effects

Effects are what stays on a token: conditions, buffs, spells that last. Click **New effect** for each.

| Effect name | What to fill in |
| --- | --- |
| Grappled | **Turn**: moves set to 0 |
| Restrained | the same · *Attack rolls* and *Dexterity save* worse · attacks at it better |
| Incapacitated | **Turn**: actions, bonus and reactions set to 0 |
| Stunned, Paralyzed | **Includes**: Incapacitated (Paralyzed: moves 0 too) · attacks at it better · Strength and Dexterity saves −99, so they fail |
| Unconscious | the same · **Includes**: Incapacitated, Prone |
| Dying | **Includes**: Unconscious · **Roll each turn**: `1d20` (the death save) |
| Blessed | +`1d4` to *Attack rolls* and to each save · **Duration**: 10 · **Group**: Bless |
| Mage Armor | **Damage taken** / resources: AC +3 while it lasts · lasts the *scene* |
| Shield | AC +5 while it lasts · **Duration**: 1 |
| Petrified | like Paralyzed · can't be *Poisoned* · its rule halves all damage |
| Exhaustion 1 … 6 | *Ability checks* worse; from 3, *Attack rolls* and *Saves* too; from 5, moves set to 0 · **Group**: Exhaustion · applied again, it becomes the next one |
| Invisible | *Attack rolls* better · attacks at it worse |
| Dodging | *Dexterity save* better · attacks at it worse · **Duration**: 1 |
| Concentration | ends when damage makes its bearer fail a Constitution save |
| Charmed, Deafened | nothing: a reminder on the token |
| Fire resistance, Fire immunity… | nothing more: their rules are on the Damage tab |
| Blinded | *Attack rolls* worse · attacks at it better |
| Frightened, Poisoned | *Attack rolls* and *Ability checks* (a list, step 7) worse |
| Prone | *Attack rolls* worse · *melee* attacks at it better, *ranged* worse |
| Hunter's Mark | attacks at it: +`1d6` damage, only from whoever put it on |

```json
{ "name": "Blessed", "duration": 10, "group": "Bless",
  "mods": [{ "rollable": "Attack rolls", "value": "1d4" }, { "rollable": "Strength save", "value": "1d4" }, ...] },
{ "name": "Mage Armor", "duration": "scene", "mods": [], "res": [{ "resource": "AC", "value": 3, "when": "while" }] },
{ "name": "Incapacitated", "mods": [], "turn": [{ "part": "actions", "value": 0, "set": true }, ...] }
```

**Better** and **worse** are 5e's advantage and disadvantage: the roll pop-up opens with them set, and says which effect did it.
One of each and it's a plain roll (**Rolls** → *More than one*: *One of each cancels out*).

```json
{ "name": "Prone", "mods": [{ "rollable": "Attack rolls", "value": 0, "luck": "worse" },
  { "rollable": "melee", "value": 0, "luck": "better", "at": true }, { "rollable": "ranged", "value": 0, "luck": "worse", "at": true }] }
```

Some poisons do more to who fails by 5: that's a **degree** of the save (Rolls tab), *Fails by 5 or more*. *Drow poison* in the
library leaves its target asleep at that degree, and only poisoned otherwise.

### 7. Actions

Actions are what a sheet entry *does* when clicked. A **kind** is a template that sets the fields and steps once, and every
weapon or spell of that kind just fills the fields in. This is the biggest step: take it one block at a time.

#### Lists

Make the **Lists** first, so the fields can pick from them. Under **List**, add each **Option**; a **Number** is what it's
worth in formulas. A range's number is its distance.

| List | Options |
| --- | --- |
| Activation | Action, Bonus action, Reaction, No action, 1 minute … 24 hours |
| Range | Self 0, Touch 5, Melee 5, Reach 10, 20/60 ft 20, 30 ft 30, 60 ft 60, 80/320 ft 80, 120 ft 120, 150/600 ft 150 |
| Slot | Slot 1 … Slot 9, Pact slots: the resources' names |
| School | the eight schools of magic |
| Save | None, Strength negates, Dexterity half, Dexterity negates, Constitution half, … |
| Hands | One hand, Two hands |
| Saves | the six saves (for effects) |
| Ability checks | STR, DEX, … CHA, Initiative and the 18 skills (for effects: *Poisoned* makes them all worse) |

**Save** has two **Columns** that say what each option means: *Save* (the sheet's entry) and *On a success* (`half`, or `none`
when a success avoids it all). The first must be spelled as on the sheets: `Dexterity save`.

```json
{ "name": "Save",
  "columns": [{ "name": "Save", "kind": "save" }, { "name": "On a success", "kind": "outcome" }],
  "options": [{ "name": "None" },
    { "name": "Dexterity half", "cells": { "Save": "Dexterity save", "On a success": "half" } }, ...] }
```

#### Kind 1 · Weapon

**Kinds → Kind**, **Name**: `Weapon`. Add these **Fields**:

| Field | Type | From | Default | Role |
| --- | --- | --- | --- | --- |
| Attack with | From a list | The game's *Attack rolls* | Melee attack | |
| Bonus | Number | | 0 | |
| Damage | Formula | | | |
| Damage type | From a list | The game's *Damage types* | | Damage type |
| Extra damage | Formula | | | |
| Extra type | From a list | The game's *Damage types* | | |
| Hands | From a list | Hands | One hand | |
| Properties | Text | | | |
| Range | From a list | Range | Melee | Range |
| Crit | Number | | 20 | Critical range |
| Weight | Number | | | |
| Cost | Text | | | |
| Effect | From a list | The game's *Effects* | | |

Then two **Steps**:

1. **Attack**: **Hit** `%{Attack with}+%Bonus` (the attack roll picked) · **Dice or formula** `%Damage` · **Extra damage**
   `%{Extra damage}`, of type `%{Extra type}`: a flaming sword's fire, resisted apart from the blade
2. **Effect**: **Label** `%Effect`

A step that names a field the weapon left empty is skipped. A sword with no *Effect* just attacks.

```json
{ "name": "Weapon",
  "fields": [
    { "name": "Attack with", "type": "choice", "list": "@attacks", "default": "Melee attack" },
    { "name": "Bonus", "type": "number", "default": "0" },
    { "name": "Damage", "type": "formula" },
    { "name": "Damage type", "type": "choice", "list": "@damage", "role": "type" },
    { "name": "Extra damage", "type": "formula" },
    { "name": "Extra type", "type": "choice", "list": "@damage" },
    { "name": "Hands", "type": "choice", "list": "Hands", "default": "One hand" },
    { "name": "Range", "type": "choice", "list": "Range", "default": "Melee", "role": "range" },
    { "name": "Crit", "type": "number", "default": "20", "role": "threat" },
    ...,
    { "name": "Effect", "type": "choice", "list": "@effects" }
  ],
  "steps": [{ "do": "atk", "hit": "%{Attack with}+%Bonus", "dice": "%Damage",
              "extra": "%{Extra damage}", "extraType": "%{Extra type}" },
            { "do": "effect", "label": "%Effect" }] }
```

The library holds the SRD's weapons. A versatile weapon used with two hands and a weapon that can be thrown have an entry of
their own: *Longsword (two hands)*, *Dagger (thrown)*. Finesse weapons roll with *Finesse attack*, a line the sheet needs.
The *Net* only puts an effect on: its pop-up starts with **No damage** ticked.

#### Kind 2 · Spell

A spell may roll to hit (Fire Bolt), call for a save (Burning Hands), simply hit (Magic Missile), heal, or put an effect on.
One kind covers them all: each step only runs when its field is filled in.

| Field | Type | From | Default | Role |
| --- | --- | --- | --- | --- |
| Level | Number | | | |
| School | From a list | School | | |
| Slot | From a list | Slot | | |
| Casting time | From a list | Activation | Action | |
| Range | From a list | Range | | Range |
| Components | Text | | | |
| Duration | Text | | | Effects last |
| Ritual | Text | | | |
| Save | From a list | Save | | Resistance |
| DC | Formula | | `8+%Proficiency+%Spellcasting` | DC |
| Attack | From a list | The game's *Attack rolls* | | |
| Hit damage | Formula | | | |
| Damage | Formula | | | |
| Damage type | From a list | The game's *Damage types* | | Damage type |
| Healing | Formula | | | |
| Effect | From a list | The game's *Effects* | | |
| Classes | Text | | | |

**Steps**, in order:

1. **Attack** · **Hit** `%Attack` · **Dice** `%{Hit damage}`. A spell attack, like Fire Bolt.
2. **Attack** · **Dice** `%Damage`, with no **Hit**. Damage with no roll to hit: a save spell, or Magic Missile.
3. **Heal** · **Dice** `%Healing`
4. **Effect** · **Label** `%Effect`

**Costs**: one line pays for every level, because the *Slot* field names the resource: **Pays with** `%Slot` · **Formula** `1`.
A cantrip leaves **Slot** empty, so it costs nothing. A warlock's spells say *Pact slots*.

```json
"costs": [{ "resource": "%Slot", "formula": "1" }]
```

The file's library has all 319 spells of the SRD, each with its full text: pick them with **+ From the system…** in a spell
section. What is simple rolls by itself (attacks, saves, damage, healing, effects with fixed numbers); the rest is read and
played by the table.

**By the slot spent**: each option of the *Slot* list has its level as **Value**, so a formula can use `%Slot`. *Aid*'s effect
gives `%Slot*5-5` HP; *Spiritual Weapon* rolls `1d8*floor(%Slot/2)+%Spellcasting`. *Pact slots* has no value: on a warlock's sheet, write the slot's level in place of `%Slot`.

**A spell with nothing to roll** (*Detect Magic*, *Teleport*): the speech balloon beside it says its text and opens the cast
panel. **Cast** spends the slot and starts the concentration.

**Until your next turn**: an effect counts down at the end of its bearer's turns, so *Guiding Bolt*'s and *True Strike*'s last 2, to
reach the caster's next turn. Take them off by hand if they stay too long.

#### Kind 3 · Feature

Class features, race traits, backgrounds, feats: Second Wind, Action Surge, a rest.

| Field | Type | From | Default |
| --- | --- | --- | --- |
| Activation | From a list | Activation | Action |
| Uses | Text | | |
| Healing | Formula | | |
| Damage | Formula | | |
| Effect | From a list | The game's *Effects* | |
| Says | Text | | |

**Steps**: **Heal** `%Healing` · **Attack** `%Damage` · **Effect** `%Effect` · **Say** `%Says`. No kind costs: each feature
pays its own (Second Wind costs 1 *Second Wind*).

The library holds the SRD's 12 classes, with one subclass each, its races, the Acolyte and the Grappler, all with their text. *Fighter (class)*
and *Elf (race)* hold the summary; each feature is an entry. The simple ones work: *Rage* spends a use and adds its damage, *Fast Movement*
adds to Speed. Choices, levels and the rest are in the text.

#### Kind 4 · Item

Gear, potions, magic items. It needs three more lists: **Item type** (Gear, Ammunition, Potion, Wondrous item…),
**Rarity** and **Attunement**.

| Field | Type | From | Role |
| --- | --- | --- | --- |
| Type | From a list | Item type | |
| Rarity | From a list | Rarity | |
| Cost | Text | | |
| Weight | Number | | |
| Attunement | From a list | Attunement | |
| Charges | Number | | |
| Spends | Number | | |
| Healing | Formula | | |
| Damage | Formula | | |
| Damage type | From a list | The game's *Damage types* | Damage type |
| Save | From a list | Save | Resistance |
| DC | Formula | | DC |
| Effect | From a list | The game's *Effects* | |

**Steps**: **Heal** `%Healing` · **Attack** `%Damage` · **Effect** `%Effect`. A step whose field is empty is left out, so a
backpack rolls nothing and a potion heals.

**Takes from the sheet**: amount `%Spends`, column `Charges, Quantity`, its own row. A potion with *Spends* 1 loses one of its Quantity; a
wand with *Charges* 7 loses a charge; a backpack, with *Spends* empty, loses nothing. In *Weapon*, add a field **Ammunition** of the type
**Row of the sheet** (rows of *Item* whose *Type* is *Ammunition*) and the same rule with the amount `1`, paid by the row in *Ammunition*.
One *Arrows (20)* is a single item with *Charges* 20. **Ammo and charges**, above the kinds, says what happens when they run out: nothing
is counted, only counted, a warning, or players are stopped.

A magic item that changes the sheet is a library entry with a *passive*: *Cloak of Protection*, *Gauntlets of Ogre Power*.

The library holds the SRD's equipment and magic items, with their text. Only simple things are automated: healing, damage, saves,
one effect, fixed bonuses, charges. How they come back is in the text.

#### Kinds 5 and 6 · Armor, Magic bonus

**Armor** has a box (worn or not) and no steps. Fields: Type (a list: Light, Medium, Heavy armor, Shield), Armor Class (text),
Needs STR, Stealth, Weight, Cost. In the library each one has a *passive*: *Chain mail* is `AC = 16`, *Leather armor*
`AC = 11+%DEX`, *Shield (item)* `AC +2`.

**Magic bonus** is what goes *on* a weapon, an armor or a shield: *+1 weapon*, *+2 armor*. Its **Fits** field says on which.
Open the weapon's row and pick it under **+ Modification…**.

#### Kind 7 · Monster action

A stat block's lines, with the numbers as printed. One line may hit, ask for a save, or both.

| Field | Type | From | Role |
| --- | --- | --- | --- |
| Hit | Number | | |
| Damage, Extra damage | Formula | | |
| Damage type | From a list | The game's *Damage types* | Damage type |
| Extra type | From a list | The game's *Damage types* | |
| Range | From a list | Range | Range |
| Save | From a list | Save | Resistance |
| DC | Number | | DC |
| Save damage, Healing | Formula | | |
| Effect | From a list | The game's *Effects* | |
| Duration | Text | | Effects last |
| Legendary | Number | | |

**Costs**: *Legendary actions*, `%Legendary`. The first step doesn't ask for the save; the second is the damage the save halves.

When one save covers both the damage and the effect, give that line its own step. The dragon's *Wing Attack*:

```json
"action": { "steps": [{ "do": "atk", "dice": "%{Save damage}", "effect": "%Effect" }] }
```

```json
"costs": [{ "resource": "Legendary actions", "formula": "%Legendary" }],
"steps": [
  { "do": "atk", "hit": "%Hit", "dice": "%Damage", "extra": "%{Extra damage}", "extraType": "%{Extra type}", "save": false },
  { "do": "atk", "dice": "%{Save damage}" },
  { "do": "heal", "dice": "%Healing", "save": false },
  { "do": "effect", "label": "%Effect" }
]
```

> **Action builder** at the bottom of the tab tries an action out with the sheet you pick: what it rolls, its DC, its
> cost. **Copy as sheet entry** gives the JSON of one entry.

### 8. Sheets (models)

A model is the empty sheet a new character starts on ("+ Empty sheet" when adding a token). Make the Fighter in Part 2 first,
then come back here: add it as a model for players' characters, and it's saved with its values cleared. The example file has
two: *Character*, and *Monster* for monsters and NPCs.

```json
"models": [{ "title": "Character", "for": ["pc"], "sheet": { "format": "criticaltable-sheet", "sections": [...] } },
           { "title": "Monster", "for": ["monster", "npc"], "sheet": { ... } }]
```

### 9. Save it

**Save** keeps it in your library, **Download** gives you the `.json`, and **Share on the shelf** lets others clone it. Load
it on a table from **Game master panel → System → Saved systems → Load**.

---

## Part 2 · The characters (Sheet workshop)

Open **Profile → Create → Sheet workshop** and click **New**. Write `D&D 5e (SRD 5.1)` as **System**, and in **Rules from**
pick the system file you saved: kind sections and their lists come from it. The **Builder** tab adds sections with **Add:**. **Layout** moves and resizes the sections and picks their colours and text size.
**Preview** shows the sheet as the table will.

### 10. A level 3 Fighter

Build it top to bottom: each part uses the entries above it. Each section names its **Tab**: Main, Combat, Features, Items,
Background. Give a section with long texts the whole width.

**Character**: a *Section*, **Per row** 2.

| Name | Kind | Value / Roll |
| --- | --- | --- |
| Class | Text | Fighter (Champion) |
| Level | Number | 3 |
| Proficiency | Number | `=2+floor((%Level-1)/4)` (gives 2) |

**Ability scores**: Strength 16, Dexterity 14, Constitution 15, Intelligence 9, Wisdom 13, Charisma 11.

**Modifiers**: one entry per ability, short names, so formulas can say `%STR`:

| Name | Value | Roll |
| --- | --- | --- |
| STR | `=floor((%Strength-10)/2)` | `+floor((%Strength-10)/2)` |
| DEX | `=floor((%Dexterity-10)/2)` | `+floor((%Dexterity-10)/2)` |
| … | | |

> A roll can't name its own entry (`STR` rolling `+%STR` is a loop). Write the formula again.

**Saving throws**: each entry adds up two **Parts**: the modifier, and the proficiency bonus as an **On/off box**. Tick it on
for the class's saves (Fighter: Strength and Constitution).

```json
{ "label": "Strength save", "parts": [
  { "label": "STR", "of": "STR" },
  { "label": "proficient", "value": "=%Proficiency", "check": true, "on": true } ] }
```

**Skills** work the same way: Athletics (STR), Perception (WIS), Intimidation (CHA)…

**Attacks**: rolls the system's *Attack rolls from* names. A caster has a third, *Spell attack*, on the Spells tab.

| Name | Roll |
| --- | --- |
| Melee attack | `+%STR+%Proficiency` |
| Finesse attack | `+max(%STR,%DEX)+%Proficiency` |
| Ranged attack | `+%DEX+%Proficiency` |

**Health and defense**: entries named after the resources, so the token takes them: HP 28 / 28, Temp HP 0, AC `=10+%DEX` (unarmored: the
section *Armor* changes it), Speed 30, Hit Dice 3 / 3, Second Wind 1 / 1. **Initiative** goes here too: kind *Initiative*, roll `+%DEX`.

**Weapons**: a section with **Actions of** *Weapon*, and **Players add/remove** on. Its columns are the kind's fields:

| Name | Attack with | Damage | Damage type | Hands | Range | Crit |
| --- | --- | --- | --- | --- | --- | --- |
| Longsword | Melee attack | `1d8+%STR` | slashing | One hand | Melee | 19 |
| Longsword (two hands) | Melee attack | `1d10+%STR` | slashing | Two hands | Melee | 19 |
| Light crossbow | Ranged attack | `1d8+%DEX` | piercing | Two hands | 80/320 ft | 19 |

The library's Longsword crits on 20, so these are typed by hand: an entry picked from the library keeps the library's values.

**Armor**: a section with **Actions of** *Armor*. Pick Chain mail and Shield (item) from the library, each with its box on.

```json
{ "label": "Chain mail", "from": "Chain mail", "check": true, "on": true }
```

With both boxes on, AC is 18; with both off, 12.

**Class features**: a section with **Actions of** *Feature*. Pick them from the library, or type them:

- **Second Wind**: Activation *Bonus action*, Healing `1d10+%Level`. Under **Cost**, add 1 *Second Wind*.
- **Action Surge**: Activation *No action*, Says `surges: one more action this turn`
- **Short rest: spend a Hit Die**: Healing `1d10+%CON`, **Cost** 1 *Hit Dice*
- **Fighting Style: Dueling**: a *passive*. It adds 2 to the damage of every *Weapon* whose *Hands* is *One hand*.

```json
{ "label": "Fighting Style: Dueling",
  "passive": { "kind": "Weapon", "field": "Hands", "is": "One hand", "step": "atk", "dice": "2" } }
```

`"perDie": "1"` in place of `"dice"` adds 1 for each die of the weapon's own damage. An action's options have it too, as *Added per die*.

**Equipment**: a section with **Actions of** *Item*, and **Players add/remove** on. Give it four columns of its own: **Quantity**
(a number; empty counts as 1), **Charges** (a number), **Weight**, and **Total**, `=%Quantity*%Weight`, added up. Pick the entries from the library: two Potions of Healing, bolts, a backpack and rations.
The crossbow's **Ammunition**, in *Weapons*, then offers the bolts.

A passive may also change the sheet's own numbers: *Cloak of Protection* in the library is `AC, Saving throws +1`, and *Gauntlets of
Ogre Power* `Strength = max(%Strength,19)`. Make the entry a box to take the item off.

Check it in **Preview**: the Longsword hits at +5 for `1d8+3` plus Dueling's 2, crits on 19, and the two-handed one gets no +2.

### 11. A level 3 Wizard

Copy the Fighter's top sections and change the numbers: Strength 8, Dexterity 14, Constitution 14, Intelligence 16,
Wisdom 12, Charisma 10. Proficient saves are Intelligence and Wisdom. HP 20. AC is 12, with no armor.

The spells have a tab of their own, **Spells**:

- **Spellcasting**: `=%INT` (3). The kind's DC becomes 8 + 2 + 3 = **13**. *Spell attack*, roll `+%Spellcasting+%Proficiency`, is **+5**.
- **Cantrip dice**: `=1+floor((%Level+1)/6)`: 1, then 2 at level 5, 3 at 11, 4 at 17.
- **Slot 1** 4 / 4, **Slot 2** 2 / 2.
- A section per spell level (Cantrips, Level 1, Level 2), each with **Actions of** *Spell*:

| Name | Slot | Range | Save | Attack | Hit damage | Damage | Type | Effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fire Bolt | | 120 ft | | Spell attack | `1d10*%{Cantrip dice}` | | fire | |
| Magic Missile | Slot 1 | 120 ft | | | | `3d4+3` | force | |
| Burning Hands | Slot 1 | Self | Dexterity half | | | `3d6` | fire | |
| Shield | Slot 1 | Self | | | | | | Shield |
| Mage Armor | Slot 1 | Touch | | | | | | Mage Armor |
| Scorching Ray | Slot 2 | 120 ft | | Spell attack | `2d6` | | fire | |

Fire Bolt has no Slot, so it costs nothing. Burning Hands costs 1 *Slot 1* and asks for a DC 13 Dexterity
save. Scorching Ray costs 1 *Slot 2*.

**Casting at a higher level** (upcasting): give the spell an **Option** that moves its *Slot* one up and adds the dice. Taken
twice, Burning Hands pays *Slot 3* and rolls `5d6`.

```json
"action": { "options": [{ "name": "Higher slot", "fields": { "Slot": "+1" }, "dice": "1d6", "max": 8 }] }
```

### 12. Monsters

A monster's sheet has no tabs. **Health and defense**, **Ability scores**, **Modifiers** and **Saving throws** are as the
characters', then **Traits** and **Actions** with **Actions of** *Monster action*. A dragon has **Legendary options** too:
the same kind, with *Legendary* filled in.

| Name | Hit | Damage | Extra | Save | DC | Save damage | Effect | Legendary |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bite | 14 | `2d10+8` piercing | `2d6` fire | | | | | |
| Fire Breath | | | | Dexterity half | 21 | `18d6` fire | | |
| Frightful Presence | | | | Wisdom negates | 19 | | Frightened | |
| Wing Attack | | | | Dexterity negates | 22 | `2d6+8` bludgeoning | Prone | 2 |

The SRD's 317 are ready in [`dnd5e-2014-monsters`](examples/dnd5e-2014-monsters/), and all together in a [bestiary file](bestiary-file.md). Those that cast have **Spellcasting**, **Spell slots** and
**Spells** too, with the DC printed in the stat block.

**Save**, or **Download**, each sheet. To keep many together, bring them to the **Bestiary workshop** (Profile -> Create): the table's
**Bestiary** page then finds them by name or keyword and adds as many as you choose. The system names its bestiaries in **Sheets -> Bestiaries**: links, or files shared on the bestiary shelf.

---

## Part 3 · Playing

### 13. At the table

1. Load the system: **Game master panel → System → Saved systems → Load**, or drop `dnd5e-system.json` there.
2. Make a token for each character and drop its sheet on it. A player can also make theirs first, in **Profile -> Characters**, from this table's rules. HP, AC, Speed and slots fill in from the sheet.
3. Add the goblin and the dragon the same way: drop the sheet, **then** pick *Monster*, and check the size (the dragon is *Huge*).
4. **Bruna attacks.** Open her sheet and click the Longsword. The pop-up rolls +5 to hit against the goblin's AC 15, and on a hit
   `1d8+3+2` slashing. On a 19 or 20 the dice roll twice.
5. **Ilyra casts Burning Hands.** Click it: the cast panel shows the DC 13 Dexterity save and the cost of 1 Slot 1. Take *Higher
   slot* once for `4d6` and 1 Slot 2. Pick the targets, then *Roll all saves*: each takes the fire, or half on a success.
6. **The dragon bites Ilyra.** `2d10+8` piercing and `2d6` fire, each against her own resistances. **Shield** as a reaction makes
   her AC 17 until her next turn.
7. **Legendary actions.** At the end of someone's turn, use one from *Legendary options*: the bar pays for it. *Detect* rolls
   nothing: use its speech balloon, then **Cast**. Lower *Legendary Resistance*'s bar by hand.
8. **Bruna is hurt.** *Second Wind* heals `1d10+3` as her bonus action and spends her one use. A *Potion of Healing* from her
   Equipment heals `2d4+2` and takes one from its Quantity. Undoing the roll gives it back.
9. At 0 HP, a character gets *Dying*: each turn it rolls its `1d20` death save. HP goes below 0, to tell an instant death: set it
   to 0 before healing.

Turns count moves, actions, bonus actions and reactions, and warn you when a token takes one more than it has.

---

## The 2024 rules

`dnd5e-2024-system.json` is a system of its own, built with the same steps. It has the SRD 5.2.1's spells, equipment, magic items, classes, species,
backgrounds and feats; its monsters are in [`dnd5e-2024-monsters`](examples/dnd5e-2024-monsters/) and in one [bestiary file](bestiary-file.md). What differs from the steps above:

- **Exhaustion**: each level takes 2 from every d20 roll and 5 ft from Speed.
- **Weapon Mastery**: each weapon names its *Mastery*. If the character has it, set the weapon's *Effect* to **Sap** or **Slow**: a hit
  puts it on the target. The other masteries are text. *Sap* lasts one turn: remove it after the target's next attack.
- **Bloodied** is a mark with no numbers: put it on by hand at half HP.
- **Heroic Inspiration** is a resource (0 or 1), and **Focus Points** take the place of Ki.
- **Monsters** cast with no slots: *at will* or *1/day*, with the DC on each spell. They have **Bonus actions**, and Initiative as printed.
- **Immunities, resistances and vulnerabilities** are written on the monster's sheet. For the table to count them, put the effect on the
  token by hand (*Fire immunity*).
- **One effect per action**: where a stat block puts two conditions on, the second is in the text. So are effects that get worse on a
  second failure, and damage that goes on each turn.
- **Some bonuses are text only**, such as *Potent Spellcasting* and *Innate Sorcery*'s DC. *Guidance* adds its 1d4 to every ability check.

---

## Pathfinder 2e

`pathfinder2-system.json` holds the Player Core: ancestries, backgrounds, the eight classes, feats, spells, equipment, conditions and the steps to
create a character, and nothing from the book's setting. Its monsters are in [`pathfinder2-bestiary.json`](examples/pathfinder2-bestiary.json):
491 from Monster Core, with the same rules. What's good to know:

- **Critical**: 10 over the AC, or a natural 20. Saves have four degrees. *Deadly* and *fatal* are in the weapon's **On a critical**.
- **Turns** have three actions and a reaction; each spell and activity says how many it takes.
- **Multiple attack penalty**: write it as the modifier in the roll pop-up.
- **Shields**: using the shield puts *Raised shield* on you, which adds its AC.
- **Runes** go on a weapon or armor with **Mods**.
- **The fighter's weapon group**: raise the **Bonus** of those weapons by 2.
- **Weaknesses and resistances** are effects: put *Weakness* or *Resistance* on the token, with the type and the number. For a second one, use
  *Weakness 2* or *Resistance 2*. Monsters come with theirs on, seen only by the master.
- **Monster strikes**: the second and later attacks are options in the roll pop-up. Special abilities are text, with their save and damage ready to roll.
- **For the master**: resistance doubled against non-magical attacks, *magical silver* (any silver goes past it), and weaknesses to axes, water or earth.
- **Text only**: battle forms, and spells whose effect depends on choices at the table.

---

## Known limits

- **Exhaustion**: halved speed (level 2) and halved HP maximum (level 4) are for the master.
- Conditions that depend on what's in sight or how near it is: set advantage or disadvantage in the roll pop-up.
- **Several rolls in one spell** (Scorching Ray's rays): the spell rolls one; roll the others by hand.
- **A slot the character doesn't have at all** (a level 3 wizard casting with *Slot 3*) isn't refused: the spell goes through and costs nothing.
- **A magic weapon's extra dice** (Flame Tongue, Frost Brand) take the weapon's damage type; the chat shows *[fire]* or *[cold]* as a note.
- **Long spell texts** are cut in the chat; the sheet has them whole.
- **Rests**: refill slots, Hit Dice, the classes' resources and Legendary actions by hand on the token, or with a Feature that heals.

---

## Credits

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and
available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons
Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at
https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available
at https://creativecommons.org/licenses/by/4.0/legalcode.

`pathfinder2-system.json` uses text from Pathfinder Player Core © 2023 Paizo Inc., under the ORC License (paizo.com/orclicense). Its authors are
named in the file, under `credits`. `pathfinder2-bestiary.json` uses text from Pathfinder Monster Core © 2024 Paizo Inc., under the same license, with
numbers converted from the data of the Pathfinder Second Edition system for Foundry VTT. Neither is published, endorsed or approved by Paizo.

The D&D spells, items, features and monsters in the example files use the SRD's text; this guide sums the rules up in our own words.
The characters are made up.
