// tableStore.ts — what everyone at the table knows, and what this person has open. Framework-free: the tabletop reads and
// changes it like the React panels do (useTable.ts), and neither knows the other.
import { createStore } from "zustand/vanilla";
import {
  DEFAULT_SYSTEM, gameLists, withGame, type SaveOutcomeSaid,
  DEFAULT_GRID, canAddTokens, canEditGrid, isLightTable, canEditToken, canHide, clampNumber, cleanGrid, kindOf, measured, noFight, seesHidden, unpackFog, unpackShades, noShades,
  type Area, type AreaKind, type ChatMessage, type Cone, type Drawing, type Eye, type Fight, type FogMask, type Shade, type Shades, type Grid, type DiscordStatus, type Handout, type HpView, type MapState, type MapSummary, type InviteLink, type JoinRequest, type Light, type LogEntry, type MapLight, type Member, type Music, type Picture, type Point, type Resource, type Role, type System, type Token, type TokenKind, type TokenPatch, type Track, type Wall, type WallBlocks, type AimWay, type EffectCost, type TableMode,
  forKind, plays, type Exit, type ResourceValue, DEFAULT_SPENDING, type CellSpend,
} from "@criticaltable/shared";
import type { AttackSetup } from "../../shared/sheet/types";
import type { Action } from "../../shared/sheet/action";

/** The panel open on the right. */
export type { Area };
export type Side = "settings" | "adventure" | "notes" | "master" | "scene";
export type TabName = "members" | "assets" | "dice" | "integrations";
export type MasterTab = "social" | "tokens" | "map" | "handouts" | "bestiary" | "system";
export type SceneTab = "scenes" | "maps" | "objects" | "perception" | "music";
/** What the mouse does to walls; null, with the Perception tab open: a click on a wall deletes it. */
export type WallTool = "line" | "brush" | "eraser" | "remove" | "door";
/** Where walls catch the grid: its corners, the middles of its cells, or nowhere (null). */
export type WallSnap = "corner" | "center" | null;
/** What new walls stop: everything, tokens only, or sight only. */
export type WallKind = "all" | WallBlocks;
export type AdventureTab = "turns" | "characters" | "tools";
export type ScreenPoint = { clientX: number; clientY: number };
/** A picture to start a new token from. `lib`: it's from the user's own library. */
export type TokenSeed = { file?: File; at?: ScreenPoint; lib?: number; /** a PDF: its character's sheet */ sheet?: File;
  /** what another program told of it: its name, resources by id, notes, and whether it's a monster */
  known?: { name: string; res: Record<string, ResourceValue>; notes: string; monster: boolean } };
/** An open sheet. `opened` grows each time it's asked for again; the highest `front` is on top. `token` is "" for a character
 *  with no token on this map; `file`: the file asked for (else the one in use). */
export type OpenSheet = { character: number; token: string; opened: number; front: number; file?: number };

/** What the mouse draws on the fog. */
export type FogTool = "rect" | "poly" | "brush" | "eraser";
export const FOG_SIZES = [0.5, 8] as const;

/** What the mouse does on the table. */
export type Tool = "ruler" | "ping" | "spot" | "area" | "draw" | "move" | "erase";
export const COLORS = ["#ffd54f", "#ef5350", "#66bb6a", "#42a5f5", "#ab47bc", "#ff8a3d", "#26c6da", "#ffffff"];
export const DRAW_WIDTHS = [2, 40] as const;

export type OpenHandout = { id: number; opened: number; front: number };

