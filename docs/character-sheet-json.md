# Character sheets in JSON

Besides PDF sheets, CriticalTable reads a character sheet written as a small JSON file. Use it for any game: you decide
what's on it. It shows as a clean sheet in the table, its rolls are buttons, its HP/AC/… fill the token, and its
initiative goes straight into Adventure → Turn order.

New to it? [Building a game, step by step](guide-building-a-game.md) makes a D&D 5e Fighter and Wizard from scratch.

## Using one

1. Write the file (start from [examples/character-sheet.json](examples/character-sheet.json)) and save it as `something.json`.
2. Add it like a PDF sheet: drop it on the table, pick it in a new token's **Sheet**, or add it to a character in your profile.
   (It is kept in your Google Drive/OneDrive like your other files.)
3. Open the token's sheet. Click a gold button to roll.

### When something isn't read

A field the app doesn't know, or can't understand, is left out and the rest of the sheet opens as usual. Whoever opens the
sheet sees **what wasn't read** at the top of the sheet: where it is, and the name it looks like (*treat: did you mean threat?*).
The sheet workshop says the same when a file is opened. A field starting with `_` (`"_note"`) is yours: nothing is said of it.

### An empty sheet for new characters

A master can give the table a **model sheet** (Game master panel → System → Sheets → Model sheet): a fillable PDF, or a
JSON sheet, or a sheet the table's converters read. A JSON sheet is emptied first: numbers go to 0, training boxes off, words away
(its columns, kinds and looks stay), and the master says which sections keep their entries (attributes, skills) and which are each character's own lists
(attacks, powers, gear), which start with none. Then, when adding a token, **+ Empty sheet** makes a new character on it, for
masters and players alike; each character writes its own values on that same file. A token with no picture gets the chicken.

## The format

```json
{
  "format": "criticaltable-sheet",
  "name": "Aria Windrunner",
  "system": "D&D 5e",
  "sections": [
    { "title": "Basics", "entries": [
      { "label": "HP", "value": 27, "max": 27 },
      { "label": "AC", "value": 15 },
      { "label": "Initiative", "roll": "+3", "kind": "initiative" }
    ] },
    { "title": "Attacks", "entries": [
      { "label": "Longbow", "kind": "attack", "roll": "+5", "damage": "1d8+3" }
    ] }
  ],
  "notes": "Free text at the bottom."
}
```

| Key | Required | What it is |
|---|---|---|
| `format` | yes | Always `"criticaltable-sheet"`. |
| `name` | yes | The character's name (also the token's name when it has none). |
| `system` | no | The game, shown next to the name. |
| `sections` | yes | A list of boxes, each with a `title`, its `entries`, and optionally `columns` (1–4 per row, default 2) or table `fields` (below). `"tab": "Combat"` puts it on that tab (below). `"addable": true` marks a section where players add and remove entries at the table: once any section is marked, only those can; with none marked, all can. |
| `creation` | no | The steps of **Create character** for this sheet, up to 20, instead of the system's: same fields as in [system-file.md](system-file.md) (**Character creation**). Without it the system's are used, or automatic ones. |
| `notes` | no | Notes about the character, at the end: up to 20,000 characters. A Roll20 character's notes come here. |

Each entry:

