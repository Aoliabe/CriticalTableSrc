// Every event that goes through the sockets, with its data. Renaming one, or changing its data, fails the type check
// on both sides until they agree again.
// The types say what our pages send. Anyone can send anything, so the backend still checks what it receives.
import type { ChatMessage } from "./chat";
import type { SheetChange, Vars } from "./effectResources";
import type { Texts } from "./effectTexts";
import type { Drawing, NewDrawing, Pinged, Ruled } from "./drawings";
import type { Fight } from "./fight";
import type { Fog, FogOp, Shade } from "./fog";
import type { Grid } from "./grid";
import type { Handout } from "./handouts";
import type { LogEntry } from "./log";
import type { MapList, MapState } from "./maps";
import type { AssetMeta, Background } from "./media";
import type { HpView } from "./monsters";
import type { OutsideRoll } from "./outside";
import type { CellSpend, HitReact, TargetRoll } from "./targets";
import type { Music, Repeat, Track } from "./music";
import type { Note } from "./notes";
import type { InviteLink, JoinRequest, Member, Role } from "./roles";
import type { Attack, AttackDamage } from "./sheets";
import type { System, TableEffect } from "./system";
import type { RestartAlertEvent } from "./restart";
import type { Area, Exit, ObjectLayer, Picture, PicturePatch, SceneFile } from "./scenes";
import type { DoorLook, Wall } from "./walls";
import type { NewToken, Point, Resource, ResourceDraft, Token, TokenPatch } from "./tokens";
import type { Eye, Light, MapLight } from "./vision";
import type { TableMode } from "./tableMode";

/** The answer to an event that calls back. */
export type Ack = { ok: boolean; error?: string };
type Answer = (r: Ack) => void;
type Failed = (d: { message: string }) => void;
type OfSession = { session_id: string };

/** A session in someone's list. */
export type SessionSummary = OfSession & {
  name: string; user_id: number; role: Role | null; scheduled_at: string | null;
  /** "light" or "full" (light tables may become full, never back) */
  mode: TableMode;
  /** 0 while the invitation isn't accepted yet */
  is_member: number;
  is_new: number;
};
export type SessionMember = { user_id: number; display_name: string; role: Role; status: string };
export type SessionDetails = OfSession & {
  name: string; user_id: number; scheduled_at: string | null; members: SessionMember[];
  mode: TableMode;
  /** of all the pages */
  membersCount: number;
  /** a copy of the tutorial table: the template it came from */
  tutorial_of?: string | null;
};

/** Passing a file straight from one browser to another (WebRTC). `data` is the browser's own signaling data. */
export type TransferSignal = { transferId: string; kind: "offer" | "answer" | "ice"; data: any };

export interface ClientToServerEvents {
  // entering a table
  /** map: the one they looked at before (for those who run the table) */
  "room:join": (d: OfSession & { map?: string }) => void;
  "access:watch": (d: { request_id: string }) => void;
  "access:list": (d: OfSession) => void;
  "access:decide": (d: { request_id: string; approve: boolean; role?: Role }) => void;

  // the list of sessions, and managing one
  /** mode: "light" or "full" (missing = full) */
  "session:create": (d: { name: string; mode?: TableMode; lang?: string }) => void;
  /** the owner turns a light table into a full one; never back */
  "session:makeFull": (d: OfSession) => void;
  "session:list": (d: { page?: number; limit?: number }) => void;
  "session:get_details": (d: OfSession & { page?: number; limit?: number }) => void;
  "session:delete": (d: OfSession) => void;
  "session:schedule": (d: OfSession & { scheduled_at: string | null }) => void;
  "session:invite": (d: OfSession & { display_name: string; role: Role }) => void;
  "session:answerInvite": (d: OfSession & { reply: "accept" | "refuse" }) => void;
  "session:changeRole": (d: OfSession & { user_id: number; role: Role }) => void;
  "session:removeMember": (d: OfSession & { user_id: number }) => void;

  // people at the table
  "members:list": (d: OfSession) => void;
  "members:setRole": (d: OfSession & { key: string; role: Role }) => void;
  "members:ban": (d: OfSession & { key: string }) => void;
  "invite:list": (d: OfSession) => void;
  /** days: 1, 7, 30, or 0 = until turned off */
  "invite:create": (d: OfSession & { role: Role; days: number }) => void;
  /** a new link, emailed (`lang`: the sender's, for one who has no account yet) */
  "invite:email": (d: OfSession & { role: Role; days: number; to: string; lang: string }, answer?: Answer) => void;
  "invite:revoke": (d: OfSession & { token: string }) => void;