export type TableState = {
  // ---------------------------------------------------------------- who and where
  sessionId: string;
  /** "u:<id>" or "g:<id>" */
  myKey: string;
  loggedIn: boolean;
  role: Role;
  name: string;
  scheduledAt: string | null;
  // ---------------------------------------------------------------- people
  members: Member[];
  requests: JoinRequest[];
  links: InviteLink[];
  /** the table's Discord channel; null until told (only the owner and the admins are) */
  discord: DiscordStatus | null;
  /** something about members went wrong */
  membersProblem: string;
  // ---------------------------------------------------------------- the table
  /** null until the first answer */
  messages: ChatMessage[] | null;
  tokens: Readonly<Record<string, Token>>;
  resources: Resource[];
  fight: Fight;
  /** what players see of monsters' HP; null until told (only those who run the table are) */
  monsterHp: HpView | null;
  /** players see what the whole party does; null until told (only those who run the table are) */
  sharedSight: boolean | null;
  /** spectators see all that isn't hidden or under the fog; null: not known (only those who run the table know) */
  spectatorsSeeAll: boolean | null;
  /** the game's rules; null until told (only those who run the table are) */
  system: System;
  /** a token that stands out for a moment: its name or picture is being pointed at somewhere */
  pointed: string | null;
  /** a roll on targets being set up (the pop-up), and the tokens picked for it */
  aiming: Aim | null;
  /** an action being cast (the cast panel over the chat): its steps rolled one after another */
  casting: Cast | null;
  /** a macro being made from a roll in the chat: the macro bar opens its window with it */
  macroDraft: { name: string; line: string } | null;
  /** the roll pop-up minimized: kept as it is, out of sight */
  aimHidden: boolean;
  /** the tokens in the area the pop-up picked: no other can be targeted while it stands (null: any) */
  aimArea: string[] | null;
  /** the area an earlier step of the cast drew */
  castArea: CastArea | null;
  targets: string[];
  /** the scene this person is at, its maps (players: those shown to them), its walls, and where players come in */
  mapId: string | null;
  pictures: Picture[];
  walls: Wall[];
  entrance: Area | null;
  /** areas that lead to other scenes (only those who run the table get them) */
  exits: Exit[];
  /** for those who run the table: all maps, and the one the players are at */
  /** the fog of war on it */
  fog: FogMask | null;
  /** twilight and darkness painted on it (whatever its own light) */
  shades: Shades;
  /** what the fog tools draw on */
  fogLayer: "fog" | Shade;
  /** how much light there is on it, and what one sees with (those who run the table: the party); null: without limit */
  light: Light;
  /** lights the master put on it */
  lights: MapLight[];
  eyes: Eye[] | null;
  fogTool: FogTool | null;
  /** rectangles and polygons add fog, instead of taking it away */
  fogCover: boolean;
  /** of the brush and the eraser, in cells */
  fogSize: number;
  /** seen as the players do */
  fogPreview: boolean;
  maps: MapSummary[];
  activeMap: string | null;
  grid: Grid;
  /** it's on its way to the others */
  gridWaiting: boolean;
  /** the map's size in pixels; 0×0 without one */
  /** What the scene's maps cover: from x, y (never past 0, 0), w by h. */
  map: Area;
  /** light: no sheets, rolls on targets, notes, scenes, fog, walls or lights (shared/tableMode.ts) */
  mode: TableMode;
  // ---------------------------------------------------------------- what's open
  chatOpen: boolean;
  unread: number;
  side: Side | null;
  tab: TabName;
  masterTab: MasterTab;
  /** what the System tab shows next: one of its parts, or "newResource" */
  systemAsked: string | null;
  sceneTab: SceneTab;
  /** the map of the scene being changed, in the Maps tab */
  picked: string | null;
  /** dragging the picked map moves it */
  moving: boolean;
  wallTool: WallTool | null;
  wallSnap: WallSnap;
  wallBlocks: WallKind;
  /** the next drag on the table draws the scene's entrance, or an exit */
  areaPick: "entrance" | "exit" | null;
  /** the next click on the table puts a light there */
  lightPick: boolean;
  adventureTab: AdventureTab;
  /** the grid is to be shown, wherever it is */
  gridAsked: boolean;
  /** a token's details, shown in its panel (tokenSide) instead of the tabs */
  details: string | null;
  card: string | null;
  /** the guided tour's step being shown (panels/tour), or none */
  tour: number | null;
  /** the token whose resources are being changed with "+x" / "-x" */
  quick: string | null;
  /** the initiative roll each token's sheet shows ("1d20+8"), once the sheet was opened here; the turn order offers it */
  sheetInit: Record<string, string>;
  newToken: TokenSeed | null;
  /** `lib`: it came from a web page, and was added to the library by its link */
  /** `more`: the other pictures dropped with it (for maps or objects, all at once) */
  dropped: { file: File; at: ScreenPoint; lib?: number; more?: File[] } | null;
  sheets: OpenSheet[];
  /** the handouts this person sees (those who run the table: all) */
  handouts: Handout[];
  /** the last changes at the table, newest first (those who run it) */
  log: LogEntry[];
  openHandouts: OpenHandout[];
  /** a map about to be shown to the players */
  showing: string | null;
  // ---------------------------------------------------------------- tools
  drawings: Drawing[];
  tool: Tool | null;
  areaKind: AreaKind;
  coneAngle: Cone;
  /** areas that are put on a token follow it */
  areaFollows: boolean;
  /** a roll's "follow me": the area drawn is this token's, wherever it's started */
  followToken: string | null;
  drawWidth: number;
  /** null: one of the colors, by who they are */
  toolColor: string | null;
  /** walls, as those who run the table see them: kept in this browser, so they stand out on any map */
  wallColor: string;
  /** only those who run the table see what they measure and draw */
  toolSecret: boolean;
  // ---------------------------------------------------------------- music
  /** only those who run the table have the list */
  tracks: Track[];
  /** what plays; null until told */
  music: Music | null;
  /** when that was told, by this page's own clock */
  musicTold: number;
  /** this person's own, 0 to 1 */
  myVolume: number;
  muted: boolean;
  /** this person stopped it for themselves: it doesn't play here at all, whatever the table plays */
  musicStopped: boolean;
  /** YouTube handouts in sight on this screen: the music waits (YouTube takes one player at a time) */
  videosOpen: number;
  /** the browser wants a click first, or the file isn't here */
  musicProblem: "blocked" | "missing" | "youtube" | null;
  /** what YouTube said, when it's "youtube" */
  musicError: string;
};

