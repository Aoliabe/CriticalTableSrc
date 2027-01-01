# Bestiary files

A bestiary is many monsters in one file: each with its whole sheet, a picture, a size and the keywords it's found by. It goes beside a
[system file](system-file.md), which can point to it by link.

Make one without code in the **Bestiary workshop** (Profile -> Create). At the table, **Game master -> Bestiary** finds its monsters and adds them.

Ready to use: [D&D 5e 2014](examples/dnd5e-2014-bestiary.json) (317 monsters), [D&D 5e 2024](examples/dnd5e-2024-bestiary.json) (330) and
[Pathfinder 2e, Monster Core](examples/pathfinder2-bestiary.json) (491).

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
      "id": "goblin",
      "name": "Goblin",
      "token": "https://example.com/goblin.png",
      "size": "Small",
      "keywords": ["Humanoid", "Goblinoid", "Small", "CR 1/4", "Duyshdakk"],
      "effects": [{ "name": "Weakness", "params": { "To": "fire", "Value": 5 } }],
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
| `credits` | no | Whose work it is and under which licence, up to 4,000 characters. |
| `monsters` | yes | Up to 2,000. |

Each monster:

| Key | Required | What it is |
|---|---|---|
| `sheet` | yes | A whole [character sheet](character-sheet-json.md). A monster without one is left out. |
| `id` | no | Its permanent id: small letters, numbers and dashes, up to 40. With one, the monster can be renamed and the tokens already placed still find it. The workshop gives one to each. |
| `name` | no | Up to 60 characters; the sheet's name when there's none. Each name is used once: a second *Goblin* is read as *Goblin 2*. |
| `token` | no | A link to its picture (`https://`). It must be public. |
| `size` | no | One of the system's sizes by name (`"Large"`), or how many squares it takes across (`2`). |
| `keywords` | no | Up to 20, of up to 40 characters each. |
| `effects` | no | What its token always has, up to 10: see [Effects](#effects). |

## Keywords

Any words that help you find a monster: its type, its habitat, its challenge. A keyword of your own makes a group: give *Duyshdakk* to every
monster of that army. They only help to search. None of them limits what you can add to a table, and a challenge is a word like any other.

The D&D files have type, subtype, size and challenge (`CR 1/4`).

## Effects

Effects of the system that a monster's token gets when it's added: a weakness, a resistance, an immunity, regeneration.

```json
"effects": [
  { "name": "Resistance", "params": { "To": "slashing, piercing", "Value": 5, "Except": "silver" } },
  { "name": "Fast healing", "params": { "Amount": 7 } }
]
```

| Key | Required | What it is |
|---|---|---|
| `name` | yes | The effect's name in the [system file](system-file.md). One the system doesn't have does nothing. Each counts once. |
| `params` | no | What the effect is told, by the name of each parameter: words or a number. |
| `shown` | no | `true`: the players see it too. Otherwise only the game master does. |

What they do is up to the system: its damage rules, modifiers and effects by turn. Tokens already on the map keep theirs when the file changes.

## From a system file

```json
"bestiaries": ["https://github.com/me/my-game/blob/main/bestiary.json"]
```

Up to 5, in the system's **Sheets** tab, in the workshop and at the table:

- **A public `https://` link.** A GitHub page's link works as it is.
- **One from the bestiary shelf**, yours or someone else's.
- **A file of yours**, dropped there or picked from your library, Google Drive or OneDrive. A dropped file is saved to your Google Drive or
  OneDrive, so one of them has to be linked.

In the workshop, a private file has to go on the shelf first, since others couldn't open it: the page asks, and **Share and add** makes it
public. At your own table it stays private.

## In the workshop

1. Pick the **System**: a system file of your library. Its model sheets, lists and saved actions fill the form.
2. **New monster**: name, size, keywords, a public picture link, its effects, and the sheet. **Add** puts it on the list; ⧉ copies one, × removes it.
3. **Bring files** adds many sheet files at once, or the monsters of another bestiary.
4. **Save** keeps it in your Google Drive or OneDrive; **Download** gives the file.

## At the table

Only those who run the table see the page. It shows the monsters of all the table's bestiaries: the system's, and up to 5 more
added in **System -> Sheets -> Bestiaries**, by dropping a file, from your library, the bestiary shelf or by link. A filter shows one file's only; a name that's in two files says which it's from.

- Search by name and keywords: `goblinoid cr 1`.
- The monsters in the scene come first, then those that share keywords with them.
- Choose how many of each with − and +, then **Add**. **Hidden** adds them unseen by players.
- **Reload** reads the files again after you change them.
- **Keep a copy**, in Bestiaries, saves a linked or shelf file to your own cloud, so it can't disappear.

Each token has its own HP. Its sheet is read from the bestiary: a monster removed there, or renamed when it has no `id`, loses its sheet on the
tokens already placed. Taking a bestiary off the table, or removing its file from your library, doesn't.

A shelf bestiary stays in its owner's cloud. When they stop sharing it, the section says **No longer shared**, and its monsters' sheets
no longer open. The tokens stay, with their HP.