  // the maps, for those who run the table; `at`: around where to put the tokens
  "map:look": (d: { map: string }, answer?: Answer) => void;
  "map:add": (d: { name: string; type?: Background["type"]; asset?: AssetMeta; grid?: Grid; /** the picture's size */ w?: number; h?: number }, answer?: Answer) => void;
  "map:rename": (d: { map: string; name: string }, answer?: Answer) => void;
  /** before: which one it comes before; null = last */
  "map:move": (d: { map: string; before: string | null }, answer?: Answer) => void;
  "map:copy": (d: { map: string }, answer?: Answer) => void;
  /** the scene as a file, to keep */
  "map:export": (d: { map: string }, answer?: (r: Ack & { scene?: SceneFile }) => void) => void;
  /** a saved scene, as a new map */
  "map:import": (d: { scene: SceneFile }, answer?: Answer) => void;
  "map:remove": (d: { map: string }, answer?: Answer) => void;
  /** Everyone goes there, with these of the players' tokens. */
  "map:show": (d: { map: string; tokens: string[]; at: Point }, answer?: Answer) => void;
  /** of the map one looks at */
  "map:light": (d: { light: Light }, answer?: Answer) => void;
  /** all the lights on the map one looks at, anew */
  "map:lights": (d: { lights: MapLight[] }, answer?: Answer) => void;
  "token:send": (d: { id: string; map: string; at: Point }, answer?: Answer) => void;

  // the fog of war on the map one looks at
  "fog:get": (d: object) => void;          // the fog and the shades
  "fog:draw": (d: { op: FogOp }, answer?: Answer) => void;
  "fog:undo": (d: { layer?: Shade }, answer?: Answer) => void;

  // the maps in the scene one looks at, its walls and where players come in; for those who run the table
  /** x, y, w, h: where it goes on the table, and how big */
  "picture:add": (d: Background & Omit<PicturePatch, "layer"> & { layer?: ObjectLayer }, answer?: Answer) => void;   // a pasted copy brings all of it
  "picture:update": (d: { id: string; patch: PicturePatch; /** a scene other than the one they look at */ map?: string }, answer?: Answer) => void;
  /** before: which one it lies under; null = on top of all */
  "picture:move": (d: { id: string; before: string | null }, answer?: Answer) => void;
  "picture:remove": (d: { id: string }, answer?: Answer) => void;
  /** `id`: the page's own, so it can undo it (kept when new there) */
  "wall:add": (d: { walls: (Omit<Wall, "id" | "picture"> & { id?: string })[] }, answer?: Answer) => void;
  "wall:remove": (d: { ids: string[] }, answer?: Answer) => void;
  /** a door opened, closed, locked, broken or given its body (`token: null` takes it away) */
  "wall:door": (d: { id: string; open?: boolean; locked?: boolean; broken?: boolean; token?: string | null; closedLook?: DoorLook | null; openLook?: DoorLook | null }, answer?: Answer) => void;
  /** null: around the middle of what's shown */
  "scene:entrance": (d: { at: Area | null }, answer?: Answer) => void;
  "scene:exits": (d: { exits: Exit[] }, answer?: Answer) => void;

  // the grid
  "grid:confirm": (d: Grid) => void;

  // tokens
  "token:list": (d: OfSession) => void;
  "token:add": (d: NewToken, answer?: Answer) => void;
  /** `auto`: filled in from its sheet, not by hand: not one of the last changes (log) */
  "token:update": (d: { id: string; patch: TokenPatch; auto?: boolean }, answer?: Answer) => void;
  "token:remove": (d: { id: string }, answer?: Answer) => void;
  /** several at once, on the map they look at */
  "token:removeMany": (d: { ids: string[] }, answer?: Answer) => void;
  /** an empty list of points hides the ruler */
  "token:measure": (d: { id: string; points: Point[] }) => void;
  "resources:list": (d: OfSession) => void;
  "resources:save": (d: OfSession & { resources: ResourceDraft[] }, answer?: Answer) => void;

  // what those who run the table choose for it
  "settings:get": (d: OfSession) => void;
  /** effects: a master's effects book; `put` replace those of the same name, `drop` (names) are taken off */
  "settings:set": (d: { monsterHp?: HpView; sharedSight?: boolean; spectatorsSeeAll?: boolean; system?: System; effects?: { put: TableEffect[]; drop: string[] } | { set: TableEffect[] } }, answer?: Answer) => void;