const COLOR = "ct-color";
const savedColor = () => { try { return localStorage.getItem(COLOR); } catch { return null; } };
const WALL_COLOR = "ct-wall-color";
const savedWallColor = () => { try { return localStorage.getItem(WALL_COLOR) ?? "#ff7043"; } catch { return "#ff7043"; } };
const VOLUME = "ct-volume";
const savedVolume = () => { try { return clampNumber(localStorage.getItem(VOLUME) ?? 1, 0, 1, 1); } catch { return 1; } };

export const table = createStore<TableState>(() => ({
  sessionId: "", myKey: "", loggedIn: false, role: "spectator", name: "", scheduledAt: null,
  members: [], requests: [], links: [], discord: null, membersProblem: "",
  messages: null, tokens: {}, resources: [], fight: noFight(), monsterHp: null, sharedSight: null, spectatorsSeeAll: null, system: DEFAULT_SYSTEM, pointed: null, aiming: null, casting: null, macroDraft: null, aimHidden: false, aimArea: null, castArea: null, targets: [], mapId: null, pictures: [], walls: [], entrance: null, exits: [], fog: null, shades: noShades(), fogLayer: "fog", light: "normal", lights: [], eyes: null, fogTool: null, fogCover: false, fogSize: 2, fogPreview: false, maps: [], activeMap: null, grid: DEFAULT_GRID, gridWaiting: false, map: { x: 0, y: 0, w: 0, h: 0 }, mode: "full",
  chatOpen: false, unread: 0, side: null, tab: "members", masterTab: "tokens", systemAsked: null, sceneTab: "scenes", picked: null, moving: false, wallTool: null, wallSnap: "corner", wallBlocks: "all", areaPick: null, lightPick: false, adventureTab: "turns", gridAsked: false, details: null, card: null, tour: null, quick: null, sheetInit: {}, newToken: null, dropped: null, sheets: [], handouts: [], log: [], openHandouts: [], showing: null,
  drawings: [], tool: null, areaKind: "circle", coneAngle: 53, areaFollows: false, followToken: null, drawWidth: 6, toolColor: savedColor(), wallColor: savedWallColor(), toolSecret: false,
  tracks: [], music: null, musicTold: 0, myVolume: savedVolume(), muted: false, musicStopped: false, videosOpen: 0, musicProblem: null, musicError: "",
}));

const { getState: get, setState: set } = table;

// ------------------------------------------------------------------ tokens
/** A light table: the page shows less (the server refuses the rest). */
export const isLight = () => isLightTable(get().mode);
export const mayEdit = (t: Token) => canEditToken(get().role, get().myKey, t);
const ownerRole = (t: Pick<Token, "owner">) => get().members.find(m => m.k === t.owner)?.role;
export const kindHere = (t: Pick<Token, "owner" | "character" | "kind">): TokenKind => kindOf(t, ownerRole(t));
/** The table's resources that tokens of its kind have. */
export const ownResources = (t: Pick<Token, "owner" | "character" | "kind">): Resource[] => forKind(get().resources, kindHere(t));
/** A monster, or an NPC. */
export const isMonsterHere = (t: Token) => kindHere(t) !== "pc";
/** It may have a sheet made just for it, which goes with it. */
export const ownSheet = (t: Token) => !!t.character && isMonsterHere(t);
/** Hides or reveals it: not a player's; what's hidden can always be revealed. */
export const mayHide = (t: Token) =>
  t.hidden ? seesHidden(get().role) : canHide(get().role, ownerRole(t));

