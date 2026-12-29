# Converter scripts: other sheet formats into JSON sheets

A table can read character files of another format (a Roll20 export, a sheet from another site…) as its JSON sheets
([character-sheet-json.md](character-sheet-json.md)) through **converter scripts** that the master adds:
Game master panel → System → Sheets.

When a player gives a token a `.json` that isn't a `criticaltable-sheet`, the table runs the file through the scripts, and
the sheet it returns is shown like any JSON sheet. The file itself stays as it is; replacing or removing a script changes
how it reads the next time it opens.

A table may have several (up to 6, 600,000 characters in all): one game can have several sheet formats, and players
bringing either can still play together. They're tried in the order listed: a script whose `accepts(data)` says no is
passed over, one that fails lets the next one try, and the first that gives back a sheet reads the file.

## Using one

1. Game master panel → System → Sheets.
2. Give it the script in the converter area: drop the `.js` file there, pick it from your library, Google Drive or
   OneDrive, or paste a link to it. A `.js` (or `.mjs`) kept in the library shows only there, not among the files tokens
   are given. Add more the same way; one with the name of one already there replaces it. ↑ tries one earlier, × removes it.
3. Players give their tokens the other format's file as it is (the Roll20 export, say); the table shows it converted.

When the character's owner opens the file at a table, the converted sheet is also kept beside the character, and My
characters → the character shows it like any other sheet, ✎ included. Opening it at a table again refreshes it. A file no
table has opened yet asks which of your tables' scripts to use; ↻ in the sheet's window converts it again. One converted
sheet is kept per file: with two tables that convert differently, the last one stays.

**Filled PDFs** are converted when you ask: open the PDF in My characters or at the table and press ⇄. The sheet it makes is a
new file on the character, beside the PDF; from then on the two are separate, and a change in one doesn't reach the other.

Someone else's script works the same way: you don't need to write one to use one.

## Writing one

`made: true` on the sheet it returns says it holds only the player's choices, as a sheet made in the app: the system's grants
([system-file.md](system-file.md)) then work out the numbers. Without it, the numbers are the ones the script wrote.

A plain `.js` file (no `import`/`export`) that defines a function `convert(data)`:

```js
function convert(data) {
  const c = data.character ?? data;
  return {
    format: "criticaltable-sheet",
    name: c.name,
    sections: [{ title: "Attributes", entries: [{ label: "Strength", value: 16, roll: "1d20+3" }] }],
  };
}
```

- `data` is the player's file, already parsed from JSON. For a PDF it's what is written in its form fields, by field name
  (tick boxes are `true`/`false`): `{ format: "pdf-form", title: "Sheet.pdf", fields: { "Name": "Ana", "Trained": true } }`.
  Have `accepts` check `data.format` and a few field names only that PDF has.
- Return the sheet as an object (or its JSON text). It may be `async`.
- Throw an `Error` to refuse a file: its message is shown to the player (when no other script reads it).
- Optionally, define `accepts(data)` returning `true` for the files that are this script's own (it may be `async`). Do,
  when the table may have other converters: without it the script is handed every file the ones before it don't take.
- Each converter row has CHAR / NPC / MON toggles: a token's sheet is tried first with the converters for its kind (in a
  system file, `"for": ["monster"]`; no `for`: all kinds). The model sheet is also set per kind.
- What it returns is checked like any JSON sheet (the same limits: 50 sections, 300 entries…).

```js
function accepts(data) {
  return Array.isArray(data.character?.attribs ?? data.attribs);     // a Roll20 export
}
```

To try it before adding it, run it in Node on a file of that format:

```
node -e "const fs=require('fs'); const convert=new Function(fs.readFileSync('my-converter.js','utf8')+'; return convert')(); console.log(JSON.stringify(convert(JSON.parse(fs.readFileSync('character.json','utf8'))), null, 2))"
```

Tips:

- Look at a few files of the format, and at what the original site shows for them, before mapping fields: exports often
  keep stale totals that the site recomputes, so recompute what you can from the base values.
- Entries with `roll` become rollable, and `parts` let a total follow its pieces (an attribute, a trained box); see
  [character-sheet-json.md](character-sheet-json.md).
- Spells, powers and the like: give each entry of a `kind` section the name of the system's saved action it is
  (`"from": "Bola de Fogo"`). The script can't see the table's system, but the table can: one that has it fills the
  entry from there, so clean the name of what players add (levels, costs, notes) and leave the rest to the table.
- Keep it one file with no `import`: anything it needs (tables, formulas) goes inside it.

## Where it runs, and what it can't do

The script is the master's code running in every player's browser, so it runs sealed off: in a hidden sandboxed frame of
an origin of its own, inside a worker. It can't see the page, the login, the cookies or the other players, can't reach the
network, and is stopped after **5 seconds**. At most **200,000 characters**.

It is kept in the table's system, so it goes along when the system is saved to a file (System → Files) and loaded at
another table.

## Scripts there are

- **Tormenta20 (Roll20)**: made by `tools/roll20-tormenta20/convert.mjs --script` (see its README), one per Roll20 sheet:
  `tormenta20-Roll20-converter.js` for the older "Tormenta20" sheet (attributes as scores) and
  `tormenta20-jogo-do-ano-Roll20-converter.js` for "Tormenta20 - Jogo do Ano" (attributes as modifiers). Each `accepts`
  only its own sheet's exports, so a table can have both. Warnings about stale Roll20 totals go at the top of the sheet's
  notes.
- **Tormenta20 Ficha Básica (PDF)**: `tools/pdf-tormenta20/tormenta20-ficha-basica-PDF-converter.js`, for the fillable PDF 1.2
  (see its README).
- **Tormenta20 Ficha T20 (Discord app)**: `tools/ficha-t20-discord/ficha-t20-converter.js`, for the app's `.json`. That file
  has choices, not totals, so the script works out the rules (see its README).
