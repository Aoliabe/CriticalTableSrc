# Bestiary files

A bestiary is many monsters in one file: each with its whole sheet, a picture, a size and the keywords it's found by. It goes beside a
[system file](system-file.md), which can point to it by link.

The table's Bestiary page, where you search it and add monsters, is still being made. Until then, a monster's sheet is added on its own (a file of
[`dnd5e-2014-monsters`](examples/dnd5e-2014-monsters/), for example).

Ready to use: [D&D 5e 2014](examples/dnd5e-2014-bestiary.json) (317 monsters) and [D&D 5e 2024](examples/dnd5e-2024-bestiary.json) (330).

## The format

JSON, in a file ending in `.json` or `.txt`, up to 8 MB.

```json
{
  "format": "criticaltable-bestiary",
  "version": 1,
  "name": "My monsters",
  "system": "D&D 5e (SRD 5.1)",
  "monsters": [
    {
      "name": "Goblin",
      "token": "https://example.com/goblin.png",
      "size": "Small",
      "keywords": ["Humanoid", "Goblinoid", "Small", "CR 1/4", "Duyshdakk"],
      "sheet": { "format": "criticaltable-sheet", "name": "Goblin", "sections": [] }
    }
  ]
}
```

| Key | Required | What it is |
|---|---|---|
| `format` | yes | Always `"criticaltable-bestiary"`. |
| `name` | no | What the bestiary is called, up to 60 characters. When there's none, the file's name is used. |
| `system` | no | The `name` of the system its sheets are for. |
| `monsters` | yes | Up to 2,000. |

Each monster:

| Key | Required | What it is |
|---|---|---|
| `sheet` | yes | A whole [character sheet](character-sheet-json.md). A monster without one is left out. |
| `name` | no | Up to 60 characters; the sheet's name when there's none. Each name is used once: a second *Goblin* is read as *Goblin 2*. |
| `token` | no | A link to its picture (`https://`). It must be public. |
| `size` | no | One of the system's sizes by name (`"Large"`), or how many squares it takes across (`2`). |
| `keywords` | no | Up to 20, of up to 40 characters each. |

## Keywords

Any words that help you find a monster: its type, its habitat, its challenge. A keyword of your own makes a group: give *Duyshdakk* to every
monster of that army. They only help to search. None of them limits what you can add to a table, and a challenge is a word like any other.

The D&D files have type, subtype, size and challenge (`CR 1/4`).

## From a system file

```json
"bestiary": "https://github.com/me/my-game/blob/main/bestiary.json"
```

A public `https://` link. A GitHub page's link works as it is.