| Key | What it is |
|---|---|
| `label` | Its name (required). |
| `value` | What's written: a number or text. |
| `max` | With a number `value`, its maximum (`27 / 27`). |
| `roll` | Something to roll: `"+5"` (the table's main dice plus 5, as set in the System tab), `"1d20+5"`, `"2d6+1"`. |
| `kind` | `"initiative"` (rolls into the turn order; a label starting with *Initiative*/*Iniciativa*/*Init* counts too) or `"attack"` (rolls to hit, then `damage`). |
| `damage` | An attack's damage: `"1d8+3"`. Gets its own button. |
| `threat`, `times` | An attack's critical: from this number on (default 20), and its multiplier (default 2). `threat` may be a formula: `"=19-%{Aim}"`. |
| `test`, `hurts` | `"test": false`: the attack doesn't roll to hit (*no test*); `"hurts": false`: it rolls no damage (*no damage*). Left out, it does both. |
| `type` | An attack's damage type or element, by its name in System → Targets: `"Fire"`. |
| `critType` | The type or element its damage has on a critical, instead of `type`: `"Necrotic"`. Only on the targets it crits; added damage (an enchantment's fire) keeps its own. Left out, the system's (System → Rolls → Criticals), if it has one. |
| `critDamage` | An attack's own critical damage, when the system's rule isn't enough. `"4d6+5"` is rolled **in place of** what the rule gives; with a `+` in front, `"+1d10"` is **added** to it once, not multiplied. May be a formula: `"=2*(1d10+%Strength)+1d10"`, `"+%{Deadly}"`. Extra damage of another type isn't part of it. |
| `tags` | What an attack is, by the table's attack tags (System → Damage): `["silver", "ranged"]`, or `"silver, ranged"`. They come ticked in the pop-up, and wake the targets' weaknesses and resistances to them. |
| `pierce` | How much of its targets' flat damage reduction (and flat armor) an attack ignores: `5`; `999`: all of it. May be a formula: `"=2+%{Aim}"`. |
| `effects` | The effects an attack puts on its targets, by their names in System → Effects: `[{ "name": "Burning", "turns": "1d4" }]`. `turns` is a number or dice; left out, the effect's own duration. `"crit": true`: only on the targets it crits (`{ "name": "Bleeding", "turns": "1d4", "crit": true }`), in place of those the system puts on every critical. Up to 5. |
| `turn` | What an attack costs the turn: `"action"`, `"action2"`, `"action3"`, `"bonus"`, `"reaction"` or `"free"`. |
| `text` | What is written about it (a power's description, a spell's details), up to 4000 characters; it opens under the entry when the label is clicked. Line breaks are kept. |
| `source` | Where it comes from, up to 80 characters: `"Player's Handbook, p. 212"`. Shown small under its `text`; the sheet's search box finds it too. |
| `use` | A chat command for a power, spell or item: `"/r heal 2d8+%Sabedoria"`, `"/r atk 1d10+%Magia Raio"`, `"/r save Fortitude"`. Its chat button (💬) says the entry in the chat, then opens the roll pop-up with it filled in, the character's token rolling; targets, resource and costs are picked there. |
| `action` | What using it does, step by step, in place of `use`: `{ "kind": "Magia", "fields": { "Círculo": 1, "Alcance": "Curto" }, "resist": { "save": "Vontade", "onSuccess": "half" }, "steps": [{ "do": "heal", "dice": "2d8+%Sabedoria", "label": "Cura" }] }`. Each step's `do` is `atk` (with `dice` for damage, `hit` for the roll to hit, `defense` for which of the table's defenses it's compared to, `vs` for an opposed test the targets roll instead (`"Luta, Atletismo"`) `effect` for an effect put on those it hits, `critEffect` for one put only on those it crits, `critType` for the damage's type on a critical, `critDamage`, `tags` and `pierce` as on an attack's entry, and `extra` with `extraType` for more damage of another type), `heal`, `save`, `effect` or `say` (its `label` said in the chat); an `atk` or `heal` step's `resource` (`"Ammo"`) is the one it takes or fills, left out: the table's first; an `atk`, `heal` or `effect` step's `remove` (`"Poisoned, Disease"`) ends those effects on its targets, by name or tag, and its `"save": false` leaves the action's `resist` out of that step; `dice` may use formulas, and the action's own fields (`%Círculo`). `fields` fills in the fields of its `kind` in the system file's `actions`; the kind's costs are worked out from them and the sheet into the entry's `cost`. Its chat button opens the cast panel over the chat when there's more to it than one roll (several steps, a resistance, fields): its fields and DC worked out on the sheet, its cost against the kind's limit (marked when over), and its steps in order. The words before the first roll are said and that roll's pop-up opens with the cost; when a pop-up closes, the next step is offered (any step may be clicked again). With one roll only, the pop-up opens straight away. `options` (up to 12) are enhancements picked in the panel before **Cast**: `{ "name": "Aumentar dano", "cost": "1", "dice": "+1d6", "step": "atk", "max": 5 }`. Each adds `cost` to the cost, `dice` to the rolls (`step`: only `atk` or only `heal` steps), `dc` to the DC, and `fields` set fields (`{ "Alcance": "Longo" }`), or add to a number field with a sign (`{ "Bônus": "+1" }`, per time taken); `max` (up to 9, or a formula like `"floor(%Nível/4)"`) lets it be taken more than once, each time adding again. `effects` (`"Clarão"`, names with commas) puts effects on along with the action's own; they end with it. `resisted` (`"Desespero (+2, resistiu)"`) is the effect left on who makes the save when the option is taken, in place of the action's. Cost, dice and DC may use formulas. `resisted` names the effect left on who makes the save, instead of the action's (`"resisted": "Abalado"`), and `upkeep` (`[{ "resource": "PM", "formula": "1" }]`) is paid at the cast and at each of the caster's turns while the effect lasts. `hold` names how its caster keeps it going, one of the system file's `holds` (`"hold": "Concentration"`): its effects end when the caster stops. `whenHit` makes it a reaction to being hit (Durão and the like): `{ "does": "half" }` halves the damage, `{ "does": "cut", "by": "2+%Constituição" }` takes that much off, `{ "does": "save", "by": "+2" }` adds to the save, `{ "does": "defense", "by": "%Inteligência" }` raises the defense against the attack (Armadura arcana). Half, cut and defense show as buttons under the bearer's name on the roll's chat card (one per roll; half and cut are paid when the damage goes on and given back if it's undone). Defense is paid when used, compares the attack again (a hit may become a miss, a critical a hit; a natural 20 that always hits still does), and lasts as the system's `targets.guardLasts` says; *adds to the save* is a box in the save pop-up. Its options that raise the field `by` names (`{ "Redução": "+10" }`) are offered next to the button, each with how many times to take it (up to its `max`): each time adds its `cost` to the cost and what it adds to the amount (Força dos Penhascos: 1 PM more, 10 less damage). A kind may fill `whenHit` from its fields with the roles `react` and `reactBy`. |
| `passive` | What it changes just by being on the sheet (below). |
| `cost` | What using it costs whoever rolls: `[{ "resource": "PM", "value": 10 }]`. The roll pop-up opens with it filled in (from the attack button or the `use` button), and it is paid when the roll is made. `resource` is the name of one of the table's resources; `"each": true` makes it a cost paid on each of the roller's turns while the effects last. Up to 4. |
| `check`, `on` | `"check": true` makes the entry a box that can be turned on and off: an armor taken off, a spell like *Mage armor* not cast. Off, it counts as 0 in every formula and part; `on: true` starts it on (left out, it starts off). |
| `mods` | What was put on it, by the names of the system's saved actions: `["Flamejante", "Certeira"]` (up to 12). Which fit is said by its kind ([system file](system-file.md), **Mods**); at the table, open the entry and pick from **+ Modification**. One the system doesn't have may be written whole: `{ "label", "text", "passive": { "fields": { "Defesa": "+1" } } }`. |
| `cells` | In a section with `fields`, what the entry has in each: `{ "Peso": 2, "Equipado": true }`. |
| `parts` | What a total is made of, e.g. a skill: `[{ "label": "DEX", "of": "Dexterity" }, { "label": "½ level", "value": 8 }, { "label": "trained", "value": 6, "check": true, "on": true }]`. Each part has a `label` and either `of` (another entry's label: its `value`, or its `roll`) or a number `value`, which may be a formula (`"=floor(%Nível/2)"`, `"+%{Forma Selvagem}"`); `check` makes it a box, counted only when `on`. The entry's `roll` is the sum, worked out again whenever a part changes. Up to 12 parts. |

**Tabs:** sections with the same `tab` (up to 24 characters) share one, in the order they first appear. A section without a `tab` is seen on all of them, and the `notes` get their own at the end, as a large text to write in. With no `tab` anywhere, the sheet is one page, as before. The search box looks through every tab at once: names, descriptions, sources and cells. In the sheet workshop, open Layout and click a section to choose its **Tab** (or make a new one); with *Whole sheet* chosen under *Change*, rename the tabs and put them in order. The Builder has a Tab box on each section too.

**Passives:** an entry with a `passive` changes the sheet's other numbers while it counts. The numbers stay as they're written: the sheet shows the result, and hovering it tells where it comes from.
```json
{ "label": "Cloak of Protection", "check": true, "on": true,
  "passive": { "changes": [{ "to": "AC, Saving throws", "add": "+1" }] } }
{ "label": "Wild shape: bear", "check": true, "passive": { "one": "Shape", "changes": [
  { "to": "Strength", "set": 19 }, { "to": "HP", "part": "max", "add": "+10" }, { "to": "Attacks", "part": "damage", "add": "1d6" }] } }
```
- `changes` (up to 40): `to` names an entry, several by commas, a whole section, or a field of the power itself (`"%Attribute"`). `add` adds a number, a formula or, to a roll or damage, dice; `set` puts another number in its place (`"=max(%Strength,19)"`: never lower). A name the sheet doesn't have is skipped, and the others still change.
- `part` is `"value"`, `"max"`, `"roll"` or `"damage"`; left out, the one that holds the entry's number.
- They may be typed as lines too, as in the workshop: `"changes": "Strength = 19\nHP (max) +10"`.
- `check` is its switch: off, it changes nothing. `group`: of several passives of the same group only the biggest bonus counts. `one`: of those with the same word only one is on at a time; turning one on turns the others off.
- It can't make a roll better or worse (advantage): use an effect.
- A passive with a `kind` changes other actions instead: `{ "kind": "Weapon", "field": "Hands", "is": "One hand", "step": "atk", "dice": "2" }` adds 2 to the damage of one-handed weapons. `"perDie": "1"` adds 1 for each die of their own damage (+6 on 6d6); extra, critical and effects' dice don't count.
- An entry linked to the system's list (`from`) takes that action's fields, over what its own row says. For values of its own (a longsword that crits on 19), leave `from` out.
- A power linked to the system's list (`from`) takes that action's `passive`. Take out a bonus typed by hand before, or it counts twice.

**Tables:** a section with `fields` shows as a table (Item | Weight | Cost), one row per entry. Every entry fills the same
columns in its `cells`, by name:
```json
{ "title": "Equipamento", "fields": [
    { "name": "Peso", "type": "number", "total": true },
    { "name": "Escola", "type": "choice", "options": ["Abjuração", "Evocação"] },
    { "name": "Equipado", "type": "check" }
  ],
  "entries": [{ "label": "Espada longa", "cells": { "Peso": 2, "Equipado": true } }] }
```
- `type` is `"text"`, `"number"` (may be a formula, `"=%Nível*2"`), `"check"` (a box) or `"choice"` (one of its `options`); `"list": "Alcance"` takes the options from that list in the system file's `actions`, and a value not among them is kept).
- `"kind": "Magia"` makes a section of actions of that system kind (spells): its columns are the entries' `action.fields`, so a cell typed at the table changes what the action does (its cost, its DC). The kind's other fields are added as columns, entries get its defaults, and a new entry is a Magia. A field with role `save` (`"Vontade anula"`) sets the resistance.
- `"from": "Bola de Fogo"` on an entry of such a section names the system's saved action it is (System → Actions). At a table whose system has it, its fields, steps and text take the place of the entry's (a converter's guesses); cells typed at the table still win. It's found as written, else without accents, without a class note ("Eclético (Bardo)" → Eclético; "Conhecimento Mágico (Clérigo)" picks that one of several), past the saved action's prefix ("Zelo" → "Julgamento Divino: Zelo") or loosely ("Tentáculo de Trevas"), and only of the section's kind. A table without it keeps the entry as written.
- `"total": true` on a number column adds it up at the bottom, leaving out entries turned off (`check`); `"total": "all"` counts those too (the
  weight of an armor carried but not worn). On a `check` column it counts the ticked ones. Formulas name it as `%{Section.Column}`:
  `"=%{Equipamento.Peso}"`.
- `"formula"` on a number column works it out on each row: `{ "name": "Total", "type": "number", "formula": "=%Quantidade*%Espaços", "total": true }`. A name of the section's columns is that row's cell, any other a sheet entry; `"blank": 1` on a number column makes an empty cell of it count as 1 in these formulas (a quantity left out). The cell can't be typed.
- `"row": { "kind": "Item", "field": "Type", "is": "Ammunition" }` on a choice column offers the sheet's own rows of that kind (`field` and `is` are optional): a bow's *Ammunition* column lists the arrows in the equipment.
- A choice cell gives its option's number in formulas (*Curto* is 9 when the list says so).
- The first 4 columns show in the row; the rest open under it with its `text`. Entries keep their `value`, rolls and buttons.
- Up to 20 columns; names up to 24 characters. At the table, with ✎ on, cells are typed in place (a box ticks, a choice picks); a cell with a formula is changed in the ✎ form.

**Formulas:** an entry can work its numbers out from other entries. A `value` that starts with `=` is a formula
(`"=10+floor(%Nível/2)+%Destreza+4"`); `roll`, `damage` and `max` are formulas whenever they name an entry
(`"+%Luta+2"`, `"1d8+%Força"`, `"=%Constituição*4"`), and so are the dice of a `use` (`"/r heal 2d8+%Sabedoria"`).
- `%Name` is that entry's number: its `value`, or else its `roll`. `%{Two words}` or `%"Two words"` holds a name with spaces. Names match
  in any case, with or without accents, and a part's short label counts too (`%DES` for a part `{ "label": "DES", "of": "Destreza" }`).
- Any entry can be named, in any section: an item in *Equipment* whose value is `4` (an armor), an ability whose value
  is `2`, so a defense can be `"=10+floor(%Nível/2)+%Armadura+%{Proficiência em armadura leve}"`. An entry with nothing
  written in it counts as 0, and so does one turned off (`check`); one with words in it can't be added.
- An entry with a box shows ●/○ before its name. Whoever plays the character clicks it to turn it on or off, any time
  (no ✎ needed); the chat says so. Hovering a formula names what's off in it. With ✎ on, ⏻ makes any entry a box, and
  /r opens its `use`.
- You can use numbers, `+ - * /`, brackets, and `floor ceil round abs min max`, and `pick(n, a, b, c…)` (the n-th of the rest: `pick(2, 1, 3, 6)` is 3).
- Dice can only be added or multiplied by a number: `2*(1d6+1)` gives `2d6+2`. `max` and anything inside a function can't hold dice.
- `[text]` is a note: skipped in the math, shown with the roll. `2 + [Arma Mágica] 1` is 3; `1d8 [Flecha]` rolls 1d8 and
  the roll shows [Flecha]. Roll20 sheets come with these.
- A formula that can't be worked out (a missing name, a loop, a typo) shows `?` in red, and its tooltip says why.
- Typing a number over a formula at the table replaces it for that character. Typing `=…` there writes a new formula.
- Model sheets keep the formulas.

The chat's roll pop-up (`/r atk`, `/r save`) takes `%Name` too, e.g. `1d20+%Luta`. The names come from the roller's sheet
and token.

**Token resources:** an entry whose `label` is the name of one of the table's resources (Game master panel → Tokens, e.g.
`HP`, `PM`, `Defense`) fills it on the token when it's empty: a bar takes `value` and `max`, a single value takes `value`.

**Effects:** the master's effects (System tab → Effects) change these rolls by name, as on PDF sheets. The sheet keeps its
own values: while an effect is on the token, an entry it changes shows the value with it, in blue, and hovering it tells
how (`=5+%Agilidade+%Armadura = 12 · Enfraquecido −5 → 7`). Formulas that use the entry change with it, and sharing it to
chat says `Defesa 7 (Enfraquecido −5)`. What a resource gives while it lasts goes to the entry of the same name (a bar's
max). Damage, heals and costs are written into the sheet for the resources set to (System → Resources, the sheet button).

**Attacks in the roll pop-up ("/r atk", or the dice by the chat box):** under *Who rolls*, *Sheet attack* lists that
token's `"kind": "attack"` entries; picking one fills the pop-up as the sheet's own attack button does:

| In the pop-up | From the entry |
|---|---|
| Attack test | `roll` (`"+5"` adds to the table's dice; `"1d20+%Luta"` as written). Shown when System → Targets has a defense. No `roll`: *no test*. |
| Critical | `threat` and `times`; `critType` for the damage's type on one, `critDamage` for what it rolls |
| Damage | `damage`; with none, *no damage* is ticked |
| No test / no damage | `"test": false` / `"hurts": false` |
| Damage type or element | `type` (if the table has it) |
| Against | `defense`: which of the table's defenses (`"Toque"`); none: the first |
| Tags | `tags` (the ones the table has) |
| Ignores reduction | `pierce` (shown when the table has reductions or flat armor) |
| Effects | `effects` (only effects the table has, for whoever may add effects) |
| Turn cost | `turn` (if the table's turns have it) |
| Costs | `cost` (only resources the table has) |
| Label in the chat | `Token: label` |

Picked at the table, not in the file: extra damage parts, the attribute the damage adds (System → "damage adds from"),
and targets and areas. The resource it hits too, unless a step of its `action` names one.

**An attack in steps:** when it does more than one thing, give it an `action` instead of `roll` and `damage`. This one hits
with a silver bullet that ignores 5 of reduction, then asks for a save against a blast:

```json
{ "label": "Silver burst", "cost": [{ "resource": "Ammo", "value": 3 }],
  "action": { "resist": { "save": "Reflex", "dc": "15", "onSuccess": "half" },
    "steps": [
      { "do": "atk", "hit": "+7", "dice": "2d6+3", "tags": "silver", "pierce": "5", "effect": "Bleeding", "save": false },
      { "do": "atk", "dice": "2d6", "label": "Blast" }
    ] } }
```

**Ammunition on the sheet:** the system can take arrows, charges and potions from a number column of the sheet (a kind's `spends`, see [system file](system-file.md)). Give the equipment a *Charges* column and the weapons an *Ammunition* one.

**Ammunition on the token:** make *Ammo* a resource of the table (Game master panel → Tokens) that rolls can target, and each shot costs 1 of it. Reloading pays
a magazine and fills it, never over its maximum (`"+6"`: six, with no dice; *Ammo*'s maximum is the magazine's size):

```json
{ "label": "Pistol", "kind": "attack", "roll": "+7", "damage": "2d6", "cost": [{ "resource": "Ammo", "value": 1 }] },
{ "label": "Reload", "cost": [{ "resource": "Magazines", "value": 1 }],
  "action": { "steps": [{ "do": "heal", "dice": "+6", "resource": "Ammo" }] } }
```

**Changing it at the table:** with the sheet's ✎ on, whoever plays the character can change any entry, tick boxes, fill in
table cells, add entries to a section (an attack in a section that has attacks), remove them, and write in the notes. Labels,
cells and the notes are also typed in place on the sheet; add and remove follow the sections' `addable`. The changes are kept
for that character apart from the file (as typed PDF fields are), so the file stays as it came and a new export read
again keeps them; they are matched by section title and label.

### Sheets that grow from the system

With a system whose library has `grants` ([system-file.md](system-file.md)):

- `"made": true` beside `format`: the file holds only choices, as a sheet made in the app. The system adds the numbers and abilities when it opens.
- `"picks": { "Skills": ["Athletics", "Perception"] }` on a race's or class's entry: what was chosen in each of its choices, by the choice's title.

### Creating a character

Every sheet has **Create character**, with or without a system: on an empty sheet made in the app, or one with its own steps, as it
opens; on any other, under its pencil. The Sheet workshop's **Character creation** tab shows the steps, tries them, and with **Edit steps** keeps them in the
sheet (`creation`). **Back to automatic** takes them out.

### How it looks

`look` on the sheet is what every section takes; `look` on a section changes that one. The sheet workshop's **Layout** tab
writes both.

```json
"look": { "page": "#f4e8d0", "background": "#fff8e8", "size": "normal", "margin": "small", "gap": "small" },
"sections": [
  { "title": "Attributes", "look": { "width": 4, "rows": 2 }, "entries": [] },
  { "title": "Attacks", "look": { "width": 8, "background": "#2a4d6e", "border": false }, "entries": [] }
]
```

| Field | What it is |
|---|---|
| `width` | twelfths of the sheet, 3 to 12: `4` and `8` stand side by side |
| `rows` | rows it stands beside, 1 to 6 (sections only) |
| `background`, `text`, `title` | colours, `#rrggbb`; with no `text` or `title`, one that can be read is picked |
| `size` | `small`, `normal`, `large`, `larger` |
| `margin` | room inside: `none`, `small`, `normal`, `large` |
| `border` | `true`, `false` or a colour |
| `page`, `gap` | the colour behind the sections, and the room between them (sheet only) |

In a narrow window the sections stack, one under the other. Anything else in `look` is ignored.

Limits: 50 sections, 300 entries, labels up to 80 characters. Anything else in the file is ignored, so you can keep your
own data in it too.

## Files of other formats

A table whose master added a converter script reads other character files (a Roll20 export…) as these sheets, and My
characters shows them too: see [sheet-converter-script.md](sheet-converter-script.md).