/** The tokens, all at once; what was open about one that's gone closes. */
export function setTokens(tokens: Record<string, Token>) {
  set(s => ({
    tokens,
    card: s.card && tokens[s.card] ? s.card : null,
    quick: s.quick && tokens[s.quick] ? s.quick : null,
    details: s.details && tokens[s.details] ? s.details : null,
  }));
}
/** Another map (or the same one, anew): everything that's on it. */
export function enterMap(m: MapState) {
  const grid = measured(m.grid ? cleanGrid(m.grid) : DEFAULT_GRID, get().system.measures);
  set(s => ({
    mapId: m.id, pictures: m.pictures ?? [], walls: m.walls ?? [], entrance: m.entrance ?? null, exits: m.exits ?? [], fight: m.fight, fog: unpackFog(m.fog), shades: unpackShades(m.shades), light: m.light, lights: m.lights ?? [], drawings: m.drawings, eyes: m.eyes, grid, pointed: null, targets: [],
    ...(s.mapId === m.id ? {} : { map: { x: 0, y: 0, w: 0, h: 0 }, picked: null, moving: false, areaPick: null, lightPick: false }),
  }));
  setTokens(Object.fromEntries(m.tokens.map(t => [t.id, t])));
}
/** The rules, and the grid measured by them. */
export const putSystem = (system: System) => set(s => ({ system: { ...system, effects: system.effects ?? [] }, grid: measured(s.grid, system.measures) }));
export const putToken = (t: Token) => setTokens({ ...get().tokens, [t.id]: t });
export function patchToken(id: string, patch: TokenPatch) {
  const t = get().tokens[id];
  if (t) putToken({ ...t, ...patch });
}
export function dropTokens(ids: string[]) {
  const rest = { ...get().tokens };
  for (const id of ids) delete rest[id];
  setTokens(rest);
}

// ------------------------------------------------------------------ what's open
/** The tabs this role has. */
export const tabsOf = (role: Role): TabName[] =>
  [...(seesHidden(role) ? [] : ["members"] as const), ...(canAddTokens(role) ? ["assets"] as const : []), "dice", ...(plays(role) ? ["integrations"] as const : [])];

