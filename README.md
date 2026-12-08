This is the modest start at a personal project: a new vtt, with the goal to enable people to add any tabletop game in a virtual envirollment. It is crawling out of a dream, very slowly. Hope anyone who sees it enjoys it.

## Where things are

| Folder | What's in it |
|---|---|
| `apps/web` | The pages, their styles and icons |
| `apps/server` | The backend and its database migrations |
| `packages/shared` | What both must agree on: types, rules and socket events |
| `e2e` | The browser smoke test |

In `packages/shared/src`: `roles.ts` (who may do what), `limits.ts` and `names.ts` (how much, how long),
`events.ts` (every socket event with its data), `commands.ts` (what `/r initiative:…`, `/r effect:…` and `@name` mean), and the types of everything on the table. The backend enforces these
rules and the pages use the same ones; change them there, once.

## How the backend is built

Each feature has its folder in `apps/server/src/features` (accounts, friends, sessions, characters, library, cloud, scene,
tokens, drawings, fight, resources, chat, notes, handouts, music, discord, transfers), made of the same parts:

| File | What it does | What it doesn't know |
|---|---|---|
| `*.routes.ts`, `*.sockets.ts` | Read what a page sent, call the service, send the answer | The rules, the database |
| `*.service.ts`, `*.rules.ts` | The rules. Say no with `forbidden("…")`, `invalid("…")`… (`core/errors.ts`) | Express, Socket.IO, SQL |
| `*.repository.ts` | The SQL | The rules |

- `src/app.ts` puts everything together: a service gets what it needs as arguments, so features don't import each other.
- `src/core` is what they all share: the database, answers and refusals, who is asking, telling a table what changed.
- A new cloud storage is a file like `features/cloud/onedrive.ts` and its name in `app.ts`.
- `test/layers.test.ts` fails when a file reaches into a layer it shouldn't know.

## How the pages are built

Each page is an HTML file with its folder in `apps/web/src` (`loginSrc`, `registerSrc`, …), in React. The table
(`sessionSrc`) has two halves: the tabletop (`engine`: plain TypeScript on the page itself, which knows nothing of the
panels) and the panels around it (`panels`, React).

- `sessionSrc/store`: what both halves share. `tableStore.ts` holds the table and what's open, `sync.ts` keeps it as the
  backend says, `actions.ts` is what people do. Panels read it with `useTable`, the tabletop subscribes to it.
- `sessionSrc/engine`: `camera` (moving and zooming), `map`, `grid`, `fog` (seeing it, its tools, and how far characters see), `tokens` (drawing, dragging, arrow keys) and `ruler`.
  `view.ts`, `cells.ts`, `ruler/measure.ts` and `uvtt.ts` are only arithmetic, tested on their own in `apps/web/test`.
- `sessionSrc/panels/adventure`: the turn order (its list, and the strip over the map) and effects. A picture in
  `apps/web/assets/effects` named like an effect (`blind.png`, `mage-armor.png`) is used for it by itself.
- `sessionSrc/panels/master`: the Game master panel. A session has several maps, each with its own tokens, grid and turns; players
  are at one of them and hear only of that one (`apps/server/src/core/live.ts`, `features/scene/maps.service.ts`).
- `src/shared/sheet`: what can be rolled on a PDF sheet (and, in `values.ts`, what it says about the table's resources), by plain rules that know no game: its fields and formulas (`detect.ts`), or only
  what's printed (`text.ts` puts it together, `printed.ts` reads it). Both are tested on their own. A game's words may help with names
  (`tormenta20.ts`). `read.ts` takes the fields out of the PDF; its scripts never run. Shown by `panels/sheets/PdfSheet.tsx`.
- Tools (`engine/tools`): the ruler, pings, areas, the pencil and the eraser. `shapes.ts` is only arithmetic.
- Music (`engine/music.ts`): the backend keeps the time (which track began when), every page plays its own copy of the file there.
- `sessionSrc/files`: maps, token pictures and music, from player to player (`peers.ts`, WebRTC), from the owner's cloud, or from
  this browser's own copy.
- `src/ui`: what React pages share. `Form` and `Field`, `ActionButton` (busy, then says how it went; may ask first),
  `useLoad` and `useList` with `ItemList` (data from the backend, in pages), `Modal`, `useHash`, and `mount` (starts a page,
  and shows a message instead of going blank if it breaks). `DomPart` holds a piece built by framework-free code.
- `src/ui/files`: the picture dialog, the file picker and the imports, the same in the profile and at the table.
- `src/shared`: framework-free code any page can use. `api.ts` asks the backend and turns its refusals into messages;
  `socketRequest.ts` does the same over the socket.

## Running it

All commands run in this folder. `npm install` once covers everything.

- Backend (`http://localhost:3000`): `npm run server`, with its settings in `apps/server/.env`.
- Pages (`http://localhost:5173`): `npm run dev`, with its settings in `apps/web/.env`.
- Discord (logging in with it, and a table's channel) is off until `apps/server/.env` has `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET`, of an application made at https://discord.com/developers/applications. Its OAuth2 redirects:
  `http://localhost:3000/api/discord/callback` and `http://localhost:3000/api/discord-channel/callback` (elsewhere, with
  `DISCORD_REDIRECTS` in place of `http://localhost:3000`).
- A new, empty database: run `apps/server/migrations/000_base_schema.sql` once; see the README there.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | The real backend over HTTP and sockets, feature by feature; the pages' arithmetic; the layers of both |
| `npm run test:e2e` | The real pages in Chrome: accounts, the profile, a table: its panels, its tabletop, files from player to player (a few minutes; `npx playwright test e2e/profile.spec.ts` runs one file) |
| `npm run typecheck` | Types everywhere |
| `npm run check` | All of it, plus the production build |

The tests never use your database. They start the `mysqld` installed on this computer a second time, with
its own empty data folder (`apps/server/.test-mysql`, safe to delete) on its own port, and stop it afterwards.
The first run takes a little longer, to create that folder. If `mysqld` isn't found, set `MYSQLD_PATH`; to use
another test server, set `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER` and `TEST_DB_PASSWORD` (its database
`criticaltable_test` is **emptied** on every run). For Edge instead of Chrome: `PW_CHANNEL=msedge`.

A test marked `it.fails` / `test.fail` describes a bug we know about and haven't fixed yet. Fixing it makes
the test report that it unexpectedly passes: then remove the `fails`.
