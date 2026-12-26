# Dice notation

Type `/r` in the chat, then what to roll. `/gm` rolls in secret, for those who run the table. The server rolls the dice with a cryptographic random number generator.

```
/r 2d6+3 sword
```

Anything after the expression is its **label** (`sword`).

## Dice and numbers

| Written | Means |
|---|---|
| `1d20`, `d20` | one twenty-sided die |
| `2d6+1d4+3` | groups and numbers, added (`-` subtracts) |
| `d%` | `1d100` |
| `4dF` | Fate dice: each is −1, 0 or +1 |

Around the whole expression, `max( )`, `min( )` or `avg( )` show each die at its highest, lowest or middle instead of rolling it: `max(2d8+2)` is 18, `min(2d8+2)` is 4, `avg(2d8+2)` is 11 (the average rounds down). Those dice don't explode or roll again.

At most 100 dice per group as written, and 200 counting the ones that explode or are rolled again. Dice have 2 to 1000 sides. An expression has at most 20 parts.

## After the dice

These modifiers go right after a group (`4d6r1kh3`), in any order, each once. They are applied in this order:

1. **Reroll**: `r1`, `r<=2`, `r<3`. A die showing that or less is rolled once more. The first roll shows struck out.
2. **Explode**: `!` means a die at its highest rolls one more die, which may explode too. `!5` means 5 or more explodes. The extra dice show with a dashed border. Fate dice don't explode.
3. **Keep or drop**: `kh3` keeps the highest 3, `kl1` keeps the lowest 1. `dh1` drops the highest 1, `dl1` drops the lowest 1.
4. **Failures** (pools only): `f1` means each die showing 1 or less takes one success away.

## Math

`*`, `/`, `^` (power) and brackets work around numbers and dice: `/r 4*(1500-(2500/50))+(50)^2` = 8300,
`/r (2d6+3)*2 >= 10`. Powers go first, then `*` `/`, then `+` `-`; the total rounds down. Fixed forms
(`max(…)`) and pools don't mix with math.

## Against a number

| Written | Means |
|---|---|
| `6d10>=8` | a **pool**: the total is how many dice show 8 or more |
| `6d10!>=8` | a pool where tens roll again |
| `6d10f1>=8` | a pool where each 1 takes a success away |
| `1d20+5>=15` | the **total** must be 15 or more |
| `1d100<=45` | the total must be 45 or less |

`>` and `<` (without `=`) mean strictly more or strictly less.

## Shortcuts the table understands

The table's game is set in Game master panel → System. Its rolls can be written short:

- `/r +7 stealth` is the main dice plus 7 (`1d20+7`), a number to be under (`1d100<=45`), or a pool (`6d10>=8`). Pools may be set to explode.
- `/r adv +7` and `/r dis +7` roll with advantage or disadvantage (`2d20kh1+7`), when the game has them.
- `/r initiative:@name+8` rolls a token into the turn order.
- `/r effect:@name:blind:2` puts an effect on a token, for 2 rounds.
- `/r attack:@name:sword:@target` opens an attack from the token's sheet (or any entry with an attack step: a spell, a bomb), as clicking it does, on those targets (several: `@Goblin#1 @Goblin#2`; none: those already marked). The start of the attack's name is enough. `/gm attack:…` does it in secret.
- `/r atk 2d6+4 sword` hurts, `/r heal 2d8+2 cure` heals, `/r save Fortitude` asks for a saving throw and `/r effect Net` puts effects only (dice and label optional): a window opens to pick the targets (click tokens, or take those in an area), the resources and any effects. Targets need a resource that rolls may change (HP by default); light tables have none. When System → Rolls names a defense, an attack roll is compared to each target's: only those hit take the damage, doubled (or more) on a critical. System → Criticals may make a natural 1 always miss and the best roll (a natural 20) always hit. Each target's share can be set to ×0, ×½, ×1 or ×2 or marked as saved, and the damage type and element picked; tokens then follow the rules of their effects (resistance, immunity, reduction…), as System → Rolls sets them. The roll then changes them; the master can undo it from the chat. The chat shows every die and number rolled: the attack, each damage, a critical's own damage and the targets' saves and opposed tests. An amount shown before the roll is applied (and always to players) doesn't count resistances nor armor. In the window, an attack, save or opposed test may be a plain number: `25` or `10+7` is the result, with no dice (`+7` still rolls); not in pools nor roll-under games.

## Macros

A macro is a button above the chat box that sends 1 to 10 chat lines, as if you had typed them. `+` makes one, ✎ changes, moves
or deletes them. They're yours, for that table (up to 50). The `+` beside a roll in the chat makes a macro of it: an attack from a
sheet goes in by its name, anything else as it was rolled.

Those who run the table can share a macro with it (up to 30), with everyone or only for characters, NPCs or monsters: tick "Shared
with the table" in its window. Everyone who plays sees it, after their own, and it takes their own token's numbers; only those who run
the table change it. A player can hide one from their own bar: ✎, then click it; again brings it back. One for some kinds of token shows when the token in use is of that kind; those who run the table see them all while
no token is selected.

A system file can bring shared macros ([system file](system-file.md#macros)): loading it adds those whose names the table doesn't have yet.

| In a line | Becomes |
|---|---|
| `%Initiative` | the selected token's number: a resource's current value, or a number or roll bonus of its sheet |
| `%{Sleight of Hand}` | the same, for names with spaces |
| `%HP.max` | the resource's maximum |
| `@me` | the token itself |
| `@target` | the marked targets (point at a token and press T) |
| `?{Bonus\|2}` | your answer to "Bonus", with 2 already filled in |
| `?{Cover\|0\|-2\|-5}` | the one you choose from the list |

`/r 1d20+%Initiative` rolls initiative's bonus; `/r attack:@me:Longsword` attacks the marked targets. With no token selected, your own
character's is used, if you have only one there. When there's no token, or it lacks one of the names, the chat says so and nothing is sent.
`d%` is still a d100.

A macro's questions come together in one small window before anything is sent; the same question is asked once, even on several lines. Cancel
sends nothing. `/r 1d20+%Aim+?{Cover|0|-2|-5}` rolls `1d20+7-2`; an answer may be a `%Name`; `/r attack:@me:?{Weapon|Longbow|Sword}:@target` asks which weapon.

## Rollem (Discord) style

`[2d20dl1+5 Sword] [2d6+3 Damage]` rolls each bracket on its own (`3#d20` rolls three). After `/r atk`, the first is the attack test and the second the damage; `crit 17` (or `crítico 17`) in the first sets the threat.

## Examples by game style

| Style | Roll |
|---|---|
| d20 games | `1d20+5`, `2d20kh1+5` (advantage), `4d6kh3` (an ability score) |
| Percentile | `1d100<=45` |
| Dice pools (tens again) | `7d10!>=8` |
| Pools with botches | `5d10f1>=7` |
| Fate / Fudge | `4dF+2` |
| Exploding steps | `1d8!+1d6!` |
| Reroll ones | `2d6r1+3` |
