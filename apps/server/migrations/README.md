# Database changes

Changes to the MySQL schema, in the order they were made. Run them in order. The
`CREATE TABLE` files use `IF NOT EXISTS`, so running them twice is harmless; `003` and
`005` fail the second time ("Duplicate column name" / "Duplicate key name"), which is also harmless.

| File | What it adds | Used by |
|---|---|---|
| `000_base_schema.sql` | The tables from before 001 (`users`, `sessions`, `user_assets`, `session_invites`…), copied from the development database on 2026-11-23: structure only, nothing new | Setting up an empty database: a new machine, production, the automatic tests |
| `001_session_invite_links.sql` | Table `session_invite_links` | Invite links in the Session drawer, and `POST /api/session-access/:id/join-by-link` |
| `002_session_resource_types.sql` | Table `session_resource_types` | Session → Tokens (which resources tokens track) and the bars under tokens |
| `003_resource_kind.sql` | Column `session_resource_types.kind` (`bar` or `value`) | Bars (now / max) vs. single values like Defense |
| `004_session_messages.sql` | Table `session_messages` | The table chat and `/r` dice rolls (last 100 shown to anyone who joins) |
| `005_messages_created_index.sql` | Index `session_messages.idx_messages_created` | Keeps the automatic chat cleanup fast |
| `006_session_scenes.sql` | Table `session_scenes` | The map, grid and tokens of each table, kept across server restarts |
| `007_characters.sql` | Tables `user_characters`, `character_files` | Characters (Level 1): name, picture and sheet files, linked to tokens |
| `008_character_portrait_crop.sql` | Columns `user_characters.portrait_scale`, `portrait_x`, `portrait_y` | How a character's picture is framed in its circle (like the profile picture); also the starting framing of a token made from it |
| `009_fight_and_mentions.sql` | Columns `session_scenes.fight` and `session_messages.mentions`; `session_messages.kind` also takes `event` | The turn order (Adventure panel, the strip over the map), effects on tokens, and @names in the chat |
| `010_private_messages.sql` | Column `session_messages.is_private` | What the chat says about hidden tokens, only for those who run the table |
| `011_session_notes.sql` | Table `session_notes` | Session notes: the Notes panel at the table and the Notes button in the profile |
| `012_scene_settings.sql` | Column `session_scenes.settings` | The Game master panel: what players see of monsters' HP |
| `013_session_maps.sql` | Table `session_maps`, column `session_scenes.active_map`; copies what was on each table into its first map | Several maps per session (Game master panel → Maps). `session_scenes` keeps only `settings` and `active_map`; its older columns stay, unused |
| `014_session_handouts.sql` | Table `session_handouts` | Handouts: Game master panel → Handouts, and the players' Notes |
| `015_map_fog.sql` | Column `session_maps.fog` | The fog of war: Game master panel → Maps → Fog of war |
| `016_map_vision.sql` | Column `session_maps.light`; `vision` on characters' tokens; `sharedSight` in the settings | How far characters see: Game master panel → Maps → Vision |
| `017_google_login.sql` | `users.password` may be NULL; `users.google_id` is used | Logging in with Google |
| `018_sheet_marks.sql` | Table `sheet_marks` | Corrections of what can be rolled on PDF sheets |
| `019_discord.sql` | Column `users.discord_id`, table `session_discord` | Logging in with Discord, and the Discord channel of a table: Game master panel → Social → Discord |
| `020_logins_ended.sql` | Column `users.logins_ended` | A new password logs you out everywhere (profile → Account) |
| `021_session_music.sql` | Tables `session_tracks`, `session_music`; `user_assets.file_type` also takes `audio` | Music everyone hears: Game master panel → Music |
| `022_map_drawings.sql` | Column `session_maps.drawings` | Areas and drawings on the map: Adventure panel → Tools |
| `023_grid_settings.sql` | Table `grid_settings` anew, one row per map; copies the grids there from `session_maps.grid` (which stays, unused) | The grid: Game master panel → Maps → Grid |
| `024_sheet_values.sql` | Table `character_sheet_values` | What's typed in a character's fillable PDF sheet (its window's ✎: Write in the sheet) |
| `025_reports_and_bans.sql` | Tables `asset_reports`, `banned_emails`, `admin_actions`; columns `users.is_admin`, `users.banned_at`, `users.newsletter`, `user_assets.taken_down_at`, `user_assets.takedown_reason` | Reporting friends' and public assets (Profile → Assets → Report), the admin page (`/admin.html`: reports, takedowns, bans by email, the CyberTipline, the newsletter) and the newsletter choice (Profile → Account) |
| `026_json_assets.sql` | `user_assets.file_type` also takes `json` | The master's effects table (Game master panel → System → Effects), a JSON file in their own Google Drive/OneDrive |
| `027_terms_and_news.sql` | `users.terms_accepted` (may already be there: added by hand), `users.language`; new tables `site_terms`, `site_news` | The terms of service everyone agrees to on the profile page (new ones from the admin page ask everyone again and make a news item); the newsletter to those of one language. The first terms are `termsOfService.txt`, put in on start |
| `028_news_and_privacy.sql` | Columns `site_news.title`, `body`, `link`, `created_by`; `site_terms.doc` (`terms` or `privacy`) | News written on the admin page (News tab) in everyone's profile; the privacy policy edited on the admin page (Privacy tab) and shown by `/privacy.html`. The first policy is `Privacy.txt` (plain text, project root), put in on start; a first HTML policy never edited is replaced by it |
| `029_scenes.sql` | Columns `session_maps.pictures`, `walls`, `entrance` (JSON) | Scenes with maps inside: each row is a scene holding several maps (moved, turned, mirrored, resized, shown or hidden to players), its walls (block movement and sight) and where players come in. A row without `pictures` turns its `background` into its one map |
| `031_portraits_from_tokens.sql` | No new columns: characters with no picture take their token's (from the owner's library). **Run once by hand**, not on startup | Profile → Characters showed only an initial for characters made at a table from a dropped picture |
| `032_sheet_versions.sql` | Column `sessions.control_sheets`; tables `character_sheet_versions`, `session_sheet_choices` | Profile → Sessions → Manage: "Control character sheet changes"; a player's changes become new versions, and the masters pick the file and version the table uses (Personagens → Auditar) |
| `033_cloned_from.sql` | Column `user_assets.cloned_from` | Profile → Assets → Shared with me: "Clone" on a friend's Google Drive/OneDrive file copies it into your own cloud |
| `035_user_blocks.sql` | Table `user_blocks` | Blocking someone: profile → Social → Blocked (no friend requests, no asking to join your tables) |
| `036_player_cards.sql` | Table `player_cards`; columns `user_characters.on_card`, `card_note` | The public player card: profile → Account → Public card (bio, I am, languages, systems, hours, looking for a table, who sees it, characters shown); opened by clicking a name in Social |
| `037_public_tables.sql` | Column `sessions.public`; table `session_cards` | Public tables: the Public checkbox in a table's Manage window, its public card (system, languages, hours, about, open spots), and the Session Finder in profile → Social |
| `038_join_wants.sql` | Column `session_join_requests.wants`; `session_cards` spots become totals | Asking to play or to watch from the finder; the Manage window accepts or rejects requests; a table leaves the finder once its player (or spectator) slots are taken |
| `039_sheet_resources.sql` | Column `session_resource_types.to_sheet` | System → Resources: the change-token-and-sheet toggle; on, damage, heals, costs and each turn's changes go into the character's sheet too (bars start on) |
| `040_tutorial.sql` | Table `site_settings`; columns `sessions.tutorial_of`, `sessions.tutorial_for`; the built-in `Mestre Tutorial` account (no email, no password), its id in `site_settings` `tutorial_master` | The player tutorial: Admin → Tutorial picks the template table (`tutorial_table`); `POST /api/tutorial/start` gives each person their own copy, run by Mestre Tutorial; copies unused for 7 days are deleted |
| `041_map_lights.sql` | Column `session_maps.lights` | Scene → Perception → Lights: lights the master puts on a map (`[{ id, x, y, range, level }]`); within its range and line of sight a cell counts as lit with that light's level for each token's sight |
| `042_map_shades.sql` | Column `session_maps.shades` | Scene → Perception → Fog of war: twilight and darkness painted with the fog's tools (`{ twilight, dark }`, each a packed fog mask); tokens see there with that light's sight. `fog:op`, `fog:state` and `fog:undo` carry `layer` |
| `043_table_mode.sql` | Column `sessions.mode` (`full` or `light`; every older table is `full`) | Light tables: chosen when creating a session; Profile → Sessions → Manage → "Full mode" turns a light table full, never back (`session:makeFull`); the table learns its mode from `session:mode` |
| `044_dice_skins.sql` | Tables `dice_skins`, `user_dice_skins`; column `users.dice_skin` | Dice skins: Admin → Dice skins (catalog from `apps/web/assets/Dice`, offers, give/take); Profile → Account → Dice skin (yours, Get more); a 3D throw with "Skin" carries the picked skin's look |
| `047_json_kind.sql` | Column `user_assets.json_kind` (`sheet` or NULL) | The sheet workshop (`/sheet-workshop.html`, Profile → Create): sheets it saves are marked `sheet`; its Shelf lists the public ones (`GET /api/media/public?kind=sheet`); `POST /api/media/json-kind` marks one of your own JSON files; a clone keeps the mark |
| `048_token_characters.sql` | Column `user_characters.for_token` (0/1) | Characters made for a monster's token (or its copies) aren't listed among their owner's and are deleted with their last token |
| `049_resource_kinds.sql` | Column `session_resource_types.for_kinds` (`monster`, `pc,npc`…, NULL = all) | A resource only some kinds of token have |
| `050_scene_exits.sql` | Column `session_maps.exits` (JSON) | Exits: areas that lead to other scenes; `entrance` holds an area too now (an old point is read as a small area around it) |
| `051_sheet_shadows.sql` | Table `character_sheet_shadows` | A character's file in another format (a Roll20 export), as a table's rules converted it: saved when its owner opens it at a table or converts it in My characters; deleted with the file |
| `052_session_macros.sql` | Table `session_macros` | Each person's macros at each table (`GET/POST /api/session-macros/:sessionId`, `/order`, `PATCH`/`DELETE …/:macroId`); `shared`: see 053 |
| `053_shared_macros.sql` | Column `session_macros.for_kinds` | Macros with `shared` = 1 are the table's: everyone who plays uses them, those who run it change them; `for_kinds` ("pc,npc"): the kinds of token they're offered to |