export const openChat = (open: boolean) => set(s => ({ chatOpen: open, unread: open ? 0 : s.unread }));
/** Where tokens are added and their details shown: the Game master panel for those who run the table, Adventure for others. */
const tokenSide = (role: Role): Side => (seesHidden(role) ? "master" : "adventure");
export const openSide = (side: Side | null) => set(s => ({ side, details: side === tokenSide(s.role) ? s.details : null }));
export const pickFogTool = (fogTool: FogTool | null) => { if (get().fogTool !== fogTool) set(fogTool ? { fogTool, tool: null, wallTool: null, areaPick: null, lightPick: false } : { fogTool }); };
export const pickTool = (tool: Tool | null) => { if (get().tool !== tool) set(tool ? { tool, fogTool: null, wallTool: null, areaPick: null, lightPick: false } : { tool }); };
export const pickWallTool = (wallTool: WallTool | null) => { if (get().wallTool !== wallTool) set(wallTool ? { wallTool, tool: null, fogTool: null, areaPick: null, lightPick: false } : { wallTool }); };
/** The next drag on the table says where players come in, or go out. */
export const pickArea = (areaPick: "entrance" | "exit" | null) => set(areaPick ? { areaPick, tool: null, fogTool: null, wallTool: null, lightPick: false } : { areaPick });
/** The next click on the table puts a light there. */
export const pickLight = (lightPick: boolean) => set(lightPick ? { lightPick, tool: null, fogTool: null, wallTool: null, areaPick: null } : { lightPick });
export const pickPicture = (picked: string | null) => set(s => (s.picked === picked ? {} : { picked, moving: picked ? s.moving : false }));
/** The scene panel, at that tab. */
export const openSceneTab = (sceneTab: SceneTab) => {
  if (!seesHidden(get().role)) return;
  if (!isLight()) set({ side: "scene", sceneTab, details: null });
  else if (sceneTab === "scenes" || sceneTab === "maps") set({ side: "master", masterTab: "map", details: null });   // a light table's map is in the Master panel
};
export const setFogSize = (v: number) => set({ fogSize: clampNumber(v, FOG_SIZES[0], FOG_SIZES[1], 2) });
export const askToShow = (showing: string | null) => set({ showing });
/** A roll on targets: `dice` without its sign. */
/** `roller`: the token the pop-up rolls for, at first (a target asked for its save). */
/** `hit`, `threat`, `times`: a sheet's attack, its roll to hit and critical, filled in. */
export type Aim = {
  way: AimWay; dice: string; label: string; secret: boolean; roller?: string; hit?: string; threat?: number; times?: number;
  /** an attack's extra damage: a damage part of its own, which a critical multiplies or not, as System -> Criticals says */
  extra?: string;
  /** its type, when it isn't the attack's: a critical then takes it as it does what effects add */
  extraType?: string;
  /** more damage parts, each with the name of its type or element */
  parts?: { dice: string; kind: string }[];
  /** what it costs the roller, by resource name (a sheet entry's `cost`): the pop-up starts with them */
  costs?: EffectCost[];
  /** what it takes from the number columns of the roller's sheet (ammo, charges) */
  spend?: CellSpend[];
  /** a sheet attack's: no test or no damage, damage type, effects, turn cost */
  setup?: AttackSetup;
  /** the action's DC, which the effects it puts on keep; and the effects its options put on along with its own */
  dc?: number; with?: string[];
  /** an action's picks of the lists pinned to the pop-up (System -> Actions), by list name: "Execução" -> "Padrão" */
  picks?: Record<string, string>;
  /** an action's resistance: the targets' save, its DC (a number, or "" when unknown) and what a success does */
  resist?: { save: string; dc?: string; onSuccess?: string } & SaveOutcomeSaid;
  /** the effect left on a target that resists, instead of the action's */
  resisted?: string;
  /** the effects put instead when its save comes to one of the table's degrees */
  degrees?: { degree: string; effect: string }[];
  /** it opens large: there's something to mark on each target (who saved) */
  large?: true;
  /** false: this step of its action asks no save, whatever the system's library says */
  save?: false;
  /** the system's hold its roller keeps what it puts on going by (concentration) */
  hold?: string;
  /** the action it comes from, by its name: what it says of costs is all there is (an effect put on by hand has its library action's) */
  action?: string;
  /** the cast it's a step of (`Cast.key`) */
  cast?: string;
  /** an opposed roll (a maneuver): the sheet rolls its targets roll against the test (Luta, Atletismo) */
  vs?: string[];
  /** a save the targets roll (System -> Rolls): the roll waiting for it, and the token saving; `vs`: an opposed roll's names, to answer it; `tags`: that roll's */
  answer?: { msg: number; token: string; vs?: string[]; tags?: string[] };
  /** the sheet rolls its test is made with (Luta), named by its formula */
  tests?: string[];
  /** the numbers of the action it comes from (its fields: Bônus 2): the effects it puts on read them first (%Bônus) */
  given?: Record<string, number>;
  /** its fields of words (Elemento: "fogo"): the effects' parameters of words read them first (%Elemento) */
  texts?: Record<string, string>;
  /** how long its effects last, by its duration field ("scene", "3", "" until taken off); none: each its own */
  lasts?: string;
};
/** A sheet entry's action, cast by a token: `label` names it in the chat ("Ayla: Bola de Fogo"). */
/** `rework`: the action worked out again on its sheet, its fields as options changed them; `spends`: what it then takes from its columns. */
export type Cast = { label: string; /** the entry's own name */ name?: string; roller: string; action: Action; costs?: EffectCost[]; spends?: (a: Action) => CellSpend[]; rework?: (a: Action) => Action | undefined; id: number;
  /** all it says and rolls is for those who run the table */ secret?: boolean;
  /** its steps' rolls all say it: what they put on is kept going together (the caster's effect has it as its id) */ key: string };
