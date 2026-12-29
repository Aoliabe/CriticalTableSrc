# Ficha T20 (Discord) → CriticalTable sheet

`ficha-t20-converter.js` is a table's converter script (docs/sheet-converter-script.md). It reads the `.json` that the
[Ficha T20](https://ficha-t20-discord.the-true-portal.workers.dev/) app downloads and makes a sheet with the lines of the
Tormenta20 model sheet. Tormenta20's system file from `20261228v1` on has it.

That file holds choices (race, levels, powers, items by id), not totals. The converter works out the rules and writes
the numbers: race, class, origin and power bonuses, armour, skills, spells' CD.

- What a weapon gets from its material, improvements and powers is on it as `mods`; damage steps follow the "Passos de Dano" list.
- Powers, spells and items carry the name of the library's action (`from`). One the library lacks comes as its bare name.
- An entry of the library that already has a passive does its own sum: the converter doesn't count it twice.
- Only in the notes: active effects, conditions, partners, and bonuses it can't work out.
- A shield is under Armadura e Escudo only (the app lists it as an attack too).
- One way: press ⇄ again for a new sheet.

## The second one: "Ficha T20, contas da mesa"

`ficha-t20-made-converter.js` reads the same file but writes only the player's choices (`made: true`): race, class and level,
origin, powers, what was picked. The table's own grants work out the numbers, so the sheet goes on growing like one made in the app.

- It needs a system file with grants: Tormenta20 from `20261229v1` on.
- The first that takes a file reads it, and the Discord one comes first. To use this one: Game master → System → Sheets, ↑ until it's above.
- What our library lacks gives no numbers (before `Tormenta20 20261229v4.json` some races, before v3 the variant classes, before v2 Frade): the sheet's notes say which.
- Attack bonuses from powers stay as text.
- The five converters of that file pass the old total limit: an app from before 2026-12-29 drops the last one.

## Making it again

When the app's rules or our library change. Edit `converter.src.js` or `converter-made.src.js`, never the generated files.

    node extract-rules.mjs <the app's page, saved as .html> <rules.json>
    node generate.mjs <rules.json> <system file> [system file to put it in]

It is almost at the 200,000 characters a converter may have: `generate.mjs` stops when it goes over, and something has to
be left out then. The names and numbers in it come from the app's own data.

Tests: `apps/web/test/ficha-t20-discord.test.ts`.