No tables changed, but what's in them did (2026-11-25): `session_scenes.settings` also holds `system` (the game's rules for criticals:
Game master panel → System) with `system.measures` (`unit` and `diagonals` of all the table's grids; without it, those of the map the
players are on), and tokens in `session_maps.tokens` may hold `kind` (`pc`, `npc` or `monster`); their `owner` is who controls
them, which those who run the table may change.

Also no tables changed (2026-12-01): `session_scenes.settings` may hold `spectatorsSeeAll` (true: spectators see all that isn't hidden
or under the fog, whatever the light and the walls; otherwise what the party sees): Game master panel → Maps → Vision → Spectators see.
Tokens added by players are now kept with `kind: "pc"` (before, none, so a player's token became a monster once its owner left).

Also no tables changed (2026-12-02): `system` in `session_scenes.settings` may hold `converter` (`{ name, code }`: the master's
converter script, at most 200,000 characters; Game master panel → System → Sheets; docs/sheet-converter-script.md). Saved
system files carry it too.

Also no tables changed (2026-12-06): `system.effects` entries may hold `start: true` (their "each turn" changes come at the start of
the bearer's turn); a token's effect may hold `within` (a kept area's drawing id: it works only on turns the bearer is in it); a
drawing in `session_scenes` may hold `inside` (the tokens in that area now).

Also no tables changed (2026-12-07): `system` may hold `vision` (`{ normal, twilight, dark }`, each a number in the grid's unit or
null), the table's standard sight: a character whose own box for that light is empty sees that far; null there too is no limit.
Set in Scene → Perception → Vision → Standard. Saved system files carry it.

Also no tables changed (2026-12-06): a wall in `session_maps.walls` may hold `door` (`{ open?, locked?, broken?, token? }`): a door,
drawn with Scene → Perception → Walls → Door or read from a `.uvtt` file's portals. An open or broken door lets moves and sight through;
`token` is the "Door" token that gives it hit points (it breaks at 0). Players may only open and close doors beside their tokens.
`user_assets.provider` may be `browser`: a guest's file kept in the browser (IndexedDB), never in a cloud.

Also no tables changed (2026-12-06): `system` may hold `turns` (`{ mode: "off" | "count" | "warn" | "block", moves, actions, bonus, reactions,
movesAsActions, actionsAsMoves, splitMoves }`, the turn economy; counts 0–9); a map's `fight` may hold `spent` (`{ [tokenId]: { m, a, b?, r, run? } }`,
what each token used this turn; cleared when its turn begins). A `chat:target` roll may carry `cost` (`action`, `action2`, `action3`, `bonus`,
`reaction`, `free`; an action when missing). New socket event `fight:react` `{ id }`: a save that costs the token's reaction.

Also no tables changed (2026-12-07): `system.turns` may hold `speed` (the name of a token resource, e.g. "Deslocamento": how far one move
goes, in the grid's unit; "" counts moves, not distance); `spent` entries may hold `d` (cells gone in this move) and `p` (moves or actions
paid for it). New socket events `map:lights` (client) and `lights:state` (server), `{ lights }`.

Also no tables changed (2026-12-03): that `converter` became `converters`, a list (`[{ name, code }]`, tried in order; at most 6,
400,000 characters in all). A stored `converter` (and a saved system file's) is read as a list of one; the next save writes
`converters`.

Also no tables changed (2026-12-03): `system` may hold `model` (`{ asset, title, type: "pdf" | "json" }`), the table's model
sheet: a file in the library of whoever set it (a master). A player at that table may attach that one file to their own
characters (`POST /api/characters/:id/files` with `session`), so new characters start on an empty sheet; `character_files`
then links a player's character to the master's asset, which the player may read (library `visible()`). Saved system files
don't carry it.

Also no tables changed (2026-12-16): `system.targets.defense` may be a list of resource names (up to 6; a string still works),
and `system.targets.saveBy` is `players` (default) or `targets`. Roll messages in `session_messages` may hold, in `targeted`:
`attack.defense`, `attack.crit`, `again` (times rolled again), and per hit `against`, `rolled` (a target's save, while it waits)
and `react` (`{ name, does, n?, costs? }`, a reaction to being hit). Sheet entries' `action` may hold `whenHit`
(`{ does: "half" | "cut" | "save" | "defense", by? }`) and an `atk` step `defense`. Later the same day (magic armor):
`system.targets.guardLasts` is `attack` (default) or `turn`; a hit's `react` may have `does: "defense"` and `effect` (the id of
the token effect it put on); a token's `effects` (in `session_scenes`) may hold `guard` (the defense bonus, taken off when the
bearer's turn begins). Later still (opposed tests, maneuvers): `system.targets.ties` is `bonus` (default), `roller`, `target`
or `again`; `targeted` may hold `vs` (`{ names, ask, auto? }`: the names the targets roll against the attack, and who still has
to), a hit `opposed` (`{ total, expression, name?, mine?, ties? }`); a kind step and an `atk` step may hold `vs` and `effect`.
Test data: none.

Also no table changed when music from YouTube came (2026-11-25): a track in `session_tracks` may have, in `asset`, `mime`
`video/x-youtube` and `assetId` `youtube:<the video's 11-character id>`, with `size` 0 and no `lib`. No file goes around for it:
each page plays it with YouTube's own player.

## How the tables get created

- **Automatically:** when the backend starts, `src/schema.ts` (`ensureSchema()`) runs
  every `CREATE TABLE IF NOT EXISTS` above and adds missing columns. If it fails, the server logs
  `Could not update the database schema:` and keeps running. The invite-link
  features won't work until the table exists.
  The base tables (`000`) are **not** created this way: on an empty database, run that file first:

  ```powershell
  Get-Content apps/server/migrations/000_base_schema.sql | mysql -u <admin user> -p <database name>
  ```

- **By hand** (for example on a production database where the app's user can't create tables):

  ```powershell
  Get-Content apps/server/migrations/001_session_invite_links.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/002_session_resource_types.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/003_resource_kind.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/004_session_messages.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/005_messages_created_index.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/006_session_scenes.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/007_characters.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/008_character_portrait_crop.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/009_fight_and_mentions.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/010_private_messages.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/011_session_notes.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/012_scene_settings.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/013_session_maps.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/014_session_handouts.sql | mysql -u <admin user> -p <database name>
  ```
  ```powershell
  Get-Content apps/server/migrations/015_map_fog.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/016_map_vision.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/017_google_login.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/018_sheet_marks.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/019_discord.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/020_logins_ended.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/021_session_music.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/022_map_drawings.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/023_grid_settings.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/024_sheet_values.sql | mysql -u <admin user> -p <database name>
  Get-Content apps/server/migrations/025_reports_and_bans.sql | mysql -u <admin user> -p <database name>
  ```

Apart from 003, 008, 009, 010, 012, 013, 015, 016, 022 and 029 (new columns on tables these migrations created), no existing tables or columns were changed, except `users` (017: `password` may be NULL; 019: new column `discord_id`; 020: new column `logins_ended`; 025: new columns `is_admin`, `banned_at`, `newsletter`; 027: `terms_accepted`, `language`) `user_assets` (021: `file_type` also takes `audio`; 026: and `json`; 025: new columns `taken_down_at`, `takedown_reason`) and `grid_settings` (023: replaced; what it held, if anything, stays in `grid_settings_old`). Invite links reuse the existing
`session_invites` table (logged-in users, with status `accepted`) and the
`session_join_requests` table (guests, with status `approved`).

## Making someone an admin

There is no button for it: the admin page (`/admin.html`, linked from nowhere) answers "Not found" to everyone whose
`users.is_admin` isn't 1. Give it by hand, then log in with that account, open `/admin.html` and type its password again
(that lasts 30 minutes):

```sql
UPDATE users SET is_admin = 1 WHERE email = 'the-admin@example.com';
-- and to take it back
UPDATE users SET is_admin = 0 WHERE email = 'the-admin@example.com';
```

A taken-down asset keeps its row (as evidence, and so its owner can't add it again); `taken_down_at` hides it everywhere.
A ban is a row in `banned_emails` (so the email can't register again) plus `users.banned_at`; unbanning removes both.
Everything an admin does is in `admin_actions`.

## How long chat is kept

The backend deletes chat messages older than **`CHAT_KEEP_DAYS`** days. It checks at startup and
every 6 hours, deleting in batches of 5,000. Set it in `apps/server/.env`:

```
CHAT_KEEP_DAYS=90
```

- Not set or empty: **90 days**.
- `0`: keep messages forever.
- At startup the server logs which rule it uses, e.g. `Chat: keeping messages for 90 days.`

For scale: a message takes roughly 100–300 bytes and a dice roll with its breakdown roughly
300–600 bytes, so even a very busy session (~1,000 messages) stays under 1 MB.

## Where table images live (not in the database)

The scene (`session_scenes`) only stores each image's fingerprint and, when known, which library item
it can be fetched from. The bytes come from, in order:

1. the browser's own saved copy (IndexedDB),
2. another player online (peer-to-peer),
3. the owner's cloud library, through `GET /api/session-asset/:sessionId/:assetId`
   (only for people at that table, and only for files that table uses).

When someone puts a new image on the table and has **Google Drive or OneDrive connected**, the browser
uploads a copy straight to their cloud (Drive: a `CriticalTable` folder; OneDrive: `Apps/<app name>`),
adds it to their library, and the table remembers that library item. Images picked from your own
library aren't uploaded again.

- Google needs the `drive.file` permission to save: users connected before this change must
  **reconnect Google Drive** once in their profile.
- Server-side fetching is capped at 25 MB and image/video types (see `streamMedia.ts`).

## Automatic tests (since 2026-11-23)

They add **no rows and no tables to your database**. They run on a separate MySQL of their own, in the
folder `apps/server/.test-mysql`, whose database `criticaltable_test` is dropped and rebuilt on every run from
`000_base_schema.sql` plus `ensureSchema()`, so every run also proves that an empty database can be set up
that way. The people and tables in it are made by the tests through the app itself
(`apps/server/test/support/server.ts`). To remove all of it, delete that folder.

The ownership-handover fix of 2026-11-23 changed no tables. It did change what a handover writes: the new
owner's `session_invites` row is deleted (`sessions.user_id` says who owns it) and the old owner gets a row
(`admin`, `accepted`). Before it, a handover left a row with role `owner`; the local database had none of those.
For another database, find them with `SELECT * FROM session_invites WHERE role = 'owner';`

## Test data created on 2026-11-22 (local database)

These rows were made while testing the app locally. Nothing else was added or changed.

| Table | Row | How it was made |
|---|---|---|
| `users` | `user_id 3`, display name `TestGM_e1dh87`, email `ct-test-e1dh87@example.test` | Registered through `POST /api/register` with a random password nobody kept. Use "Forgot your password?" or set a new hash if you want to log in as it. |
| `sessions` | `b6d9528a-eb45-49f7-9b2a-103c8ab832ec`, name `Test Table`, owner 3, scheduled `2026-11-28 20:00` | Created on the profile page, scheduled in the Session drawer |
| `sessions` | `Throwaway Table` | Created and then deleted again while testing the inline delete confirmation (no longer exists) |
| `session_invite_links` | token `FWgEPIWwW8c6ReBdxatB6dRF`, role `player`, no expiry, used once | Session → Invite → Create link |
| `session_join_requests` | guest `Guest Gina`, `approved`, role `player` | A script joining through the invite link above |
| `session_join_requests` | guest `Waiting Will`, `approved`, role `spectator` | A script using "Ask to join", then allowed from the Session drawer |
| `session_join_requests` | guest `Grid Checker`, `approved`, role `player`, **4 rows** (one per test run) | A script joining through the invite link to check the grid, resources and tokens it receives, and that players can't change the grid |
| `session_join_requests` | guest `Grid Watcher`, `approved`, role `player` | Second script guest, listening to check that a player's grid change isn't shared |
| `session_join_requests` | guest `Ruler Rita`, `approved`, role `player`, **2 rows** | Script guests checking that rulers are shared both ways while tokens move |
| `session_join_requests` | guest `Chatty Cleric`, `approved`, role `player` | Script guest reading the chat history, chatting and rolling |
| `session_messages` | 6 messages on "Test Table": from `TestGM_e1dh87` a hello and rolls `1d20+5 attack`, `4d6kh3 strength`, `2d20kl1 disadvantage`; from `Chatty Cleric` a hello and `1d8+3 heal` | The chat panel and the guest script (bad rolls like `/r 1d1` are refused and not saved) |
| `user_assets` | `asset_id` 21 `Test map.png` (image) and 22 `Test character sheet.pdf` (pdf), owner `TestGM_e1dh87`, links to `example.test` (not real files) | Inserted directly to check the Assets tab: Map/Token only for images and videos, "Open" for other files |
| `user_assets` | `asset_id` 23 `W3C logo (public test image).png`, provider `link` → `https://www.w3.org/Icons/w3c_home.png`, owner `TestGM_e1dh87` | A real public image, to test loading a map from its owner's library when nobody online has it |
| `session_join_requests` | guest `Late Larry`, `approved`, role `player` | Script guest checking that a latecomer can load the saved map (and a stranger can't) |
| `session_scenes` | the scene of "Test Table": map = asset 23, a 40 px grid, one token "scout" | Restart test (the scene came back after restarting the backend) |
| `user_assets` | `asset_id` 25 `Aria character sheet (public test PDF).pdf`, provider `link` → `https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf`, owner `TestGM_e1dh87` | A real public PDF, to test sheets |
| `user_characters` | `Aria the Bard` (picture = asset 23, sheet private by default after the tests) and `scout` (made from the token; later given picture = asset 23 and the PDF sheet), owner `TestGM_e1dh87` | Profile → Characters, and "Link a character" on a token |
| `character_files` | Aria ← asset 25 (the PDF); scout ← asset 25 | Attaching a sheet (profile picker, "choose from your library") |
| `session_join_requests` | guest `Sheet Peeker`, `approved`, role `player`, **5 rows** | Script guest checking private vs. public sheets, and the table's show/hide override |
| `session_scenes` | "Test Table" also gets a token "Aria the Bard" linked to that character, and "scout" linked to its new character | Linking tokens to characters |
| `session_scenes` | the "Aria the Bard" token's image was changed to a generated purple "A" (`aria-new.png`, only in the test browser, no cloud copy) | Token → More… → Change image… → Save image |
| `session_join_requests` | guest `Image Watcher`, `approved`, role `player`, 1 row | Script guest checking that everyone sees a token's new image |
| — | no table changes: character pictures are now also kept in the browser (IndexedDB `vtt-assets`, key `lib:<asset id>`), nothing new on the server | Profile → Characters |
| `user_characters` | new framing columns filled by the tests: scout's picture removed and put back (framing reset to 1 / 0 / 0); Aria framed at zoom ≈1.59 | The picture dialog (✕, library, zoom) in the profile and at the table |
| `session_scenes` | the "Aria the Bard" token's image is the W3C logo again (asset 23), framed like the character (zoom ≈1.59) | "Also use it for this token" in the table's picture dialog |
| `user_assets` | asset 23 was briefly the test account's profile picture (`is_user_token = 1`), then removed (`is_user_token = 0`, back to the default chicken) | Profile picture dialog: library → Save, then ✕ → Save |
| `session_resource_types` | `HP` `#e53935` (created automatically) and `Mana` `#1e88e5` for "Test Table" | Session → Tokens → Add resource → Save for everyone |
| `session_resource_types` | `Defense` `#43a047`, kind `value`, for "Test Table" (later test) | Session → Tokens → Add resource → "Single value" → Save for everyone |
| `users` | `user_id 4` `PublicTester_b1` (`publictester_b1@example.test`) and `user_id 5` `AssetTester_a1` (`assettester_a1@example.test`), password `correct horse 1` (the e2e one) | Registered through `POST /api/register` to check the profile's Public Assets list, search and download (2026-11-27) |
| `user_assets` | `asset_id 70` `W3C public logo`, owner `PublicTester_b1`, `share_rule = 'all'`, link → `https://www.w3.org/Icons/w3c_home.png`; `Goblin sheet` (pdf, link → the W3C dummy PDF), owner `AssetTester_a1`, private; `My dragon map` (same W3C logo), owner `AssetTester_a1`, added then removed with the new "Remove" button | Public catalogue, name search, Download and Remove in Profile → Assets. No schema change: search and the public list only read `title`, `link` and `share_rule` |
| `users`, `sessions`, `session_scenes` | `user_id 8` `ConvTester_jd4wuf` (`ct-conv-jd4wuf@example.test`, random password nobody kept); its table `Converter Test` (`06494b2c-ed9b-4386-a057-d13b951607ec`), whose system holds a tiny test converter `conv-b.js` | Registered through `POST /api/register` to try several converters in System → Sheets (2026-12-03) |
| `users`, `sessions`, `session_invite_links`, `session_maps` | `user_id 17` `GuestUxGM_1206` (`ct-guestux-1206@example.test`, password `guest ux test 1206`); its table `Guest UX test` (`c3b8aa53-2622-4407-9792-0a7a0bd837be`), invite link `guestuxlinkguestuxlink17`, guest `Guest Gary` with a token `Gary`; scene map `94282341-5c97-43cb-85fa-ee2f42c9dd25` holds test walls `door-test-near`, `door-test-locked`, `door-test-far`, `wall-test-1`, `wall-test-2` and a `Porta` token linked to the near door | Guests' files in the browser, doors (players open only those beside them, locked ones stay shut) (2026-12-06) |
| `users`, `site_settings` | `user_id 18` `Mestre Tutorial` (no email, no password), `site_settings` `tutorial_master` = 18 | Made by migration 040 on startup (2026-12-06). Test copies of "Guest UX test" were made and removed; `tutorial_table` was set and removed again |
| `users`, `sessions`, `session_maps` | `Turns Tester` (`turns-test@example.test`, password `WRlRPB7IogaFAjb8`); its table `Turns test` (`0a21b974-a6ba-42ea-9809-e66c1cf15cb4`) with tokens `Goblin` and `Orc` (fake asset `aaaa…`) in a fight, turn economy on | The turn economy's panel and the dots on the turn order, in the browser (2026-12-06) |
| `session_maps` | On `Guest UX test`'s scene: door pictures (generated wood-plank PNGs, closed look) on `door-test-near` and `door-test-far`, and `door-test-far` left open | Door pictures, the doors list in Objects, doors hidden outside players' sight (2026-12-07) |
| `site_settings`, `sessions` | `tutorial_table` = `c3b8aa53-2622-4407-9792-0a7a0bd837be` ("Guest UX test" as the tutorial template); Turns Tester's copy `a327e502-9f79-4d5c-a5b4-b10d5395ba1f` (`tutorial_for` 19). To see the tour again in a browser, clear localStorage `ct-tour-done:<you>` | The guided tour (2026-12-07) |
| `user_assets` | `asset_id 133–135`, owner `Mestre Tutorial` (18), provider `site`: `Mighty_Blade_Human_Warrior_PT.JSON`, `Mighty_Blade_Elf_Archer_PT.JSON`, `loginArt1.png` (the tutorial library; what Admin → Tutorial → Add does). Turns Tester's own copies of the warrior sheet and the picture, and a `Gavenger` token on its tutorial copy | The tutorial library and the tour's token steps, in the browser (2026-12-07). No schema change: `site` is a new `provider` value |

### Recreate the test data elsewhere

Register a user through the app first (so the password is hashed properly), then:

```sql
SET @owner = (SELECT user_id FROM users WHERE display_name = 'TestGM_e1dh87');
SET @sid = UUID();
INSERT INTO sessions (session_id, name, user_id, scheduled_at)
VALUES (@sid, 'Test Table', @owner, '2026-11-28 20:00:00');
INSERT INTO session_invite_links (token, session_id, role, created_by)
VALUES ('replace-with-24-random-chars', @sid, 'player', @owner);
INSERT INTO session_resource_types (session_id, name, color, sort_order)
VALUES (@sid, 'HP', '#e53935', 0), (@sid, 'Mana', '#1e88e5', 1);
-- a single-value resource
INSERT INTO session_resource_types (session_id, name, color, kind, sort_order)
VALUES (@sid, 'Defense', '#fdd835', 'value', 2);
```

Guests are created by the app when someone opens the invite link and types a name.

### Remove the test data

```sql
-- deleting the session cascades to its invites, join requests, invite links, resource types, chat and scene
DELETE FROM sessions WHERE session_id = 'b6d9528a-eb45-49f7-9b2a-103c8ab832ec';
DELETE FROM user_characters WHERE user_id = (SELECT user_id FROM users WHERE display_name = 'TestGM_e1dh87');
DELETE FROM user_assets WHERE user_id = (SELECT user_id FROM users WHERE display_name = 'TestGM_e1dh87');
DELETE FROM users WHERE display_name = 'TestGM_e1dh87';
DELETE FROM user_assets WHERE user_id IN (SELECT user_id FROM users WHERE display_name IN ('PublicTester_b1', 'AssetTester_a1'));
DELETE FROM users WHERE display_name IN ('PublicTester_b1', 'AssetTester_a1');
DELETE FROM sessions WHERE session_id = '06494b2c-ed9b-4386-a057-d13b951607ec';
DELETE FROM users WHERE display_name = 'ConvTester_jd4wuf';
DELETE FROM sessions WHERE session_id = 'c3b8aa53-2622-4407-9792-0a7a0bd837be';
DELETE FROM user_assets WHERE user_id = (SELECT user_id FROM users WHERE display_name = 'GuestUxGM_1206');
DELETE FROM users WHERE display_name = 'GuestUxGM_1206';
DELETE FROM sessions WHERE session_id = '0a21b974-a6ba-42ea-9809-e66c1cf15cb4';
DELETE FROM users WHERE email = 'turns-test@example.test';
-- the tutorial (040): copies first, then the account
DELETE FROM sessions WHERE tutorial_for IS NOT NULL;
DELETE FROM user_assets WHERE provider = 'site';
DELETE FROM site_settings WHERE name IN ('tutorial_master', 'tutorial_table');
DELETE FROM users WHERE display_name = 'Mestre Tutorial' AND email IS NULL;
```