/** The area a cast's step drew, for its next ones; `kept`: it stays on the map, effects may go with it. */
export type CastArea = { id: string; kept: boolean };
/** The system's action rules with the game's own lists at hand (its resources, damage types, saves, effects). Memoized on what makes them. */
let rulesMade: { a: unknown; t: unknown; r: unknown; e: unknown; out: ReturnType<typeof withGame<System["actions"]>> } | null = null;
export function tableRules(s: Pick<TableState, "system" | "resources"> = get()) {
  const { actions, targets, effects } = s.system;
  if (rulesMade?.a !== actions || rulesMade.t !== targets || rulesMade.r !== s.resources || rulesMade.e !== effects)
    rulesMade = { a: actions, t: targets, r: s.resources, e: effects, out: withGame(actions, gameLists(targets, s.resources, effects)) };
  return rulesMade.out;
}
/** What the table does of what a use takes from a sheet (System -> Actions): "off" counts nothing. */
export const spendingMode = () => table.getState().system.actions.spending ?? DEFAULT_SPENDING;
/** A random id (crypto.randomUUID isn't there on a page without https). */
const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64; b[8] = (b[8]! & 63) | 128;
  return [...b].map(x => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};
export const draftMacro = (macroDraft: TableState["macroDraft"]) => set({ macroDraft });
export const cast = (c: Omit<Cast, "id" | "key"> | null) => set({ casting: c ? { ...c, id: Date.now(), key: newId() } : null });
export const aim = (a: Aim | null) => set(a ? { aiming: a, aimHidden: false } : { aiming: null, aimHidden: false, aimArea: null, targets: [] });
export const hideAim = (hidden: boolean) => set({ aimHidden: hidden });
export const toggleTarget = (id: string) => set(s => (s.targets.includes(id) ? { targets: s.targets.filter(x => x !== id) }
  : s.aimArea && !s.aimArea.includes(id) ? {} : { targets: [...s.targets, id] }));
/** Targets the tokens in an area, and keeps the others out until it's dropped (null). */
export const limitTargets = (ids: string[] | null) => set(ids ? { aimArea: ids, targets: ids } : { aimArea: null });
export const setTargets = (targets: string[]) => set({ targets });
export const pointAt = (id: string | null) => { if (get().pointed !== id) set({ pointed: id }); };
/** False if this person doesn't have that tab. */
export function openTab(tab: TabName): boolean {
  if (!tabsOf(get().role).includes(tab)) return false;
  set({ side: "settings", tab, details: null });
  return true;
}
/** To line it up, for those who may. */
export function openGrid() {
  if (canEditGrid(get().role)) set(isLight() ? { side: "master", masterTab: "map", details: null, gridAsked: true } : { side: "scene", sceneTab: "scenes", details: null, gridAsked: true });
}
export const openCard = (id: string) => set(s => (s.tokens[id] ? { card: id, quick: null } : {}));
export const closeCard = () => set({ card: null });
export const openQuick = (id: string) => set(s => (s.tokens[id] && s.card !== id ? { quick: id } : {}));
/** What a token's sheet says its initiative is. */
export const noteSheetInit = (id: string, roll: string) => set(s => (!id || s.sheetInit[id] === roll ? {} : { sheetInit: { ...s.sheetInit, [id]: roll } }));
export const closeQuick = () => { if (get().quick) set({ quick: null }); };
export const openDetails = (id: string) => set(s => ({ details: id, side: tokenSide(s.role), card: null }));
export const closeDetails = () => set({ details: null });

/** Opens where tokens are added, with a picture already there (and placed at `at` if given). */
export function startToken(seed: TokenSeed) {
  const { role } = get();
  if (canAddTokens(role)) set({ side: tokenSide(role), masterTab: "tokens", adventureTab: "characters", details: null, newToken: { ...seed } });
}

/** For those who run the table. */
export const openMasterTab = (masterTab: MasterTab) => { if (seesHidden(get().role)) set({ side: "master", masterTab, details: null }); };