  // the turn order, and effects
  "fight:get": (d: OfSession) => void;
  /** roll: the modifier ("+8" or just "8"), or a whole roll ("2d6+1") */
  "fight:roll": (d: { id: string; roll: string }, answer?: Answer) => void;
  "fight:set": (d: { id: string; init: number | null }, answer?: Answer) => void;
  /** before: who they come before; null = last */
  /** a save that costs the token's reaction (System -> Turn economy) */
  "fight:react": (d: { id: string }, answer?: Answer) => void;
  "fight:move": (d: { id: string; before: string | null }, answer?: Answer) => void;
  "fight:remove": (d: { id: string }, answer?: Answer) => void;
  /** Begins it, or ends the turn of `turn`; nothing if someone else already did. */
  "fight:next": (d: { turn: string | null }, answer?: Answer) => void;
  "fight:back": (d: { turn: string | null }, answer?: Answer) => void;
  "fight:end": (d: object, answer?: Answer) => void;
  /** turns: null = until it's taken off */
  "effect:add": (d: { id: string; name: string; /** a number, or dice ("1d4") */ turns: number | string | null;
    /** the table's hold (its name) the token keeps something going with: concentration on a spell with nothing to roll */ hold?: string;
    /** what its parameters are told (Weakness: To "silver", Value 5); each left out is at its default */ vars?: Vars; texts?: Texts }, answer?: Answer) => void;
  "effect:remove": (d: { id: string; effect: string }, answer?: Answer) => void;
  /** +1 or -1 to an effect's count (or to the uses left of an action) */
  "effect:count": (d: { id: string; effect: string; by: number }, answer?: Answer) => void;
  /** token `id` uses an action that may be used `n` times each round, scene or day: refused when none are left */
  "effect:use": (d: { id: string; name: string; n: number; per: string }, answer?: Answer) => void;

  // drawing on the map one looks at
  "draw:add": (d: { drawing: NewDrawing }, answer?: Answer) => void;
  /** moved; token: what it follows from now on, or null */
  "draw:move": (d: { id: string; points: Point[]; token: string | null }, answer?: Answer) => void;
  "draw:remove": (d: { id: string }, answer?: Answer) => void;
  /** what one sees of them */
  "draw:get": (d: object) => void;
  /** one's own; all: everyone's, for those who run the table */
  "draw:clear": (d: { all?: boolean }, answer?: Answer) => void;
  /** a token a kept area's roll waits for is in it now: the roll reaches it */
  "area:enter": (d: { area: string; token: string }, answer?: Answer) => void;
  /** the tokens in a kept area whose effects work only inside it */
  "area:inside": (d: { area: string; tokens: string[] }, answer?: Answer) => void;
  /** an empty list of points takes it away; secret: only for those who run the table */
  "tool:ruler": (d: { points: Point[]; color: string; secret?: boolean }) => void;
  /** look: everyone looks there; only from those who run the table */
  "tool:ping": (d: { at: Point; color: string; look?: boolean }) => void;

  // music; only those who run the table change it
  "music:get": (d: OfSession) => void;
  "music:add": (d: Omit<Track, "id">, answer?: Answer) => void;
  "music:rename": (d: { track: number; title: string }, answer?: Answer) => void;
  /** before: which one it comes before; null = last */
  "music:move": (d: { track: number; before: number | null }, answer?: Answer) => void;
  "music:remove": (d: { track: number }, answer?: Answer) => void;
  /** that one, from its beginning; without one, on with what's paused */
  "music:play": (d: { track?: number }, answer?: Answer) => void;
  "music:pause": (d: object, answer?: Answer) => void;
  "music:stop": (d: object, answer?: Answer) => void;
  "music:seek": (d: { position: number }, answer?: Answer) => void;
  "music:skip": (d: { back?: boolean }, answer?: Answer) => void;
  "music:set": (d: { repeat?: Repeat; volume?: number }, answer?: Answer) => void;

