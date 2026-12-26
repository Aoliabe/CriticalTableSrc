# Building a game, step by step

This guide builds a small **D&D 5th edition** game from the free SRD 5.1: its rules in the **System workshop**, then a level 3
Fighter and a level 3 Wizard in the **Sheet workshop**, then a fight at the table. Each step names the tab and the fields to fill
in, then shows the JSON that step writes in the system file.

The finished files are in [`docs/examples`](examples/):

| File | What it is |
| --- | --- |
| [`dnd5e-system.json`](examples/dnd5e-system.json) | The rules: all the steps below |
| [`dnd5e-fighter.json`](examples/dnd5e-fighter.json) | Bruna Ironhand, Human Fighter (Champion) 3 |
| [`dnd5e-wizard.json`](examples/dnd5e-wizard.json) | Ilyra Vance, Human Wizard (Evocation) 3 |

You can open them in the workshops with **Open file** and follow along, or start from **New** and build it yourself. Every
field is explained in [System files](system-file.md) and [Character sheets in JSON](character-sheet-json.md).

> In a hurry? Load `dnd5e-system.json` on a table (**Game master panel → System → Saved systems**, or drop it on the table),
> drop the two sheets on two tokens, and skip to [At the table](#12-at-the-table).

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
  - *Also multiply damage added by effects* is on (Hex, Divine Favor…).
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
| Slot 1, Slot 2 | Bar: now / max | Spell slots. A wizard 3 has 4 and 2. |
| Hit Dice | Bar: now / max | Spent on a short rest |
| Second Wind | Bar: now / max | The fighter's once-per-rest heal |

```json
"resources": [
  { "name": "HP", "color": "#e53935", "kind": "bar", "target": true, "pinned": true },
  { "name": "Temp HP", "color": "#fdd835", "kind": "bar", "target": true },
  { "name": "AC", "color": "#43a047", "kind": "value", "pinned": true },
  { "name": "Speed", "color": "#4caf50", "kind": "value" },
  { "name": "Slot 1", "color": "#1e88e5", "kind": "bar", "pinned": true },
  ...
]
```

### 4. Damage

This tab says how an attack lands.

- **Attacks against**: *AC* · **Hits when the attack is**: *Equal or higher*
- **Damage types**: acid, bludgeoning, cold, fire, force, lightning, necrotic, piercing, poison, psychic, radiant, slashing,
  thunder. Leave the elements empty: 5e has one list.
- **Damage after a save**: *half*. Dexterity half on a Burning Hands. **Effects after a save**: *none*.
- **Attack rolls from**: `Melee attack`, `Ranged attack`, `Spell attack`. These are the sheet entries an attack can roll with,
  so the pop-up offers them.
- **Damage adds from**: `STR` … `CHA`. **Saving throws with**: `Strength save` … `Charisma save`.
- **Damage goes through (in order)**: *Temp HP*, then *HP*.
- A **Rule** that comes with an effect: *Fire resistance* halves fire damage (resist 50 % on fire). Name it after the effect
  you make in step 6.

```json
"targets": {
  "players": "apply", "defense": "AC", "beats": "ge", "margin": 0,
  "types": ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing",
            "poison", "psychic", "radiant", "slashing", "thunder"],
  "elements": [], "save": "half", "saveEffects": "none",
  "attackFrom": ["Melee attack", "Ranged attack", "Spell attack"],
  "damageFrom": ["STR", "DEX", "CON", "INT", "WIS", "CHA"],
  "saveFrom": ["Strength save", "Dexterity save", "Constitution save",
               "Intelligence save", "Wisdom save", "Charisma save"],
  "soak": ["Temp HP", "HP"],
  "rules": [{ "name": "Fire resistance", "kind": "resist", "types": ["fire"], "value": 50 }],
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
| Fire resistance | nothing more: its rule is on the Damage tab |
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
| Activation | Action, Bonus action, Reaction, No action, 1 minute, 10 minutes, 1 hour |
| Range | Self 0, Touch 5, Melee 5, Reach 10, 20/60 ft 20, 30 ft 30, 60 ft 60, 80/320 ft 80, 120 ft 120, 150/600 ft 150 |
| School | the eight schools of magic |
| Save | None, Strength negates, Dexterity half, Dexterity negates, Constitution half, … |
| Hands | One hand, Two hands |
| Ability checks | STR, DEX, … CHA, Initiative and the 18 skills (for effects: *Poisoned* makes them all worse) |

A *Save* option is read as **the save, then what a success does**: *Dexterity half* means "Dexterity save, half damage on a
success". *Wisdom negates* means a success avoids it all.

#### Kind 1 · Weapon

**Kinds → Kind**, **Name**: `Weapon`. Add these **Fields**:

| Field | Type | From | Default | Role |
| --- | --- | --- | --- | --- |
| Attack with | From a list | The game's *Attack rolls* | Melee attack | |
| Damage | Formula | | | |
| Damage type | From a list | The game's *Damage types* | | Damage type |
| Hands | From a list | Hands | One hand | |
| Range | From a list | Range | Melee | Range |
| Crit | Number | | 20 | Critical range |
| Effect | From a list | The game's *Effects* | | |

Then two **Steps**:

1. **Attack**: **Hit** `%{Attack with}` (the attack roll picked) · **Dice or formula** `%Damage`
2. **Effect**: **Label** `%Effect`

A step that names a field the weapon left empty is skipped. A sword with no *Effect* just attacks.

```json
{ "name": "Weapon",
  "fields": [
    { "name": "Attack with", "type": "choice", "list": "@attacks", "default": "Melee attack" },
    { "name": "Damage", "type": "formula" },
    { "name": "Damage type", "type": "choice", "list": "@damage", "role": "type" },
    { "name": "Hands", "type": "choice", "list": "Hands", "default": "One hand" },
    { "name": "Range", "type": "choice", "list": "Range", "default": "Melee", "role": "range" },
    { "name": "Crit", "type": "number", "default": "20", "role": "threat" },
    { "name": "Effect", "type": "choice", "list": "@effects" }
  ],
  "steps": [{ "do": "atk", "hit": "%{Attack with}", "dice": "%Damage" }, { "do": "effect", "label": "%Effect" }] }
```

#### Kind 2 · Spell

A spell may roll to hit (Fire Bolt), call for a save (Burning Hands), simply hit (Magic Missile), heal, or put an effect on.
One kind covers them all: each step only runs when its field is filled in.

| Field | Type | From | Default | Role |
| --- | --- | --- | --- | --- |
| Level | Number | | | |
| School | From a list | School | | |
| Casting time | From a list | Activation | Action | |
| Range | From a list | Range | | Range |
| Duration | Text | | | |
| Save | From a list | Save | | Resistance |
| DC | Formula | | `8+%Proficiency+%Spellcasting` | DC |
| Attack | From a list | The game's *Attack rolls* | | |
| Hit damage | Formula | | | |
| Damage | Formula | | | |
| Damage type | From a list | The game's *Damage types* | | Damage type |
| Healing | Formula | | | |
| Effect | From a list | The game's *Effects* | | |

**Steps**, in order:

1. **Attack** · **Hit** `%Attack` · **Dice** `%{Hit damage}`. A spell attack, like Fire Bolt.
2. **Attack** · **Dice** `%Damage`, with no **Hit**. Damage with no roll to hit: a save spell, or Magic Missile.
3. **Heal** · **Dice** `%Healing`
4. **Effect** · **Label** `%Effect`

**Costs** spend a slot of the spell's level. `pick(n, a, b, …)` gives the n-th of the rest:

| Pays with | Formula |
| --- | --- |
| Slot 1 | `pick(%Level, 1, 0)` |
| Slot 2 | `pick(%Level, 0, 1)` |

A cantrip leaves **Level** empty, so it costs nothing. A kind has up to 4 costs: for slots 3 to 4, add `Slot 3` and `Slot 4`
the same way (`pick(%Level, 0, 0, 1)`…). Past that, make a second kind, *Spell (high)*, for levels 5 to 9.

```json
"costs": [
  { "resource": "Slot 1", "formula": "pick(%Level, 1, 0)" },
  { "resource": "Slot 2", "formula": "pick(%Level, 0, 1)" }
]
```

#### Kind 3 · Feature

Class features: Second Wind, Action Surge, a rest.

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

#### Kind 4 · Item

Gear, armor, potions, magic items. It needs three more lists: **Item type** (Gear, Light armor, Potion, Wondrous item…),
**Rarity** and **Attunement**.

| Field | Type | From | Role |
| --- | --- | --- | --- |
| Type | From a list | Item type | |
| Rarity | From a list | Rarity | |
| Cost | Text | | |
| Weight | Number | | |
| Attunement | From a list | Attunement | |
| Uses | Text | | |
| Healing | Formula | | |
| Damage | Formula | | |
| Damage type | From a list | The game's *Damage types* | Damage type |
| Save | From a list | Save | Save |
| DC | Formula | | DC |
| Effect | From a list | The game's *Effects* | |

**Steps**: **Heal** `%Healing` · **Attack** `%Damage` · **Effect** `%Effect`. A step whose field is empty is left out, so a
backpack rolls nothing and a potion heals.

Armor and magic items are library entries with a *passive* that changes the sheet: *Chain mail* is `AC = 16`, *Leather armor*
`AC = 11+%DEX`, *Shield (item)* `AC +2`.

> **Action builder** at the bottom of the tab tries an action out with the sheet you pick: what it rolls, its DC, its
> cost. **Copy as sheet entry** gives the JSON of one entry.

### 8. Sheets (models)

A model is the empty sheet a new character starts on ("+ Empty sheet" when adding a token). Make the Fighter in Part 2 first,
then come back here: add it as a model for players' characters, and it's saved with its values cleared. The example file has
one, *Adventurer*.

```json
"models": [{ "title": "Adventurer", "for": ["pc"], "sheet": { "format": "criticaltable-sheet", "sections": [...] } }]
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

Build it top to bottom: each part uses the entries above it.

**Character**: a *Section*, **Per row** 2.

| Name | Kind | Value / Roll |
| --- | --- | --- |
| Class | Text | Fighter (Champion) |
| Level | Number | 3 |
| Proficiency | Number | `=2+floor((%Level-1)/4)` (gives 2) |
| Initiative | Initiative | roll `+%DEX` |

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

**Attacks**: the three rolls the system's *Attack rolls from* names.

| Name | Roll |
| --- | --- |
| Melee attack | `+%STR+%Proficiency` |
| Ranged attack | `+%DEX+%Proficiency` |
| Spell attack | `+%Spellcasting+%Proficiency` |

**Health and defense**: entries named after the resources, so the token takes them: HP 28 / 28, Temp HP 0, AC `=10+%DEX` (unarmored: the
armor in *Equipment* changes it), Speed 30, Hit Dice 3 / 3, Second Wind 1 / 1, and Spellcasting 0. A fighter casts nothing, but the Spell attack
formula names it.

**Weapons**: a section with **Actions of** *Weapon*, and **Players add/remove** on. Its columns are the kind's fields:

| Name | Attack with | Damage | Damage type | Hands | Range | Crit |
| --- | --- | --- | --- | --- | --- | --- |
| Longsword | Melee attack | `1d8+%STR` | slashing | One hand | Melee | 19 |
| Longsword (two hands) | Melee attack | `1d10+%STR` | slashing | Two hands | Melee | 19 |
| Light crossbow | Ranged attack | `1d8+%DEX` | piercing | Two hands | 80/320 ft | 19 |

**Features**: a section with **Actions of** *Feature*:

- **Second Wind**: Activation *Bonus action*, Healing `1d10+%Level`. Under **Cost**, add 1 *Second Wind*.
- **Action Surge**: Activation *No action*, Says `surges: one more action this turn`
- **Short rest: spend a Hit Die**: Healing `1d10+%CON`, **Cost** 1 *Hit Dice*
- **Fighting Style: Dueling**: a *passive*. It adds 2 to the damage of every *Weapon* whose *Hands* is *One hand*.

```json
{ "label": "Fighting Style: Dueling",
  "passive": { "kind": "Weapon", "field": "Hands", "is": "One hand", "step": "atk", "dice": "2" } }
```

**Equipment**: a section with **Actions of** *Item*, and **Players add/remove** on. Give it three columns of its own: **Quantity**
(a number; empty counts as 1), **Weight**, and **Total**, `=%Quantity*%Weight`, added up. Pick the entries from the library: Chain
mail and Shield (item), each with its box on, two Potions of Healing, bolts, a backpack and rations.

```json
{ "label": "Chain mail", "from": "Chain mail", "check": true, "on": true }
```

With both boxes on, AC is 18; with both off, 12.

A passive may also change the sheet's own numbers: *Cloak of Protection* in the library is `AC, Saving throws +1`, and *Gauntlets of
Ogre Power* `Strength = max(%Strength,19)`. Make the entry a box to take the item off.

Check it in **Preview**: the Longsword hits at +5 for `1d8+3` plus Dueling's 2, crits on 19, and the two-handed one gets no +2.

### 11. A level 3 Wizard

Copy the Fighter's top sections and change the numbers: Strength 8, Dexterity 14, Constitution 14, Intelligence 16,
Wisdom 12, Charisma 10. Proficient saves are Intelligence and Wisdom. HP 20. AC is 12, with no armor.

- **Spellcasting**: `=%INT` (3). The kind's DC becomes 8 + 2 + 3 = **13**, and *Spell attack* is **+5**.
- **Slot 1** 4 / 4, **Slot 2** 2 / 2.
- A **Spells** section with **Actions of** *Spell*:

| Name | Level | Range | Save | Attack | Hit damage | Damage | Type | Effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fire Bolt | | 120 ft | | Spell attack | `1d10` | | fire | |
| Magic Missile | 1 | 120 ft | | | | `3d4+3` | force | |
| Burning Hands | 1 | Self | Dexterity half | | | `3d6` | fire | |
| Shield | 1 | Self | | | | | | Shield |
| Mage Armor | 1 | Touch | | | | | | Mage Armor |
| Scorching Ray | 2 | 120 ft | | Spell attack | `2d6` | | fire | |

Fire Bolt has no Level, so it's a cantrip and costs nothing. Burning Hands costs 1 *Slot 1* and asks for a DC 13 Dexterity
save. Scorching Ray costs 1 *Slot 2*.

**Casting at a higher level** (upcasting): give the spell an **Option** that adds dice, like Burning Hands' *Upcast*:
**Added dice** `1d6`, **Dice go to** *Attack*. In the roll pop-up, move the cost from *Slot 1* to *Slot 2*.

```json
"action": { "options": [{ "name": "Upcast", "dice": "1d6", "max": 1, "text": "2nd-level slot: pick Slot 2 in the roll" }] }
```

**Save**, or **Download**, each sheet.

---

## Part 3 · Playing

### 12. At the table

1. Load the system: **Game master panel → System → Saved systems → Load**, or drop `dnd5e-system.json` on the table.
2. Make two tokens and drop a sheet on each. Their HP, AC, Speed and slots fill in from the sheets.
3. Add a monster token: give it HP and AC by hand, e.g. an ogre's 59 HP and AC 11.
4. **Bruna attacks.** Open her sheet and click the Longsword. The pop-up rolls +5 to hit against the ogre's AC 11, and on a hit
   `1d8+3+2` slashing. On a 19 or 20 the dice roll twice.
5. **Ilyra casts Burning Hands.** Click it: the cast panel shows the DC 13 Dexterity save and the cost of 1 Slot 1. Pick the
   targets. Each one rolls its Dexterity save, and takes `3d6` fire, or half on a success. Slot 1 goes from 4 to 3.
6. **The ogre hits Ilyra.** She casts **Shield** as a reaction: AC 12 becomes 17 until her next turn.
7. **Bruna is hurt.** *Second Wind* heals `1d10+3` as her bonus action and spends her one use. A *Potion of Healing* from her
   Equipment heals `2d4+2`; lower its Quantity by hand.
8. At 0 HP, a character gets *Dying*: each turn it rolls its `1d20` death save. Heal them to bring them back.

Turns count moves, actions, bonus actions and reactions, and warn you when a token takes one more than it has.

---

## Known limits

- **Exhaustion** and conditions that depend on what's in sight or how near it is: tick disadvantage in the roll pop-up.
- **Spell slots**: a kind pays with up to 4 resources, so make a second kind for slot levels 5 to 9. When you upcast, choose the
  higher slot in the roll pop-up.
- **Rests**: refill slots, Hit Dice and Second Wind by hand on the token, or with a Feature that heals.

---

## Credits

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and
available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons
Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

The rules here are summarized in our own words. The characters are made up for this guide.
