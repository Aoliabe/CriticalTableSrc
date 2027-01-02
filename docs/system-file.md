# System files

A system file holds a table's rules: how its dice are rolled, what a critical does, how distances are measured, its resources, its effects and its shared macros. Save one from **Game master panel → System → Saved systems**, build one with no table at all in the **System workshop** (Profile → Create), or write your own, and load it on any table: drop it there, or pick it from your library, Google Drive, OneDrive or a link. The workshop's shelf lists the systems people shared, to clone.

It is JSON. The file may end in `.json` or `.txt`, up to 4 MB (its converters, model sheets and library of actions are inside it).

New to it? [Building a game, step by step](guide-building-a-game.md) builds a D&D 5e system tab by tab, with the JSON of each step.

## A whole file

```json
{
  "format": "criticaltable-system",
  "version": 1,
  "name": "My rules",
  "rolls": { "count": 1, "die": 20, "way": "total", "success": 10, "advantage": true, "explode": false },
  "criticals": { "threat": 20, "sheetThreat": true, "effect": "dice", "times": 2, "sheetTimes": true, "confirm": false, "missOn1": false, "hitOnBest": false, "extra": false },
  "measures": { "unit": "m", "diagonals": "alternate" },
  "turns": { "mode": "warn", "moves": 1, "actions": 1, "bonus": 1, "reactions": 1, "speed": "Speed" },
  "resources": [
    { "name": "Life", "color": "#e53935", "kind": "bar", "target": true },
    { "name": "Luck", "color": "#1e88e5", "kind": "value" }
  ],
  "effects": [
    { "name": "Blessed", "mods": [{ "rollable": "Will", "value": 2 }] }
  ],
  "targets": { "players": "apply", "defense": "Defense", "beats": "ge", "margin": 10,
    "types": ["slashing", "piercing"], "elements": ["fire", "cold"], "order": "flat", "save": "half", "saveEffects": "none", "attackFrom": ["Fight", "Aim"], "damageFrom": ["Strength"], "stacking": "stack", "saveFrom": ["Fortitude", "Reflex"], "soak": ["Shield", "Temp HP", "HP"],
    "marks": { "steps": [{ "at": "Major", "n": 2 }, { "at": "Severe", "n": 3 }], "below": 1, "every": 0 }, "armorDoes": "step", "armorBy": "", "armor": "Armor", "armorPc": "ask", "armorNpc": "auto",
    "rules": [{ "name": "Fire ward", "kind": "resist", "types": ["fire"], "value": 50 }, { "name": "Stoneskin", "kind": "reduce", "types": [], "value": 5 }] }
}
```

A file holds every rule the System tab edits: Rolls (with players on targets, defense and saving throws), Damage, Criticals, Measuring, Turns, Resources and Effects, the sheets' converters and model sheets, and the table's shared macros. **Export** (or Save) writes all of them.

## Loading a file: only what it has changes

Every part, and every field in a part, is optional. Loading a file changes only the rules it has: a field it leaves out keeps the value the table has now. So:

