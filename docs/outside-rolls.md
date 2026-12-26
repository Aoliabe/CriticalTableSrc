# Rolls from other programs

A character sheet outside CriticalTable can roll into the table's chat. The dice are rolled by CriticalTable's server, as any other roll, and appear as the person whose page it is.

## Beyond20 (D&D Beyond)

1. Install the [Beyond20](https://beyond20.here-for-more.info) extension.
2. In its options, show the advanced ones and add `https://criticaltable.com.br/*` to "List of custom domains to load Beyond20". The `/*` is needed. At the table, the gear → **Integrations** has the address to copy.
3. Press **Apply**, beside that list, and allow it when the browser asks. Without it Beyond20 never loads at the table. If Apply says it can't request permissions, open the options from the browser's extensions page. For an address with a port (`http://localhost:5173`), Apply doesn't work in Beyond20 2.21.0: click the extension's button on the table's page and allow it there.
4. Reload the table: "Beyond20 connected" appears.
5. Roll from the D&D Beyond sheet, in the same browser.

The **Integrations** tab also turns it off, for this browser only.

**Rolls**

- Attacks bring their roll to hit, advantage and damage. The table's d20 decides a critical, which uses Beyond20's critical dice, or the table's own rules when there are none.
- D&D Beyond's digital dice are already rolled: the numbers are written in the chat, marked as rolled there.
- Whispered rolls work only for those who run the table. A player's isn't sent, so it's never shown to everyone by mistake.

**Attacks on targets**

Mark the targets first: point at a token and press **T**, or use the target button on its card. **Esc** unmarks them all. With none marked, rolls just go to the chat.

- An attack is compared with each target's defense, and its damage goes to those it hits. The table's rules apply: resistances, approval by the master, undo.
- A spell with a save asks the targets for it when the table's rules let targets roll saves. Otherwise the damage pop-up opens, to mark who saved.
- Healing heals the marked targets.
- When Beyond20 sends the damage apart from the roll to hit, it only goes to the targets that were hit.

**Hit points and conditions**

- Changed on D&D Beyond, they change on the token with the character's name. Another token can be chosen in **Integrations**. You need to be able to edit it.
- A character shows up in **Integrations** after its first roll or change of hit points, and stays there when the page is reloaded (monsters don't).
- **Add token**, there, makes one for a character that has none, with its hit points, armor class and speed. Its picture isn't brought: D&D Beyond doesn't let other sites use it.
- It's one way: damage taken at the table isn't sent to D&D Beyond. Enter it there too, or the next change there (or opening the sheet) puts the old number back on the token.
- Turn order isn't read yet.

## Your own program

Any script or extension running on the table's page can send a `CriticalTable_Roll` event:

```js
document.dispatchEvent(new CustomEvent("CriticalTable_Roll", { detail: {
  from: "My sheet",
  name: "Goblin troop",
  title: "Shortbow",
  note: "Range 80 ft",
  rolls: [
    { kind: "hit", dice: "1d20+4", threat: 20 },
    { kind: "damage", dice: "1d6+2", label: "Piercing" },
  ],
} }));
```

| Field | Meaning |
|---|---|
| `from` | the program's name |
| `name`, `title` | who rolls, and what |
| `note` | text said before the rolls |
| `secret` | `true`: only for those who run the table, who alone may ask for it |
| `heal` | `true`: its `damage` heals the marked targets |
| `save` | the marked targets' save against its damage: `{ name: "Dexterity", dc: 15 }` |
| `rolls` | up to 12, each with `dice` ([notation](dice.md)) or `total` |

Each roll:

| Field | Meaning |
|---|---|
| `dice` | rolled by the table |
| `total` | already rolled elsewhere: written as text, marked so |
| `label` | what it is: "Piercing" |
| `kind` | `hit`: may be a critical; `damage`: more after a critical, by the table's rules; `critical`: extra dice rolled only after a critical, and then `damage` stays as it is. Without it, a plain roll |
| `threat` | for a `hit`, the number from which it's a critical |
| `outcome` | for a `hit` already rolled elsewhere: `"critical"` or `"miss"`, whatever the defense |

A page can only send to a table open in the same tab: there's no address to send to from elsewhere yet.