/** Opens the sheet of the character behind a token, or brings its window back. */
export function openSheet(tokenId: string) {
  const character = get().tokens[tokenId]?.character;
  if (character) openCharacterSheet(character, undefined, tokenId);
}
/** Opens a character's sheet (on that file, if given), as the token's; with no token named, one of its tokens on this map, mine first. */
export function openCharacterSheet(character: number, file?: number, tokenId?: string) {
  const { tokens, myKey } = get(), on = Object.values(tokens).filter(t => t.character === character);
  const token = tokenId ?? (on.find(t => t.owner === myKey) ?? on[0])?.id ?? "";
  const asked = file === undefined ? {} : { file };
  set(s => ({
    card: null,
    sheets: s.sheets.some(x => x.character === character)
      ? s.sheets.map(x => (x.character === character ? { ...x, token: token || x.token, ...asked, opened: x.opened + 1, front: topOf(s.sheets) } : x))
      : [...s.sheets, { character, token, ...asked, opened: 1, front: topOf(s.sheets) }],
  }));
}
/** An open sheet shows its files again (they changed somewhere else). */
export function reloadSheet(character: number) {
  set(s => ({ sheets: s.sheets.map(x => (x.character === character ? { ...x, opened: x.opened + 1 } : x)) }));
}
const topOf = (windows: { front: number }[]) => 1 + Math.max(0, ...windows.map(x => x.front));

// ------------------------------------------------------------------ tools
/** What they point and draw with. */
export const myColor = ({ toolColor, myKey }: Pick<TableState, "toolColor" | "myKey"> = get()) =>
  toolColor ?? COLORS[[...myKey].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % COLORS.length]!;
/** Kept in this browser, for every table. */
export function chooseColor(toolColor: string) {
  set({ toolColor });
  try { localStorage.setItem(COLOR, toolColor); } catch { /* until the page closes */ }
}
/** Kept in this browser, for every table. */
export function chooseWallColor(wallColor: string) {
  set({ wallColor });
  try { localStorage.setItem(WALL_COLOR, wallColor); } catch { /* until the page closes */ }
}
export const putDrawing = (d: Drawing) => set(s => ({ drawings: [...s.drawings.filter(x => x.id !== d.id), d] }));
export const dropDrawings = (ids: string[]) => set(s => ({ drawings: s.drawings.filter(d => !ids.includes(d.id)) }));

// ------------------------------------------------------------------ music
export const putMusic = (music: Music) => set({ music, musicTold: performance.now() });
/** Kept in this browser, for every table. */
export function setMyVolume(myVolume: number) {
  set({ myVolume, muted: false });
  try { localStorage.setItem(VOLUME, String(myVolume)); } catch { /* until the page closes */ }
}

/** A YouTube handout is in sight; call what it gives when it no longer is. */
export function holdMusic(): () => void {
  set(s => ({ videosOpen: s.videosOpen + 1 }));
  return () => set(s => ({ videosOpen: s.videosOpen - 1 }));
}

// ------------------------------------------------------------------ handouts
export const putHandout = (h: Handout) => set(s => ({
  handouts: s.handouts.some(x => x.id === h.id) ? s.handouts.map(x => (x.id === h.id ? h : x)) : [h, ...s.handouts].sort((a, b) => b.id - a.id),
}));
export const dropHandout = (id: number) => set(s => ({ handouts: s.handouts.filter(h => h.id !== id), openHandouts: s.openHandouts.filter(o => o.id !== id) }));
/** Opens it over the table, or brings its window back. */
export const openHandout = (id: number) => set(s => ({
  openHandouts: s.openHandouts.some(o => o.id === id)
    ? s.openHandouts.map(o => (o.id === id ? { ...o, opened: o.opened + 1, front: topOf(s.openHandouts) } : o))
    : [...s.openHandouts, { id, opened: 1, front: topOf(s.openHandouts) }],
}));
export const closeHandout = (id: number) => set(s => ({ openHandouts: s.openHandouts.filter(o => o.id !== id) }));
export const raiseHandout = (id: number) => set(s => {
  const top = topOf(s.openHandouts) - 1;
  return s.openHandouts.find(o => o.id === id)?.front === top ? {} : { openHandouts: s.openHandouts.map(o => (o.id === id ? { ...o, front: top + 1 } : o)) };
});

// ------------------------------------------------------------------ windows over each other
export const raiseSheet = (character: number) => set(s => {
  const top = topOf(s.sheets) - 1;
  if (s.sheets.find(x => x.character === character)?.front === top) return {};
  return { sheets: s.sheets.map(x => (x.character === character ? { ...x, front: top + 1 } : x)) };
});
export const closeSheet = (character: number) => set(s => ({ sheets: s.sheets.filter(x => x.character !== character) }));