- **An older file** (written before some rules existed) loads fine: the newer rules stay as the table has them.
- **A newer file** (with rules this version doesn't know yet) loads fine too: the fields it knows are taken, the others are ignored. `version` isn't checked.
- **A small file** written by hand can change one thing only, like `{ "targets": { "save": "none" } }` or a list of effects.

When a file has more than one part, the table asks which parts to take (Rolls, Targets, Criticals, Measuring, Turns, Resources, Effects, Converters, Models, Actions, Macros, Bestiaries); the parts left unticked stay as they are.

Macros are only added: one whose name the table already has is left as it is, so loading a file again never undoes the master's changes.

A field that's there but not allowed (a wrong word, a number out of range) takes the value shown in the tables below. A list (`types`, `rules`, `soak`, `marks.steps`…) is taken whole: the file's list replaces the table's. A file without `format` works too, as long as it has `rolls`, `criticals`, `measures`, `targets`, `resources`, `effects`, `actions` or `bestiaries`; one with another `format` (an effects file, say) isn't a system file.

When a file changes the main dice (`count`, `die` or `way`) without saying `criticals.threat`, the critical becomes the best the new dice show, as in the System tab.

## name

What the system is called, up to 60 characters. When there's none, the file's name is used (`My rules.txt` → `My rules`); with neither, the table keeps its own.

## rolls

| Field | Values | Default |
|---|---|---|
| `way` | `total`: the higher the better. `under`: roll under a number. `pool`: roll as many dice as the number, and count those that succeed | `total` |
| `count` | how many main dice, 1 to 5 (a pool rolls its own number) | `1` |
| `die` | sides of the main dice: 4, 6, 8, 10, 12, 20 or 100 | `20` |
| `success` | in a pool, a die showing this or more succeeds | half the die |
| `advantage` | `true`: one die more, keeping the best or the worst | `true` |
| `luck` | several things that make a roll better or worse: `cancel` (one of each and it's a plain roll, however many) or `count` (the difference counts) | `cancel` |
| `luckDice` | in a pool, how many dice each of them adds or takes, 1 to 5 | `1` |
| `explode` | in a pool, a die at its highest rolls one more | `false` |

## criticals

| Field | Values | Default |
|---|---|---|
| `threat` | the main dice show this or better | the best they can show |
| `sheetThreat` | a sheet's own range (`19-20`) counts too | `true` |
| `effect` | `dice`: multiply the dice, not the bonus (`1d8+4` → `2d8+4`). `all`: multiply the dice and the bonus (`2d8+8`). `total`: roll, then multiply everything (`(1d8+4) × 2`). `most`: add the dice's maximum to the roll (`1d8+4+8`). `none`: normal damage. The rest of an attack's damage (its `extra`, and parts added by hand in the roll pop-up) is multiplied by `all` and `total`, and added once by the others, unless `extra` below is on | `dice` |
| `times` | how many times, 2 to 10 | `2` |
| `sheetTimes` | a sheet's own (`x3`) counts instead | `true` |
| `confirm` | a critical is rolled again to confirm it | `false` |
| `missOn1` | the worst the main dice can show (a natural 1) always misses: no critical, no damage, whatever the defense (and with none) | `false` |
| `hitOnBest` | the best the main dice can show (a natural 20) hits a target whatever its defense | `false` |
| `extra` | a critical also multiplies extra damage with a type of its own: what effects add (a mod with a `type`, see [effects](#effects)) and an attack's `extra` that has an `extraType` | `false` |
| `type` | the type or element the damage has on a critical, one of `targets.types` or `targets.elements`; empty, the attack's own. An attack's `critType` counts instead | `""` |
| `puts` | effects every critical puts on who it hits, up to 3: `[{ "name": "Bleeding", "turns": "1d4" }]`. `turns` is a number, dice, `"fight"` or `"scene"`; left out, the effect's own duration. An attack with an effect of its own on a critical (`"crit": true`) puts only its own | `[]` |

## measures

| Field | Values | Default |
|---|---|---|
| `unit` | `ft` or `m` | `ft` |
| `diagonals` | `one`: a diagonal counts as one square. `alternate`: one, then two. `double`: two squares. `exact`: its real length | `one` |

## turns

The turn economy: what a token in the turn order may do on its turn.

| Field | Values | Default |
|---|---|---|
| `mode` | `off`: nothing counted. `count`: shown only. `warn`: the chat says when a token goes over. `block`: players can't go over | `off` |
| `moves`, `actions`, `bonus`, `reactions` | how many each turn, 0 to 9; `-1` = as many as wanted | `1`, `1`, `0`, `1` |
| `movesAsActions` | with no action left, an action may spend a move | `false` |
| `actionsAsMoves` | with no move left, a move may spend an action | `true` |
| `splitMoves` | acting doesn't end a move: the token may go on moving after it | `false` |
| `speed` | the resource (by name) that says how far one move goes, in the grid's unit; `""` counts moves, not distance | `""` |
| `list` | the action list whose options are the turn's parts, in place of moves, actions, bonus actions and reactions | `""` |

## resources

Up to 50 bars or numbers shown on tokens. Each has a `name` (up to 20 characters, each name once), a `color` (`#rrggbb`) and a `kind`: `bar` or `value`. `target: true` lets rolls with targets change it (damage or healing); without it, they don't. `pinned: true` shows it always on the token's card and quick change; the others are picked from a drop-down there. `sheet` says whether what happens to it on a character's token is written into the character's sheet too (the entry or PDF field of the same name): damage, heals, costs, each-turn changes and an effect's once-only heals. What an effect gives only while it lasts never is. Left out, a `bar` does and a `value` doesn't; a file writes it only when it differs. `for` lists the kinds of token that have it (`"pc"`, `"npc"`, `"monster"`), e.g. `["monster"]` for a troop's size; left out, all do. On the others it isn't shown, and damage, costs, effects and sheets skip it. When the file has resources, they become the table's resources: a resource of the same name (any case) is kept, so tokens keep its values, and takes what the file says of it; a `color`, `kind`, `target`, `sheet` or `for` the file leaves out stays as it was. Resources the file doesn't list are taken off; a file with no resources (or an empty list) leaves them all.

## effects

What the effects add to or take from rolls, to put on tokens. Each has a `name` and its `mods`. Each mod has a `rollable` (the name of a roll as sheets show it; `"Attack rolls"` or `"Damage rolls"` reach every attack or every damage roll, those of actions with a roll to hit too; an effect that also names the skill the attack is rolled with counts once, as it says for `"Attack rolls"`) and a `value`: a whole number, not 0, up to ±999, dice added to the roll (`"1d4"`, `"-1d6"`), or a formula with the values of whoever puts it on (`"5+%CHA"`, `"1d4+%Strength"`, `"-%{Armor class}"`; a value may be multiplied or divided, rounding down: `"%Imagens*2"`, `"%Nível/2+1"`), worked out once, when it's put on. On `"Damage rolls"`, a mod may have a `type` (`{ "rollable": "Damage rolls", "value": "1d6", "type": "fire" }`): it's then damage of its own, joined to every attack's damage (not to rolls without an attack), met by the target's own resistances to that type; whoever attacks may take it off in the pop-up. Up to 600 effects, names up to 40 characters, 40 mods each. An effect may also have a `duration` (turns once put on a token: a number up to 99, or dice rolled then, like `"1d4"` or `"d6+1"`). Who resists it and what it costs are said by the action that puts it on (see `actions`). The `duration` may also be `"fight"` (until the fight ends) or `"scene"` (until the token leaves the scene).

With `"set": true` a mod sets the roll instead of adding to it: `{ "rollable": "Strength", "value": 19, "set": true }`.

With `luck`, `"better"` or `"worse"`, a mod makes the roll better or worse (advantage and disadvantage; how several add up is `rolls.luck`). Its `value` isn't used: write `0`.

With `"at": true`, a mod is about attacks made **at** its bearer. It needs a `luck`, or a `type` (then `value` is extra damage of that type). `rollable` is an attack tag (`"melee"`), or `""` for every attack. `"mine": true` keeps it to the attacks of whoever put the effect on: a mark.

```json
{ "name": "Prone", "mods": [
  { "rollable": "Attack rolls", "value": 0, "luck": "worse" },
  { "rollable": "melee", "value": 0, "luck": "better", "at": true },
  { "rollable": "ranged", "value": 0, "luck": "worse", "at": true }] }
{ "name": "Hunter's Mark", "mods": [{ "rollable": "", "value": "1d6", "type": "piercing", "at": true, "mine": true }] }
```

A `mine` mod needs the effect to come from an action: put on by hand, nobody is its owner. A token holds one effect of each name, so a second hunter's mark takes the first one's place. A roll with no targets doesn't count marks.

An effect may also change its bearer's resources through `res`, a list of up to 8 changes. Each change has a `resource` (the name of a table resource), a `value` (a whole number, not 0, up to ±9999, or dice like `"1d4"`: rolled when it's put on, or each turn) and a `when`:

- `"while"`: the value is given when the effect is put on and taken back when it ends. A bar grows in both its maximum and its current value, so a shield of 10 on an empty "Temp HP" bar becomes 10/10. A value goes up or down. A penalty (`-5`) takes from both, and what it took comes back when it ends: a Defense bar of 23/23 is 18/18 meanwhile, then 23/23 again.
- `"turn"`: the value is added at the end of each of its bearer's turns. A bar stays between 0 and its maximum. Use it for healing or mana auras, or with a minus for poison. A loss may have a `type`, one of the table's damage types or elements (or a word list, `"%Element"`): it's then damage, so the bearer's damage rules (`targets.rules`), always-on armor, thresholds (`targets.marks`) and the damage order (`targets.soak`, a shield first) count, and like any damage it may go below 0. Armor that is spent isn't used. Without a `type` it comes straight off the resource, down to 0.

A bar's change may have a `part`: `"now"` (what it has; on a `"while"` effect, given once and not taken back, like a heal), `"max"` (its maximum) or `"both"` (the default for `"while"`; `"turn"` defaults to `"now"`). In the editor a bar shows as two rows, "HP (Now)" and "HP (Max)"; the same value on both is saved as `"both"`.

`spent: true` makes the effect end once the bars it gave are emptied, which is how a shield works. List the shield's resource first in the damage order (`targets.soak`) so that damage goes through it first.

`turn` changes its bearer's turn economy (`turns`): a list of up to 4 changes, each part once. `part` is `"moves"`, `"actions"`, `"bonus"` or `"reactions"`; `value` is added to it (−9 to 9, not 0), or with `set: true` the part becomes `value` (0 to 9). Adds come first, then a set overrules them (several sets: the lowest wins), so `[{ "part": "actions", "value": 0, "set": true }]` (Paralyzed) beats `[{ "part": "actions", "value": 1 }]` (Hasted).

```json
{ "name": "Shield", "mods": [], "duration": "fight", "spent": true, "res": [{ "resource": "Temp HP", "value": 10, "when": "while" }] }
{ "name": "Burning", "mods": [], "res": [{ "resource": "HP", "value": "-1d6", "when": "turn", "type": "fire" }] }
```

More an effect may have:

| Field | Does |
|---|---|
| `symbol` | one character shown for it on tokens and kept areas, a letter, emoji or kanji (`"🔥"`, `"毒"`); without it, its picture or its name's first letter |
| `start` | `true`: its `"turn"` changes come at the start of its bearer's turn, not the end |
| `self` | another effect (by name) put on whoever puts this one on, for as long (a trade-off: −Defense for +Attack) |
| `light` | a light around its bearer while it lasts: `{ "level": "normal" \| "twilight" \| "dark", "range": 1–1000 (grid unit), "color": "#rrggbb", "strength": 0–20 }` (no color on `dark`). Where effects' lights and darkness meet, the stronger wins, and the darker of equals; `strength` is 0 if left out (a torch), a spell's circle fits it well |
| `vision` | how far its bearer sees at least while it lasts, in each light named: `{ "twilight": 60, "dark": 60 }` (grid unit). Its own number stays when that's farther, or without limit |
| `size` | its bearer's size while it lasts: one of the system's sizes by name (`"Grande"`), or steps up or down their list (`1`, `-2`, up to 9); see **Token sizes** |
| `group` | effects of the same group don't add up: on each roll only the biggest bonus and the biggest penalty count, and of their damage rules only the biggest of each kind (two blessings) |
| `tags` | up to 8 words others call it by (`["Poison", "Magic"]`): what ends or keeps off a tag reaches every effect that has it |
| `immune` | up to 12 effects, by name or tag, its bearer can't have while it lasts: they don't go on, and those it had end as this one goes on (Petrified → Poisoned) |
| `includes` | up to 6 other effects (by name) it brings along, which end with it (Stunned → Flat-footed) |
| `repeat` | put on a token that has it already, it becomes this other effect instead (Shaken twice → Frightened) |
| `turnRoll` | `{ "dice", "ends" }`: dice rolled at the start of its bearer's turn, said in the chat with what they showed (may use the bearer's values: `"1d20+%Fort"`); a total at or over `ends` ends it |
| `miss` | `{ "by", "at" }`: the % chance an attack misses anyway, for attacks its bearer makes (`by`) or attacks made at it (`at`); the biggest counts |
| `params` | up to 6 `{ "name", "default" }` its values use as `%Name` (`"%Bônus"`): an action casting it passes its number fields of that name (after its options), else the caster's sheet entry, else `default`. A parameter of words, `{ "name": "Elemento", "text": "fogo" }` (or a `default` in words), goes into its names instead: mods' `rollable`, `res`' `resource`, `includes`, `group`, `self` and `turn`' `part` (`"RD %Elemento"`); the action's text field of that name tells it, else the roll pop-up, else `text`. Several words (`"fogo, frio"`) make one of each. The token's chip shows the words. Put on a token by hand (the card's +), the effect asks for them, with the defaults filled in |
| `count` | one of its `params` that the token keeps as a count: the effect's chip shows it with −/+ (for whoever may remove the effect), its values follow it, and it ends at 0 |
| `step` | how much each −/+ moves the count (1–99, default 1) |
| `keep` | `true`: it doesn't end at 0 (the count stays at 0) |
| `on` | up to 4 triggers, each `{ "when", "count", "put", "remove", "end", "if", "save" }`: `when` is `"hit"` (an attack hits its bearer), `"missed"` (an attack misses it), `"damage"` (a roll or another effect hurts it), `"turn"` (its bearer's turn starts) or `"end"` (its bearer's turn ends); `count` moves the count (−99 to 99); `put` is an effect put on the attacker (at `"hit"` and `"missed"`; else on its bearer), lasting its own `duration` and using this effect's values; `remove` lists other effects it ends on its bearer, by name or tag; `end: true` ends it; `if` names a param: the trigger acts only while it isn't 0; `save` asks a saving throw first (below) |

```json
[
  { "name": "Torch", "mods": [], "duration": "scene", "light": { "level": "normal", "range": 6, "color": "#ffb74d" } },
  { "name": "Poisoned", "mods": [{ "rollable": "Attack rolls", "value": -2 }], "res": [{ "resource": "HP", "value": "-1d4", "when": "turn" }], "turnRoll": { "dice": "1d20+%Fort", "ends": 15 } }
]
```

Mirror images: three images, +2 Defense each (`Bônus` 6), one lost to each miss. The spell's option `{ "name": "Clarão", "effects": "Clarão" }` puts the flash on along with it: each attacker who misses may be dazzled, the one who breaks the last image too:

```json
[{ "name": "Imagem Espelhada", "mods": [], "duration": "scene", "res": [{ "resource": "Defesa", "value": "%Bônus", "when": "while" }],
  "params": [{ "name": "Bônus", "default": 6 }], "count": "Bônus", "step": 2, "on": [{ "when": "missed", "count": -2 }] },
 { "name": "Clarão", "mods": [], "on": [{ "when": "missed", "put": "Ofuscado", "save": { "name": "Fortitude" } }] }]
```

A trigger's `save`, `{ "name", "dc", "made" }`, is asked in the chat, and the trigger acts only on who fails it (`"made": true`: only on who makes it). `name` is the sheet roll; whoever would get the `put` rolls it, else the bearer. `dc` is a number or a formula of the effect's `params` and its bearer's resources; any other name in it is the damage taken. With no `dc` it's the DC of the action that put the effect on (its resistance's, else its kind's field with the role `"dc"`), or 10 when it was put on by hand:

```json
{ "when": "end", "end": true, "save": { "name": "Wisdom", "made": true } }
{ "when": "damage", "end": true, "save": { "name": "Constitution", "dc": "max(10, %Damage/2)" } }
```

An undone roll gives the count back, takes off what its triggers put and takes back the saves they asked. A trigger's `if` and the count's param are sent with the cast like the others.

A `rollable`, a `resource` or a turn `part` may name one of the action lists (`actions.lists`, like `"Perícias"`): it is each of that list's options, read when it is played, so editing the list changes the effect. A name written on its own wins over the same one from a list (`+2` on `"Perícias"` and `+4` on `"Furtividade"`: Furtividade gets +4). In the effects editor, each list that holds sheet rolls is a section: its "All" row is the list's name, then its options; a ⚠ marks an option no sheet has.

Effects merge by name with the table's: one with the same name takes the file's mods, new ones are added, and the table's others stay. They also go into the master's effects file, when they have a cloud.

## holds

What a caster keeps going (concentration, sustained spells), up to 6: `{ "name", "max", "over", "down" }`. While it lasts the caster's token has an effect named `⟳ ` and the action's name; what the action put on others ends with it: when the caster takes it off, can't pay its `upkeep`, or leaves the table.

| Field | What it is |
|---|---|
| `name` | What it's called; an action names it in its `hold`, or by a duration field (role `"duration"`) that says just this name (`"Sustentada"`) |
| `max` | How many one token keeps at once (0, the default: any number) |
| `over` | What one more does: `"refuse"` (default: it can't be used until one ends, except by the master) or `"oldest"` (the oldest ends) |
| `down` | `true`: it ends when the caster faints or dies (see `targets.down`) |

```json
"holds": [{ "name": "Concentration", "max": 1, "over": "oldest", "down": true }]
```

An action that puts nothing on (only damage, or nothing to roll) is kept too: the `⟳ ` effect lasts what the action's duration says.

An effect with the hold's name gives its triggers to everything kept that way. Concentration, lost when hurt unless a save is made:

```json
{ "name": "Concentration", "mods": [], "on": [{ "when": "damage", "end": true, "save": { "name": "Constitution", "dc": "max(10, %Damage/2)" } }] }
```

Tormenta20's is `{ "name": "Sustentada", "max": 1, "over": "refuse" }`, with the cost in each action's `upkeep`. They merge by name with the table's, the file's first.

## targets

How rolls with targets (`/r atk 2d6+4`, `/r heal 2d8`, `/r save`) work. `players` is `apply` (their rolls change the targets at once) or `approve` (a roll on tokens they can't edit waits until the master applies it from the chat). Default `apply`.

`defense` names the resource an attack is compared to (`""`, the default, means attacks aren't rolled and always hit). With it, the pop-up takes an attack roll: it hits a target whose defense it equals or beats (`beats: "ge"`), or only beats (`"gt"`), and damage goes only to those it hits. It may be a list of up to 6 resources (`["Defesa", "Toque"]`, touch AC and the like): the first is the default, and when there are several the pop-up has an **Against** row to pick one. A target without the picked one is compared to the first. `margin` (0 to 99, 0 = never) makes it a critical when it beats the defense by that much, multiplying the damage by the criticals' `times`.

An attack is rolled the way the game rolls (`rolls.way`):

- `pool`: its successes are compared to the defense, by `beats` and `margin`. No success always misses. With no `defense`, one success hits.
- `under`: it hits when it's under its own number, whatever the target's defense; criticals follow `criticals.threat`.

In both, a number an effect adds to the roll changes the number to be under, or how many dice the pool has; dice an effect adds to a roll (`+1d4`) don't join it. In an opposed roll the more successes win, or who makes their number by more; who fails their own test loses, the roller first.

`saveBy` says who rolls a roll's saving throw: `"hand"` (default: the roller or the master, by hand) or `"targets"` (the roll waits; each target's player gets the save pop-up already filled in with the save and DC, the master has **Roll all**, and the damage and effects go on once every target has rolled).

`guardLasts` says how long a reaction that raises the defense (*Armadura arcana*: `whenHit` `"defense"`) lasts: `"attack"` (default: only against the attack it answers) or `"turn"` (until the bearer's next turn begins: the token gets an effect with the bonus, and later attacks are compared to the raised defense too). Bonuses don't add up: the highest counts.

`reactWait` (`true`/`false`, default `false`): a roll that hurts waits for each target it hits that stands for a character to use a reaction (`whenHit`) or press *take it*; a target whose sheet has no reaction that fits takes it at once. The master's **Apply** pushes it through.

`ties` settles an opposed test (a roll to hit with "Opposed by": a maneuver) that ends equal: `"bonus"` (default: the higher bonus wins; equal bonuses roll again), `"roller"`, `"target"` or `"again"` (both roll again). In an opposed test the higher total wins: no defense, critical or miss chance.

`types` are the damage types and `elements` the elements the master names (System → Damage, up to 20 each); a roll on targets may pick one of each. `rules` (up to 50) are what tokens follow while they have an effect of the rule's `name` (`name: ""`: every token, no effect needed):

| kind | value | does |
|---|---|---|
| `resist` | 0–100 | that % less damage |
| `vuln` | 0–100 | that % more damage |
| `immune` | — | no damage |
| `reduce` | 0–999 | that much less damage |
| `weak` | 0–999 | that much more damage, once per attack, when any gets through |
| `heal` | 0–100 | that % less healing (100 = none) |
| `max` | — | the dice give their most |

`degrees` (up to 6) are how well a save went: `{ "name", "made", "by", "damage", "effects" }`. A save passed (`made: true`) or failed (`false`) by `by` or more (1 to 99) comes to it; of several, the farthest. `damage` is what it takes: `"none"`, `"half"`, `"full"` or `"double"` (a passed save never takes more than `save` leaves). `effects` is `"none"`, `"half"` or `"all"`, like `saveEffects`. What it leaves out stays as for any passed or failed save. In a pool, `by` counts successes. An action may put another effect at a degree (its `degrees`, below).

```json
"degrees": [{ "name": "Critical success", "made": true, "by": 10, "damage": "none", "effects": "none" },
            { "name": "Critical failure", "made": false, "by": 10, "damage": "double" }]
```

A save marked by hand, or asked by an effect's trigger, has no degree. A natural 20 or 1 doesn't move the degree.

`tags` are attack tags (melee, ranged, magic…, up to 20): a roll may have any of them. `types` limits a rule to some damage types, elements and tags: it applies when the damage is any of them (`[]` = all damage, e.g. a flat Damage Reduction). `except` lets some of them past the rule: `{ "name": "", "kind": "reduce", "types": [], "value": 5, "except": ["magic"] }` is DR 5/magic. An older `"type": "fire"` is read as `["fire"]`. `by` (a resource's name) takes the value from that resource on the target instead of `value`, e.g. `{ "name": "", "kind": "reduce", "types": ["fire"], "by": "Fire soak" }`; a target without it (or at 0) isn't changed. `by` may also be a number its effect was told (`"%Value"`), as `types` and `except` may be its words: with one effect, *Weakness*, with the parameters *To* and *Value*, `{ "name": "Weakness", "kind": "weak", "types": ["%To"], "value": 0, "by": "%Value" }` is any creature's weakness to anything. A silver bullet: the attack tag `silver`, and the rule `{ "name": "Werewolf", "kind": "weak", "types": ["silver"], "value": 5 }`, or a `reduce` with `"except": ["silver"]`. `"highest": true` counts only the biggest of each kind of rule on a token (Pathfinder 2); left out, they add up. An attack may ignore some of the flat reductions, and then of flat armor (its `pierce`, `999` for all). `order`: `flat` takes reductions off before the percentages, `percent` after. Before rolling, the roller may also multiply each target's share by ×0, ×½, ×1 or ×2, and mark the targets that made their saving throw. `save` is what a saving throw leaves of the damage: `half` (default), `quarter`, `none` or `full`. `saveEffects` is what it does to the effects the roll puts: `none` (default: none put), `all` (put as they are) or `half` (put for half their turns, rounded up; effects without turns stay so). `attackFrom` names the sheet rolls an attack test may be rolled with (the pop-up offers those on the roller's sheet), `damageFrom` those whose bonus may be added to the damage, `stacking` how an attack's damage type and element (rolled apart) meet reductions: `stack` (default: one attack, each flat reduction and armor once), `apart` (two attacks, each with its own reductions, armor and marks; armor spent once) or `ask` (the roller ticks "Damage rolls stack"), `saveFrom` those a saving throw (`/r save`) may be rolled with. The master adds them from a list of the rolls on the sheets behind the table's tokens.

`soak` lists resources by name in the order damage goes through them, when a roll picks more than one: each takes what it has left, the last takes the rest (no floor); healing fills only the last. A shield is a resource put first. `marks` turns damage into marks before it's taken: `steps` (up to 6) are "damage of at least `at` makes `n` marks", `at` a number or the name of one of the target's resources (its value); `below` is the marks under the first step (0 damage makes none), `every` adds one mark for each that many over the highest step reached (0 = off). Daggerheart: Major → 2, Severe → 3, below 1. Savage Worlds: Toughness → 0, every 4. No steps = damage as it is. `armorDoes` is what armor does: `"off"`, `"step"` (drops the marks one step; below the first step: none; no `every` extras), `"flat"` or `"percent"` (takes `armorBy` off the damage, or that percentage, before the marks). `armorBy` is numbers and the target's resources added up, like `"DR + Power + 2"` (a resource it lacks counts 0), so armor, powers and the like can each be a resource. `armor` names the resource one point of which is spent each time armor helps (`""`: nothing spent, always on); `armorPc` (players' tokens) and `armorNpc` (the rest) say who spends it: `"auto"` whenever it lowers the marks, `"ask"` when the target's controller clicks "Use armor" on the roll. Undoing the roll gives the slot back.

`down` says when each kind of token (`pc`, `npc`, `monster`) faints or dies: `{ "faint": "…", "dead": "…" }`, each a formula of the token's own values (`""`: never). When the last resource of `soak` is at or under it, the token is down; dying is checked first. Tormenta20: `{ "pc": { "faint": "0", "dead": "-max(10, %PV.max / 2)" } }`.

## converters

The scripts that read other sheet formats (see [the converter script](sheet-converter-script.md)), in the order they're tried: a list of `{ "name", "code", "for" }`. `for` (optional) lists the kinds of token whose sheets it reads first (`"pc"`, `"npc"`, `"monster"`); none: all. They merge by name with the table's: one of the same name takes the file's code, new ones are added after.

## actions

What actions (spells, powers, skills' uses) are in this game: the kinds of action, the fields each kind's actions fill in, and what using one costs, all named by the file (see [character sheet JSON](character-sheet-json.md), an entry's `action`). The action's steps are the same in every game. Taken whole: a file with an `actions` block replaces the table's; one without leaves it. Damage types, elements and saves aren't here: they're the targets' `types`, `elements` and `saveFrom`.

| Field | What it is |
|---|---|
| `lists` | Up to 30 lists a field can choose from, each `{ "name", "options" }`; an option is `{ "name", "value" }`, `value` an optional number (a range's distance in the table's unit). `missing` (optional, below): how an option the sheet doesn't list is rolled |
| `sizes` | The name of the list that is the game's token sizes (below); left out, the standard squares |
| `kinds` | Up to 12 sorts of action, each `{ "name", "fields", "costs", "spends", "steps", "mods", "check" }`. `mods` and `check` are below, under **Mods** |
| `library` | Up to 5,000 actions kept with the game, each `{ "label", "text", "sort", "action", "passive", "grants" }` (`sort` is the game's own word for what it is, "Race", "Class": choices and the creation guide list by it; `grants` is below, under **Grants**; a `passive` alone is enough: a feat, a worn item; see the sheet's `passive`): `action` as a sheet entry's (up to 4,000 characters of JSON), `text` its rule text (up to 4,000). The builder's *Save to list* adds one (or updates the one with that name). The list, folded above the builder, imports them from a file (a system file's `actions.library`, a JSON sheet's entries with an `action`, or copied sheet entries; one of the same name is replaced), finds them by name or kind, loads one into the builder, copies it as a sheet entry, or takes it out |

An action may also carry `options` (enhancements picked when it's cast: added cost, dice, `perDie` (so much for each die of the step's own damage), DC, fields, `effects`: names with commas, which go on along with the action's own effect and end with it, and `resisted`: the effect left on who makes the save, in place of the action's); the builder edits them under its steps. See the sheet's `action`.

An action says who resists it and what it costs, not the effects it puts on: `resist` (`{ "save": "Vontade", "dc": "%{CD}", "onSuccess": "half" | "none" }`, or `outcome`), `resisted` (the effect, by name, left on who makes the save instead of the action's; it may name a field, `"%{Se resistir}"`), `hold` (the name of one of the system's `holds`: its caster keeps it going), `cost` (paid when it's used) and `upkeep` (`[{ "resource": "PM", "formula": "1" }]`: paid when it's used and again at each of its caster's turns, while the effect it put on lasts). An action with several `effect` steps, each on its own targets, is held once: one hold and one upkeep for them all, and they end together. A step with `"save": false` isn't resisted: the action's `resist` is for the others.

An action's `degrees`, `[{ "degree": "Critical failure", "effect": "Paralyzed" }]`, puts another effect in place of its own on a target whose save comes to that degree (one of `targets.degrees`, by name).

An action may carry `uses`: `{ "n": 1–99, "per": "round" | "scene" | "day" }`, how many times it may be used each round, scene or day. Casting it spends one; with none left it isn't cast, except by the master. Its bearer keeps what's left as an effect named `◷ ` and the action's name (`◷ Fúria`, shown `1/3`), gone (all back) at its bearer's next turn (`round`), at the scene's end (`scene`), or when the master removes it (`day`).

A kind's `fields` (up to 20) are `{ "name", "type", "list", "default", "role" }`. `type` is `"text"`, `"number"`, `"choice"` (from the list named by `list`), `"formula"` or `"row"` (another row of the sheet, below); `default` is what an action that leaves the field out gets. `role` tells the table what a field is for: `"range"` (a number or a choice; its option's number is the distance) or `"dc"` (a formula or a number: the resistance's difficulty, unless the action gives its own), or `"save"` (text or a choice like *Vontade anula*, *Fortitude metade*: the resistance, its first word the save and *metade/anula/parcial* what a success does; *nenhuma* or *-* removes it), `"defense"` (a choice from `"@defenses"`: what an attack is compared to), `"threat"` and `"times"` (a number or formula: an attack's critical range and multiplier, 19 and 3 for *19/x3*) or `"type"` (text or a choice: an attack's damage type, *Corte*, *Fogo*), `"react"` (text or a choice: what the entry does when its bearer is hit, in the maker's own words, *metade*, *reduz o dano em*, *aumenta a defesa em*, *teste*) and `"reactBy"` (a number or formula: how much, for all but *metade*), `"duration"` (text or a choice: how long the effects it puts on last, *Cena*, *3 rodadas*, *1d4 rodadas*, *1 minuto* (10 rounds), *1 dia* (until taken off); *Instantânea*, *Sustentada* and others leave each effect its own). One of each per kind.

`"list"` may also name one of the game's own lists, kept elsewhere in the file: `"@resources"` (PV, PM…), `"@damage"` (`targets.types` and `elements`), `"@saves"` (`targets.saveFrom`), `"@attacks"` (`targets.attackFrom`), `"@defenses"` (`targets.defense`) and `"@effects"` (the names of `effects`).

**Not on the sheet** (a list's `missing`, in the workshop under the list's columns): how to roll an option a JSON sheet doesn't list, so a sheet needs only the skills that differ. It is a formula (up to 120 characters). A name in it that is one of the list's columns becomes the option's cell: a number, or the sheet entry the cell names. Other names are the sheet's own entries. A power, spell or attack with the option's name doesn't count as the sheet listing it, and formulas that use the name mean the skill.

```json
"lists": [{ "name": "Perícias", "missing": "floor(%Nível/2)+%Atributo",
  "columns": [{ "name": "Atributo", "kind": "list", "list": "Atributo" }],
  "options": [{ "name": "Atletismo", "cells": { "Atributo": "Força" } }, { "name": "Misticismo" }] }]
```

At level 7 with Força 4, a sheet without Atletismo rolls it at +7. D&D 5e: `"floor((%Ability-10)/2)"`, with an `Ability` column.

- An option with that cell empty (Misticismo above) gets no such roll: leave it empty for trained-only skills. A save or an opposed test asked with it still rolls the dice alone.
- What the sheet lists wins. A skill with training or a bonus of its own goes on the sheet.
- Effects on the skill or on the whole list, and passives that name the skill (an armor's penalty), count.
- The sheet shown doesn't change and nothing is written to it. PDF sheets don't use it.

**Token sizes** (`sizes`, picked in the system's **Tokens** tab): each option of the list it names is a size, its `value` how many squares wide it is (1 to 6). The list's columns of kind `"mod"` (*Modifies*, with `to`) say what a size changes: `to` is a sheet roll (`"Furtividade"`), a resource (`"Defesa"`) or a list (`"Perícias"`: each of its options), and an option's `cells` hold the numbers. A name on its own wins over the same one from a list. A column's `for` makes it count only on some rolls: those with that attack tag, or for which that option was picked from a pinned list; a list's name (`"Manobra"`) means any of its options. It counts for whoever rolls and for whoever resists, and never on a resource.

```json
"sizes": "Tamanho",
"lists": [{ "name": "Tamanho", "columns": [{ "name": "Furtividade", "kind": "mod", "to": "Furtividade" }, { "name": "Manobra", "kind": "mod", "to": "Teste de Manobra", "for": "Manobra" }],
  "options": [{ "name": "Médio", "value": 1 }, { "name": "Grande", "value": 2, "cells": { "Furtividade": -2, "Manobra": 2 } }] }]
```

The size is picked on the token. Rolls and the sheet count it while the token has it; a resource is changed on the token and goes back when the size changes. A token with no size of the list changes nothing. After editing the list, rolls follow at once; for resources, pick the size again. If the sheet's total already includes the size, leave it out here.

An effect with `size` sets the size or moves it while it lasts, and the token goes back to its own after. So order the list from small to large. The last effect that sets it counts, then every step (of one `group`, only the biggest up and the biggest down), within the list. A token with a plain number of squares starts from the largest size that takes that many. Don't repeat in the effect what the size already changes. Without a list, steps change the squares.

A kind's `steps` (up to 6) are what its actions do when they give no steps of their own: `{ "do", "hit", "dice", "extra", "extraType", "vs", "effect", "critEffect", "critType", "critDamage", "tags", "pierce", "resource", "remove", "save", "label" }`, `do` one of `atk`, `heal`, `save`, `effect`, `say`. `hit` and `dice` may name the kind's fields: `{ "do": "atk", "hit": "%{Bônus}", "dice": "%{Dano}" }` rolls to hit with the Bônus field (`+12` with the table's dice) and the damage in the Dano field, even when it holds dice (`2d6+%Força`). An attack step takes its damage type from the `type` field, and its critical from `threat`/`times`. Its `extra` is damage added as a part of its own in the roll pop-up; a critical multiplies it when `criticals.effect` is `total` or `all`, and adds it once otherwise (Tormenta20, whose rule is `dice`: `"dice": "%{Dano}", "extra": "%{Atributo no dano}+%{Dano Extra}"`); in `extra`, a field the entry left empty counts as 0, and an `extra` with nothing but empty fields is left out. `extraType` (`"fire"`, or `"%{Extra type}"`) is that extra damage's own type, so each part meets its own resistance (5e's dragon bite: piercing and fire); empty, it takes the attack's. A step's `label` may name fields too: `{ "do": "effect", "label": "%{Efeito}" }` puts on the effect the entry picked in its Efeito field (one from `@effects`), and a `say` step says the field's words. A step that names a field the entry left empty is left out, so a kind may list every step its actions might take and each entry does only what it fills in: with steps `atk` `%Dano`, `heal` `%Cura` and `effect` `%{Efeito}`, a power with only Cura heals, one with Dano and Efeito attacks and puts the effect on. An `atk` step's `vs` makes it an opposed test: the targets roll one of its names (`"Luta, Atletismo"`, or `"%{Contra}"`) against its roll to hit, each with the best they have, and the higher total wins (see `targets.ties`). Its `effect` (`"Caído"`, or `"%{Efeito}"`) is put on the targets it hits; an empty field means none. Its `critEffect` (`"Sangrando"`, or `"%{Efeito no crítico}"`) is put only on those it crits, besides the `effect`, and its `critType` (`"Necrótico"`) is the type its damage has on them instead of its own; `extra` and other added parts keep theirs. Its `critDamage` is the critical's own damage: `"%{Critical}"` in place of what `criticals` gives, `"+%{Deadly}"` added to it once, not multiplied; an empty field means none. None of the three is used in an opposed test. Its `tags` (`"silver, %{Traits}"`) are attack tags (`targets.tags`), and its `pierce` (`"5"`, `"%{Pierce}"`) how much of the targets' flat reduction it ignores. An `atk` or `heal` step's `resource` (`"Ammo"`) is the one it takes or fills instead of the table's first. An `atk`, `heal` or `effect` step's `remove` (`"Poisoned, Disease"`, or `"%{Remove}"`) names the effects it ends on those it lands on, by name or tag, before putting its own; not on who makes the save. One `heal` step may heal and cure, and an `effect` step with only `remove` just cures. An action's option may fill the field it names (`"fields": { "Remove": "Blinded" }`). An `atk`, `heal` or `effect` step with `"save": false` doesn't ask for the action's save. A Tormenta20 maneuver: `{ "do": "atk", "hit": "%{Perícia}", "vs": "%{Contra}", "effect": "%{Efeito}", "dice": "%{Dano}" }`.

**Mods** (an enchantment on a sword, an improvement on an armor): saved actions put on an entry of a sheet. A kind's `mods` (up to 4) say which its entries take: `{ "kind", "field", "is" }`, the library's entries of that `kind` whose `field` (names with commas) has one of the words in `is`. `is` may name a field of the entry itself (`"%Tipo"`); without `field`, every entry of the kind fits.

```json
"kinds": [
  { "name": "Ataque", "mods": [{ "kind": "Modificação", "field": "Serve em", "is": "Arma" }], "fields": [] },
  { "name": "Armadura", "check": true, "mods": [{ "kind": "Modificação", "field": "Serve em", "is": "%Tipo" }], "fields": [] }
],
"library": [{ "label": "Reforçada", "text": "…",
  "action": { "kind": "Modificação", "fields": { "Serve em": "Armadura leve, Armadura pesada, Escudo" }, "steps": [] },
  "passive": { "fields": { "Defesa": "+1", "Penalidade": "+1" } } }]
```

- A mod's `passive.fields` change the entry it's on, and only that one: `"+1"`, `"-1"`, `"+1d6"` or `"+2[frio]"` add; a plain number or a formula (`"=…"`) takes the field's place, and a formula that names its own field means what it was (`"=max(1,%Espaços-1)"`). A field the entry doesn't have is skipped.
- **Dice steps:** a `formula` field may name a `list`: there `"+1"` and `"-1"`, from a mod or an option, move its first die that many steps instead of adding 1 (`"+1d6"` still adds). Each option of the list is a die, and its text columns `"-2"`, `"-1"`, `"+1"`, `"+2"`, `"+3"` what it becomes: `{ "name": "1d8", "cells": { "-1": "1d6", "+1": "1d10" } }`. A list without such columns is a ladder: `"+1"` is the next option. Steps are added up first, then looked up from the weapon's own die; past the last column they go on from the die reached, if it's on the list. A die that isn't on it stays as it is.
- Its `passive.changes` change the rest of the sheet (`Fortitude +1`) while the entry counts. A mod with no `passive` is only its text.
- The entry stays as written: taking the mod off undoes it. An entry holds up to 12.
- `"check": true` on a kind gives each of its entries a box, ticked at first: off, its bonuses don't count (its `"total": "all"` columns still do). `"check": false` on an entry takes the box off.

**Grants** (optional: what a race, class or background brings): `grants` on a library entry, written in the file or in System → Actions → *What it gives*. Picking it on a sheet, or its ★ later, lists what it gives, each with a tick; nothing is written until the player confirms, and Undo takes it back.

```json
{ "label": "Fighter (class)", "text": "…", "grants": { "per": "Level", "steps": [
  { "first": true, "check": ["Strength save", "Constitution save"], "add": { "Armor training": "All armor, shields" }, "choose": ["Skills: two from …"] },
  { "first": false, "add": { "Armor training": "Light and medium armor, shields" } },
  { "add": { "Class": "Fighter" }, "changes": "Hit Dice (max) +{level}", "entries": { "Class features": ["Second Wind"] } },
  { "level": 2, "entries": { "Class features": ["Action Surge"] } }
] } }
```

| Field | What it is |
|---|---|
| `per` | The sheet entry that holds the character's level. With it the entry asks for its own level, kept as its value, and `per` is raised to the sum of them all. Without it (a race) its steps with a `level` go by the sheet's own, and it's offered again once a class goes up |
| `steps[].level` | The step counts from this level on; left out, always |
| `steps[].first` | `true`: only if it's the first of its sort on the sheet (a first class); `false`: only if it isn't (multiclass) |
| `entries` | Library entries to add, by section and name. One already on the sheet isn't offered |
| `set` | A value for an entry, only if it's empty or 0: what the player wrote is never replaced. `"Hit Dice (max)"` is its maximum, `"Metros (Terrestre)"` a table's cell: entry, then column |
| `add` | Words added to an entry's list; those already there are skipped |
| `changes` | Bonuses (`Strength +2`) kept on the race's or class's own entry: removing it takes them off. `{level}` is its own level |
| `check` | Boxes to tick: `"Strength save"`, or a named box, `"Perception (proficient)"` |
| `pick` | Choices the player makes in the same window, below |
| `choose` | Lines the player reads and does by hand |

A `pick` is "choose `n` of these":

```json
"pick": [
  { "title": "Ability scores", "n": 2, "does": "number", "from": ["Ability scores +1"] },
  { "title": "Skills", "n": 2, "does": "box", "from": ["Acrobatics", "Athletics"], "to": "proficient" },
  { "title": "Fighting style", "sort": "Fighting style", "to": "Class features" }
]
```

| Field | What it is |
|---|---|
| `n` | How many (1 when left out) |
| `does` | `entry` (the default) adds library entries, `number` changes numbers, `box` ticks boxes, `word` adds words to a list |
| `from` | The options. A section's title stands for all its entries. `word` with none: the player types |
| `sort`, `where` | For `entry`, instead of `from`: all the library entries of a sort, or those whose fields have these words (`{ "Class": "Wizard" }`) |
| `to` | The section it goes to, the box it ticks or the list it's added to. `"Level {Level}"` takes the entry's own field |
| `repeat` | `true`: the same one may be picked again |
| `shared` | `true`: `n` is one number for all the entry's `shared` picks together ("two, among skills and powers") |

**Character creation** (optional): `actions.creation`, up to 20 steps. With it, an empty sheet of the system has a **Create character** button, at a table and in the profile. Any step can be skipped, and the sheet is written on as always. Edited in System → Actions → *Character creation*.

It isn't needed for the button to be there. The steps used are the first of these that exist:

1. the sheet's own (`creation` in the sheet's file, written in Sheet workshop → **Character creation**);
2. the system's, below;
3. automatic ones, worked out from the sheet: a step for each section with values to write or that takes new entries.

```json
"creation": [
  { "title": "Race", "sort": "Race", "to": ["Racial traits"] },
  { "title": "Ability scores", "text": "Put 15, 14, 13, 12, 10 and 8 in the order you like.", "fill": ["Ability scores"] },
  { "title": "Equipment", "to": ["Weapons", "Armor"] }
]
```

`sort` lists that sort to pick from, into the section of `to`; `to` alone offers what those sections take; `fill` shows entries, or whole sections, to write in.

`count`, with `fill`, shows how many boxes the character has to tick, and how many are left or over. It never blocks. The number comes from what the sheet's entries give (the class's fixed boxes and picks); `extra` is a formula added to it.

```json
{ "title": "Skills", "fill": ["Skills"], "count": { "box": "trained", "extra": "%Intelligence" } }
```

`kit` (up to 20 parts) is the starting equipment, shown above the step's sections:

| Field | |
|---|---|
| `title`, `to` | Its name, and the section it goes to. For a roll, the number: `"Gold (Amount)"` |
| `from` | Library entries: one is picked, or `"all": true` adds them all |
| `roll` | Dice instead of `from`. Rolling again replaces the last roll |
| `when`, `unless` | Only with, or not with, any of these on the sheet (a class, a proficiency) |

```json
"kit": [
  { "title": "Pack", "to": "Equipment", "from": ["Backpack", "Bedroll"], "all": true },
  { "title": "A martial weapon", "to": "Weapons", "from": ["Longsword", "Battleaxe"], "when": ["Martial weapons"] },
  { "title": "Gold", "to": "Gold (Amount)", "roll": "4d6" }
]
```

Only a sheet made in the app is offered numbers. A finished one (converted, a PDF, from another site) already has them: it's offered only the `entries`, unticked, with their bonuses off.

A kind's `spends` (up to 4) take from the **sheet** instead of a resource: ammo, charges, potions. Each is `{ "column", "formula", "row", "leaves" }`:

- `column`: the number column that pays. Several, by commas, and the first one filled in on that row pays: `"Charges, Quantity"`.
- `formula`: how much, from the action's fields: `"1"`, `"%Spends"`. One that names an empty field takes nothing, so a rope of the same kind as the potion isn't used up.
- `row` (optional): a field of the kind with the type `"row"`, naming the row that pays (a bow's arrows). Left out, the action's own row pays (a potion, a wand).
- `leaves` (optional): a row that gains what was taken, added to the sheet when it isn't there: `"Empty flask"`, or a field, `"%Leaves"`. Left out, nothing is left.

A field of type `"row"` is filled in with the name of another row of the same sheet. `"of": { "kind": "Item", "field": "Type", "is": "Ammunition" }` says which rows are offered; `field` and `is` are optional.

```json
{ "name": "Weapon", "fields": [ { "name": "Ammunition", "type": "row", "of": { "kind": "Item", "field": "Type", "is": "Ammunition" } } ],
  "spends": [ { "column": "Charges, Quantity", "formula": "1", "row": "Ammunition" } ] }
```

`spending`, beside `kinds`, is what happens: `"off"` (nothing is taken), `"count"` (taken, with no warning), `"warn"` (the default: the chat says when there wasn't enough) or `"block"` (players can't use it without enough; those who run the table can). A column never goes below 0. Undoing the roll gives it back. A token with no sheet spends nothing.

A kind's `costs` (up to 4) are `{ "resource", "formula", "most" }`: what using one spends, worked out from the action's fields and the user's sheet. `"pick(%Círculo, 1, 3, 6)"` is 1, 3 or 6 by circle; `most` is a formula the cost may not pass (`"%Nível"`). A field's name works in a formula like a sheet entry's; a choice field gives its option's number, or, when the option has none, the sheet entry it names (*Luta*, *Força*: `%{Perícia utilizada}` is the sheet's Luta). A text field holding dice (`1d8+%Força`) is rolled by the step that names it.

Tormenta20 ([docs/examples/tormenta20-actions.json](examples/tormenta20-actions.json), a file with only this block), shortened:

```json
"actions": {
  "lists": [
    { "name": "Execução", "options": [{ "name": "Padrão" }, { "name": "Movimento" }, { "name": "Completa" }, { "name": "Livre" }, { "name": "Reação" }] },
    { "name": "Alcance", "options": [{ "name": "Pessoal" }, { "name": "Toque", "value": 1.5 }, { "name": "Curto", "value": 9 }, { "name": "Médio", "value": 30 }, { "name": "Longo", "value": 90 }] }
  ],
  "kinds": [
    { "name": "Magia",
      "fields": [
        { "name": "Círculo", "type": "number", "default": "1" },
        { "name": "Execução", "type": "choice", "list": "Execução", "default": "Padrão" },
        { "name": "Alcance", "type": "choice", "list": "Alcance", "role": "range" },
        { "name": "Duração", "type": "text" },
        { "name": "CD", "type": "formula", "default": "10+floor(%Nível/2)+%{Atributo-chave}", "role": "dc" }
      ],
      "costs": [{ "resource": "PM", "formula": "pick(%Círculo, 1, 3, 6, 10, 15)", "most": "%Nível" }] }
  ]
}
```

`%{Atributo-chave}` is an entry the sheet has (the class's spell attribute). D&D 5e would cost a slot (`{ "resource": "Slots", "formula": "1" }`, or one resource per level); a game with no costs leaves `costs` empty. A file in the older shape (`activations`, `ranges`, kinds with `costByCircle`, `limit`, `dc`) is read into this one.

## models

The model sheets new characters start on (`+ Empty sheet` when adding a token): a list of `{ "title", "for", "sheet" }`. `sheet` is a whole JSON sheet (`"format": "criticaltable-sheet"`, see [character sheet JSON](character-sheet-json.md)), already emptied; `for` lists the kinds of token it's for (`"pc"`, `"npc"`, `"monster"`), each kind taken by the first model that names it. A table that loads them keeps them in its master's cloud, from the Sheets panel or from the profile's table management; without a linked cloud the rest loads and a notice says the models didn't.

## macros

Buttons shared with everyone who plays at the table (up to 30, each name once). The master can change or remove them there; see [macros](dice.md#macros) for what a line may hold. In the System workshop: the Macros tab.

```json
"macros": [
  { "name": "Initiative", "icon": "⚡", "lines": ["/r 1d20+%Initiative"] },
  { "name": "Horde attack", "color": "#e53935", "lines": ["/r 4d20"], "for": ["monster"] }
]
```

`name` and `lines` (1 to 10) are needed; `icon` and `color` are optional. `for` lists the kinds of token it shows for (`"pc"`, `"npc"`, `"monster"`); without it, all.

## bestiaries

Where the game's monsters are, up to 5, each kept in a file of its own: see [bestiary files](bestiary-file.md).
In the System workshop and at the table: **Sheets** -> **Bestiaries**.

```json
"bestiaries": ["https://github.com/me/my-game/blob/main/bestiary.json", { "asset": 123, "title": "My monsters" }]
```

- A public link, starting with `https://`. It works anywhere.
- One on CriticalTable's bestiary shelf, by its number: the workshop fills it in. It works on this site, while its owner shares it.

Older files have one link in `"bestiary"`: it's still read.