  // chat
  "chat:history": (d: OfSession) => void;
  /** secret: a roll only those who run the table see (they alone may ask for it; like "/gm" instead of "/r") */
  "chat:send": (d: { text: string; secret?: boolean; flat?: boolean; dice3d?: { color: string; skin?: boolean } }, answer?: Answer) => void;
  /** takes a message off the chat (owner, admin, master) */
  "chat:remove": (d: { id: number }, answer?: Answer) => void;
  /** to hit */
  "chat:attack": (d: Attack, answer?: Answer) => void;
  /** …and its damage: more of it after a critical */
  "chat:damage": (d: AttackDamage, answer?: Answer) => void;
  /** dice asked for by another program (Beyond20): rolled here */
  "chat:outside": (d: OutsideRoll, answer?: Answer) => void;
  /** a roll that changes its targets */
  "chat:target": (d: TargetRoll, answer?: Answer) => void;
  /** an action with nothing to roll takes from its token's sheet (ammo, charges) */
  "sheet:spend": (d: { token: string; spend: CellSpend[] }, answer?: Answer) => void;
  /** applies a roll on targets, or undoes it (those who run the table) */
  "chat:apply": (d: { id: number; on: boolean }, answer?: Answer) => void;
  "chat:armor": (d: { id: number; token: string }, answer?: Answer) => void;
  "chat:saved": (d: { id: number; token: string; saved: boolean }, answer?: Answer) => void;
  /** a target's saving throw for a roll that asks it: its controller (or those who run the table) rolls these dice */
  "chat:save": (d: { id: number; token: string; dice: string }, answer?: Answer) => void;
  "chat:oppose": (d: { id: number; token: string; dice: string; name?: string }, answer?: Answer) => void;
  "chat:react": (d: { id: number; token: string } & HitReact, answer?: Answer) => void;
  /** a hit target takes it without a reaction, when hits wait for them */
  "chat:take": (d: { id: number; token: string }, answer?: Answer) => void;
  "chat:reroll": (d: { id: number }, answer?: Answer) => void;

  // the last changes, for those who run the table
  "log:get": (d: Record<string, never>) => void;
  "log:undo": (d: { id: number }, answer?: Answer) => void;
  "log:redo": (d: { id: number }, answer?: Answer) => void;

  // files, browser to browser
  "asset:have": (d: { assetId: string }) => void;
  "asset:want": (d: { assetId: string }) => void;
  "asset:source": (d: { assetId: string; lib: number }) => void;
  "asset:signal": (d: TransferSignal & { target: string }) => void;
  /** the STUN/TURN servers to use for transfers */
  "asset:ice": (d: Record<string, never>, answer: (d: { iceServers: { urls: string[]; username?: string; credential?: string }[] }) => void) => void;
}

export interface ServerToClientEvents {
  "room:denied": (d: OfSession) => void;
  /** their password was changed: they log in again */
  "login:ended": () => void;
  /** your friends lists changed (a request, an answer, an unfriend, a block): the profile reloads them */
  "friends:changed": () => void;
  /** the admin warns that the server will restart (or takes it back); also sent to every socket on connecting while one is in force */
  "restart:alert": (d: RestartAlertEvent) => void;
  "role:changed": (d: { role: Role }) => void;
  "access:revoked": (d: OfSession) => void;
  "access:pending": (d: JoinRequest[]) => void;
  "access:request": (d: JoinRequest) => void;
  "access:resolved": (d: { request_id: string }) => void;
  "access:decided": (d: { approve: boolean }) => void;
  "access:error": Failed;

  "session:create:success": (d: OfSession & { name: string; mode: TableMode }) => void;
  "session:makeFull:success": (d: OfSession) => void;
  "session:makeFull:error": Failed;
  /** on sitting down, and to everyone at the table when it becomes full */
  "session:mode": (d: OfSession & { mode: TableMode }) => void;
  "session:create:error": Failed;
  "session:list:success": (d: { sessions: SessionSummary[]; totalPages: number; page: number }) => void;
  "session:list:error": Failed;
  "session:details": (d: SessionDetails) => void;
  "session:details:error": Failed;
  "session:delete:success": (d: OfSession) => void;
  "session:delete:error": Failed;
  "session:schedule:success": (d: OfSession) => void;
  "session:schedule:error": Failed;
  /** to everyone at the table */
  "session:scheduled": (d: OfSession & { scheduled_at: string | null }) => void;
  "session:invite:success": (d: OfSession) => void;
  "session:invite:error": Failed;
  "session:answerInvite:success": (d: OfSession) => void;
  "session:answerInvite:error": Failed;
  /** also answers session:removeMember */
  "session:changeRole:success": () => void;
  "session:changeRole:error": Failed;

  "members:data": (d: { members: Member[] }) => void;
  /** the list changed: ask for it again */
  "members:changed": (d: OfSession) => void;
  "members:error": Failed;
  "invite:links": (d: OfSession & { links: InviteLink[] }) => void;
  "invite:created": (d: OfSession & { token: string; role: Role }) => void;
  "invite:error": Failed;
  /** only to the owner and the admins: the table's Discord channel was connected, changed or gone */
  "discord:changed": (d: OfSession) => void;

  /** the map you're at, whole: when you sit down, or go to another */
  "map:enter": (d: MapState) => void;
  /** only to those who run the table */
  "map:list": (d: MapList) => void;
  "fog:op": (d: FogOp) => void;
  /** only to those who run the table */
  "light:state": (d: { light: Light }) => void;
  "lights:state": (d: { lights: MapLight[] }) => void;
  /** what one sees with (those who run the table: what the party does); null: without limit */
  "sight:state": (d: { eyes: Eye[] | null }) => void;
  "fog:state": (d: { fog: Fog | null; /** a shade's, not the fog's */ layer?: Shade }) => void;
  /** the maps of the scene one looks at, as one may see them */
  "scene:pictures": (d: { pictures: Picture[] }) => void;
  "scene:walls": (d: { walls: Wall[] }) => void;
  "entrance:state": (d: { at: Area | null }) => void;
  "exits:state": (d: { exits: Exit[] }) => void;
  "grid:update": (d: Grid) => void;
  "grid:confirm:success": (d: { message: string; grid: Grid }) => void;
  "grid:confirm:error": Failed;

  "token:all": (d: { tokens: Token[] }) => void;
  "token:added": (d: Token) => void;
  "token:updated": (d: { id: string; patch: TokenPatch }) => void;
  /** to one connection only: write this into the token's character sheet (what effects, damage and costs changed) */
  "token:sheet": (d: { id: string; change: SheetChange }) => void;
  "token:removed": (d: { id: string }) => void;
  "token:removedMany": (d: { ids: string[] }) => void;
  "token:measured": (d: { id: string; points: Point[]; who: string }) => void;
  "resources:data": (d: OfSession & { resources: Resource[] }) => void;

  /** only to those who run the table */
  "settings:state": (d: { monsterHp: HpView; /** players see what the whole party sees, not only their own characters */ sharedSight: boolean; /** spectators see all that isn't hidden or under the fog; otherwise what the party sees */ spectatorsSeeAll: boolean }) => void;
  /** the rules of the table's game */
  "system:state": (d: { system: System }) => void;
  "fight:state": (d: Fight) => void;

  /** a handout one sees is new, or changed */
  "handout:put": (d: Handout) => void;
  "handout:gone": (d: { id: number }) => void;
  /** it opens on the screen */
  "handout:show": (d: { id: number }) => void;

  /** a shared note is new, or changed */
  "note:shown": (d: Note) => void;
  /** author: they only stopped sharing it, and still have it */
  "note:gone": (d: { id: number; author?: string }) => void;

  /** the macros shared with the table changed: ask for them again */
  "macros:changed": () => void;

  /** what's typed in a character's sheet changed: those who have it open ask for it again */
  "sheet:values": (d: { character: number; asset: number }) => void;

  "draw:added": (d: Drawing) => void;
  "draw:all": (d: { drawings: Drawing[] }) => void;
  "draw:removed": (d: { ids: string[] }) => void;
  "tool:ruled": (d: Ruled) => void;
  "tool:pinged": (d: Pinged) => void;

  "music:state": (d: Music) => void;
  /** only to those who run the table */
  "music:tracks": (d: { tracks: Track[] }) => void;

  "chat:history": (d: { messages: ChatMessage[] }) => void;
  "chat:message": (d: ChatMessage) => void;
  "chat:removed": (d: { id: number }) => void;
  /** a roll on targets was applied or undone */
  "chat:changed": (d: ChatMessage) => void;
  /** the last changes, newest first */
  "log:state": (d: { entries: LogEntry[] }) => void;

  "asset:send": (d: { assetId: string; to: string }) => void;
  "asset:unavailable": (d: { assetId: string }) => void;
  "asset:signal": (d: TransferSignal & { from: string }) => void;
}

/** What the backend remembers about each connection. */
export type SocketData = {
  userId?: number;
  guest?: { id: string; name: string };
  displayName?: string;
  /** the table it has joined */
  sessionId?: string;
  room?: string;
  role?: Role;
  /** the map it looks at, and the room where that is heard */
  mapId?: string;
  view?: string;
};
