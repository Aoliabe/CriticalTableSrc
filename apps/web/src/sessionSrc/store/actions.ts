// actions.ts — what people do at the table: changed here at once where that's safe, and sent to everyone.
import { dicePrefs } from "../dice3d/prefs";
import type { Socket } from "socket.io-client";
import { type CellSpend, DEFAULT_SPENDING, spentText, missingRolls, sizeEffect, working, type Area, type Exit, drawFog, netLuck, playEffects, fogShape, followPicture, measured, patched, sheetRoll, type Ack, type OutsideRoll, type Attack, type AttackDamage, type ClientToServerEvents, type Crop, type FogOp, type Grid, type Handout, type HandoutChanges, type HpView, type Light, type MapLight, type Picture, type PicturePatch, type SceneFile, type Wall, type DoorLook, type Luck, type Lucks, type NewDrawing, type NewToken, type Point, type Repeat, type ShownTo, type ResourceDraft, type Role, type System, type TableEffect, type TargetRoll, type Texts, type Vars, type HitReact, type TokenPatch, type Track } from "@criticaltable/shared";
import { Refused, Unreachable, api } from "../../shared/api";
import { toast } from "../../shared/notice";
import type { Rollable } from "../../shared/sheet/types";
import { request } from "../../shared/socketRequest";
import { keepAvailable } from "../files/availability";
import { rememberUrl } from "../files/mediaUrls";
import { registerLocalAsset } from "../files/transfer";
import { socket } from "../network/sockets";
import { dropHandout, mayEdit, patchToken, putHandout, putSystem, table } from "./tableStore";
import { getLang, t as tr, tEvery } from "../../i18n/i18n";
import { asAttack, bonusText, effectBonus, effectDamage, effectLuck, everyFx, luckText, markDamage, sheetFx, withEffectsRoll, type Bonus, type RollLuck } from "../../shared/effectMods";
import { liveSheet, withMissing, type JsonSheet, type SheetFx } from "../../shared/sheet/json";

const { getState: get, setState: set } = table;

type Asked = "token:add" | "sheet:spend" | "fight:react" | "token:update" | "token:remove" | "token:removeMany" | "resources:save" | "chat:send" | "chat:remove" | "effect:add" | "effect:remove" | "effect:count" | "effect:use" | "settings:set" | "token:send" | "fog:draw" | "fog:undo" | "chat:attack" | "chat:outside" | "chat:damage" | "chat:target" | "chat:apply" | "chat:armor" | "chat:saved" | "chat:save" | "chat:oppose" | "chat:react" | "chat:take" | "chat:reroll" | "log:undo" | "log:redo" | "invite:email" | "draw:add" | "draw:move" | "draw:remove" | "draw:clear" | "area:enter" | "area:inside"
  | `map:${"look" | "add" | "rename" | "move" | "copy" | "remove" | "show" | "light" | "lights" | "import"}`
  | `picture:${"add" | "update" | "move" | "remove"}` | `wall:${"add" | "remove" | "door"}` | "scene:entrance" | "scene:exits"
  | `music:${"add" | "rename" | "move" | "remove" | "play" | "pause" | "stop" | "seek" | "skip" | "set"}`
  | `fight:${"roll" | "set" | "move" | "remove" | "next" | "back" | "end"}`;

/** Sends an event that answers through its callback; throws what it says went wrong. */
async function ask<E extends Asked>(event: E, data: Parameters<ClientToServerEvents[E]>[0]): Promise<void> {
  let r: Ack;
  try { r = await (socket.timeout(10_000) as unknown as Socket).emitWithAck(event, data); }
  catch { throw new Unreachable(tr("common.serverIsnTAnswering")); }
  if (!r?.ok) throw new Refused(r?.error ?? tr("table.couldNotSave"), 400);
}

// ------------------------------------------------------------------ tokens
/** Shown at once; if it's refused, the tokens come back as they are. `fromSheet`: the numbers came from its sheet, not back into it ("auto": by themselves, nobody's change to undo). */
export async function changeToken(id: string, patch: TokenPatch, fromSheet: boolean | "auto" = false) {
  const before = get().tokens[id];
  patchToken(id, patch);
  try {
    await ask("token:update", { id, patch, ...(fromSheet === "auto" ? { auto: true } : {}) });
  } catch (err) {
    socket.emit("token:list", { session_id: get().sessionId });
    throw err;
  }
  // a bar that changed reaches its sheet too (loaded only then: the sheet reader is heavy)
  if (patch.res && !fromSheet && get().tokens[id]?.character)
    void import("../panels/sheets/sheetValues").then(m => m.intoSheet(id, before?.res, patch.res, before)).catch(() => { /* the token keeps its number */ });
}

/** A link to a character: shown only once it's accepted. */
export async function linkCharacter(id: string, character: number | null) {
  await ask("token:update", { id, patch: { character } });
  patchToken(id, { character });
}

/** Puts a new picture on a token (framing included). `lib`: it's from the user's own library. */
export async function changeTokenImage(id: string, file: File, crop: Crop, lib?: number) {
  const asset = await registerLocalAsset(file);
  if (lib) asset.lib = lib;
  rememberUrl(asset.assetId, file);
  await ask("token:update", { id, patch: { asset, crop } });
  patchToken(id, { asset, crop });
  if (!lib) void keepAvailable(file, asset);           // copy to the owner's cloud so it loads for latecomers
}

export async function addToken(file: File, lib: number | undefined, token: Omit<NewToken, "asset">) {
  const asset = await registerLocalAsset(file);
  if (lib) asset.lib = lib;
  rememberUrl(asset.assetId, file);
  await ask("token:add", { ...token, asset });
  void keepAvailable(file, asset);
}

export const removeToken = (id: string) => ask("token:remove", { id });
/** Several at once, on this map: one request. */
export const removeTokens = (ids: string[]) => ask("token:removeMany", { ids });

export const saveResources = (resources: ResourceDraft[]) =>
  ask("resources:save", { session_id: get().sessionId, resources });

// ------------------------------------------------------------------ turns and effects
export const rollInitiative = (id: string, roll: string) => ask("fight:roll", { id, roll });
export const setInitiative = (id: string, init: number | null) => ask("fight:set", { id, init });
/** A save that costs the token's reaction (System -> Turn economy). */
export const spendReaction = (id: string) => ask("fight:react", { id });
export const moveFighter = (id: string, before: string | null) => ask("fight:move", { id, before });
export const removeFighter = (id: string) => ask("fight:remove", { id });
/** Begins, or ends that turn. */
export const nextTurn = (turn: string | null) => ask("fight:next", { turn });
export const backTurn = (turn: string | null) => ask("fight:back", { turn });
export const endFight = () => ask("fight:end", {});
export const addEffect = (id: string, name: string, turns: number | string | null, hold?: string, told?: { vars: Vars; texts: Texts }) => ask("effect:add", { id, name, turns, ...(hold ? { hold } : {}), ...told });
export const removeEffect = (id: string, effect: string) => ask("effect:remove", { id, effect });
/** +1 or -1 to an effect's count, or to an action's uses left. */
export const countEffect = (id: string, effect: string, by: 1 | -1) => ask("effect:count", { id, effect, by });
/** Token `id` uses an action that may be used `n` times each round, scene or day; refused when none are left. */
export const spendUse = (id: string, name: string, n: number, per: string) => ask("effect:use", { id, name, n, per });

// ------------------------------------------------------------------ the maps
export const createMap = (m: Parameters<ClientToServerEvents["map:add"]>[0]) => ask("map:add", m);
/** Goes there alone; the players stay where they are. */
export async function lookAtMap(map: string) {
  await sendGrid();
  await ask("map:look", { map });
}
export const renameMap = (map: string, name: string) => ask("map:rename", { map, name });
export const moveMap = (map: string, before: string | null) => ask("map:move", { map, before });
export const copyMap = (map: string) => ask("map:copy", { map });
export const removeMap = (map: string) => ask("map:remove", { map });
/** The scene as a file to keep. */
export async function exportScene(map: string): Promise<SceneFile> {
  let r: Ack & { scene?: SceneFile };
  try { r = await (socket.timeout(20_000) as unknown as Socket).emitWithAck("map:export", { map }); }
  catch { throw new Unreachable(tr("common.serverIsnTAnswering")); }
  if (!r?.ok || !r.scene) throw new Refused(r?.error ?? tr("table.couldNotSave"), 400);
  return r.scene;
}
/** A saved scene, as a new map they look at. */
export const importScene = (scene: SceneFile) => ask("map:import", { scene });
/** Everyone goes there, with these tokens around `at`. */
export const showMap = (map: string, tokens: string[], at: Point) => ask("map:show", { map, tokens, at });
export const sendToken = (id: string, map: string, at: Point) => ask("token:send", { id, map, at });

// ------------------------------------------------------------------ the maps in a scene, its walls and its entrance
export const addPicture = (p: Parameters<ClientToServerEvents["picture:add"]>[0]) => ask("picture:add", p);
/** Shown at once, its walls going with it; if it's refused, what the server says comes back. */
export async function changePicture(id: string, patch: PicturePatch, map?: string) {
  if (!map || map === get().mapId) set(s => {
    const before = s.pictures.find(p => p.id === id);
    if (!before) return {};
    const after = patched(before, patch);
    return { pictures: s.pictures.map(p => (p === before ? after : p)), walls: followPicture(s.walls, s.pictures, before, after) };
  });
  await ask("picture:update", map ? { id, patch, map } : { id, patch });
}
export const movePicture = (id: string, before: string | null) => ask("picture:move", { id, before });
export const removePicture = (id: string) => ask("picture:remove", { id });
/** A quarter turn (clockwise or not, as it's seen): the box turns about its middle. */
export function turnPicture(p: Picture, clockwise: boolean, size: { w: number; h: number }) {
  if (p.flipX !== p.flipY) clockwise = !clockwise;            // mirrored after it's turned: a turn goes the other way
  const turn = ((p.turn + (clockwise ? 90 : 270)) % 360) as Picture["turn"];
  return changePicture(p.id, { turn, w: size.h, h: size.w, x: Math.round(p.x + (size.w - size.h) / 2), y: Math.round(p.y + (size.h - size.w) / 2) });
}
/** Walls with ids of their own (taken by the server when new there); undoing them goes through wallHistory.ts. */
export async function addWalls(walls: Omit<Wall, "picture">[]) { if (walls.length) await ask("wall:add", { walls }); }
/** Gone at once; if it's refused, the server's walls come back with the next change. */
export async function removeWalls(ids: string[]) {
  if (!ids.length) return;
  set(s => ({ walls: s.walls.filter(w => !ids.includes(w.id)) }));
  await ask("wall:remove", { ids });
}
/** Opens, closes, locks or breaks a door; `token: null` lets go of its body. */
export const doorAction = (id: string, d: { open?: boolean; locked?: boolean; broken?: boolean; token?: string | null; closedLook?: DoorLook | null; openLook?: DoorLook | null; name?: string }) => ask("wall:door", { id, ...d });
export const setEntrance = (at: Area | null) => ask("scene:entrance", { at });
export const setExits = (exits: Exit[]) => ask("scene:exits", { exits });

// ------------------------------------------------------------------ the fog of war
/** Drawn here at once; if it's refused, the fog comes back as it is. */
export async function drawOnFog(what: FogOp) {
  const { fog, shades, fogLayer, map, grid } = get(), layer = fogLayer === "fog" ? undefined : fogLayer, mask = layer ? shades[layer] : fog;
  // everything anew, or where there's none yet: cells that fit the map and the grid
  const op: FogOp = { ...(what.cover && (!mask || what.kind === "all") ? { ...what, on: fogShape(map, grid) } : what), ...(layer && { layer }) };
  set(s => (layer ? { shades: { ...s.shades, [layer]: drawFog(s.shades[layer], op) } } : { fog: drawFog(s.fog, op) }));
  try { await ask("fog:draw", { op }); }
  catch (err) { socket.emit("fog:get", {}); throw err; }
}
export const undoFog = () => { const l = get().fogLayer; return ask("fog:undo", l === "fog" ? {} : { layer: l }); };

// ------------------------------------------------------------------ drawing on the map
export const addDrawing = (drawing: NewDrawing) => ask("draw:add", { drawing });
export const moveDrawing = (id: string, points: Point[], token: string | null) => ask("draw:move", { id, points, token });
export const removeDrawing = (id: string) => ask("draw:remove", { id });
/** A token a kept area's roll waits for came into it. */
export const enterArea = (area: string, token: string) => ask("area:enter", { area, token });
export const insideArea = (area: string, tokens: string[]) => ask("area:inside", { area, tokens });
/** One's own, or everyone's. */
export const clearDrawings = (all: boolean) => ask("draw:clear", { all });
/** One of the last changes, back or again (those who run the table). */
export const undoChange = (id: number) => ask("log:undo", { id });
export const redoChange = (id: number) => ask("log:redo", { id });

/** Takes back what one drew last. */
export async function undoDrawing() {
  const { drawings, myKey } = get(), last = drawings.filter(d => d.owner === myKey).pop();
  if (last) await removeDrawing(last.id);
}

// ------------------------------------------------------------------ handouts
const handoutUrl = (id?: number) => `/api/session-handouts/${get().sessionId}${id === undefined ? "" : `/${id}`}`;
const handout = async (p: Promise<{ handout: Handout }>) => { const h = (await p).handout; putHandout(h); return h; };
export const addHandout = (h: HandoutChanges) => handout(api.post(handoutUrl(), h));
export const changeHandout = (id: number, c: HandoutChanges, leaving = false) => handout(api.patch(handoutUrl(id), c, leaving));
/** Opens on their screens, and stays with them. */
export const showHandout = (id: number, to: ShownTo) => handout(api.post(`${handoutUrl(id)}/show`, { to }));
export async function removeHandout(id: number) {
  await api.delete(handoutUrl(id));
  dropHandout(id);
}

// ------------------------------------------------------------------ music
export const addTrack = (t: Omit<Track, "id">) => ask("music:add", t);
export const renameTrack = (track: number, title: string) => ask("music:rename", { track, title });
export const moveTrack = (track: number, before: number | null) => ask("music:move", { track, before });
export const removeTrack = (track: number) => ask("music:remove", { track });
/** That one, or on with what's paused. */
export const playMusic = (track?: number) => ask("music:play", track === undefined ? {} : { track });
export const pauseMusic = () => ask("music:pause", {});
export const stopMusic = () => ask("music:stop", {});
export const seekMusic = (position: number) => ask("music:seek", { position });
export const skipMusic = (back = false) => ask("music:skip", { back });
export const setMusic = (how: { repeat?: Repeat; volume?: number }) => ask("music:set", how);

// ------------------------------------------------------------------ what the table shows
export const chooseMonsterHp = (monsterHp: HpView) => ask("settings:set", { monsterHp });
/** Shown at once; if it's refused, it comes back as it is. */
export function chooseSystem(system: System) {
  const was = get().system;
  putSystem(system);
  ask("settings:set", { system }).catch(err => { toast((err as Error).message, "err"); putSystem(was); });
}
export const chooseSharedSight = (sharedSight: boolean) => ask("settings:set", { sharedSight });
export const chooseSpectatorSight = (spectatorsSeeAll: boolean) => ask("settings:set", { spectatorsSeeAll });
/** The master's effects book, for everyone at the table to pick from: `put` replace those of the same name, `drop` go. */
export const shareEffects = (put: TableEffect[], drop: string[]) => ask("settings:set", { effects: { put, drop } });
/** The table's effects become exactly these. */
export const setEffects = (list: TableEffect[]) => ask("settings:set", { effects: { set: list } });
/** On the map one looks at. */
export const setLight = (light: Light) => ask("map:light", { light });
/** All the lights on the map one looks at, anew; shown at once. */
export async function setLights(lights: MapLight[]) {
  const was = get().lights;
  set({ lights });
  try { await ask("map:lights", { lights }); }
  catch (err) { set({ lights: was }); throw err; }
}

// ------------------------------------------------------------------ the grid
const GRID_MS = 350;
/** What the others don't have yet. */
let unsent: { map: string; grid: Grid; timer: number } | null = null;

/** Shown at once; the others get it a moment after the last change. */
export function changeGrid(patch: Partial<Grid>) {
  const { mapId, grid: was } = get(), grid = { ...was, ...patch };
  if (!mapId) return;
  clearTimeout(unsent?.timer);
  unsent = { map: mapId, grid, timer: window.setTimeout(() => void sendGrid(), GRID_MS) };
  set({ grid, gridWaiting: true });
}
/** Right away, if there's something to send. */
export async function sendGrid() {
  const now = unsent;
  if (!now || now.map !== get().mapId) return;
  clearTimeout(now.timer);
  if (!socket.connected) return;                                 // once they're back (restoreGrid)
  try { await request(socket, "grid:confirm", { ...now.grid }, "grid:confirm:success", "grid:confirm:error"); }
  catch (err) {
    if (!(err instanceof Refused)) return;                       // no answer: the same
    if (unsent === now) unsent = null;
    set({ gridWaiting: false });
    return toast(err.message, "err");
  }
  if (unsent !== now) return;
  unsent = null;
  set({ gridWaiting: false });
}
/** Back at a map (the connection was lost, or the page went to another one): what wasn't sent still counts. */
export function restoreGrid() {
  if (!unsent) return;
  if (unsent.map !== get().mapId) { clearTimeout(unsent.timer); unsent = null; return set({ gridWaiting: false }); }
  set({ grid: measured(unsent.grid, get().system.measures) });
  void sendGrid();
}

// ------------------------------------------------------------------ chat
/** `secret`: if it's a roll, only for those who run the table. `flat`: a roll of plain numbers will do, where the higher total wins (a test's result, already known). */
export const say = (text: string, secret = false, dice3d = myDiceLook(), flat = false) =>
  ask("chat:send", { text, ...(secret ? { secret } : {}), ...(dice3d ? { dice3d } : {}), ...(flat ? { flat } : {}) });
/** Dice another program asked for. */
export const rollOutside = (d: OutsideRoll) => ask("chat:outside", d);
/** The look my rolls are thrown with in 3D (color, or my account's skin), when I see 3D dice; the server keeps it on rolls only. */
function myDiceLook() {
  const p = dicePrefs();
  return p.see ? { color: p.color, ...(p.useSkin ? { skin: true } : {}) } : undefined;
}
/** A roll on targets: damage or healing on the picked tokens. */
export const rollOnTargets = (d: TargetRoll) => ask("chat:target", d);
/** What a use with no roll on targets takes from its token's sheet; returns what to say of it ("-1 Arrows → 19"). */
export async function spendCells(token: string, spend: CellSpend[]): Promise<string> {
  await ask("sheet:spend", { token, spend });
  const mode = get().system.actions.spending ?? DEFAULT_SPENDING;
  if (mode === "off" || !get().tokens[token]?.character) return "";
  return spentText(spend.map(s => ({ ...s, took: Math.min(s.had, s.n), left: Math.round(Math.max(0, s.had - s.n) * 100) / 100 })), mode !== "count");
}
/** Applies a roll on targets that waits, or undoes it (owner, admin, master). */
export const spendArmor = (id: number, token: string) => { ask("chat:armor", { id, token }).catch(err => toast((err as Error).message, "err")); };
/** A waiting roll rolled again (its roller or the master). */
export const rerollRoll = (id: number) => { ask("chat:reroll", { id }).catch(err => toast((err as Error).message, "err")); };
export const applyRoll = (id: number, on: boolean) => { ask("chat:apply", { id, on }).catch(err => toast((err as Error).message, "err")); };
/** A target's roll of the save a waiting roll asks for: its dice, rolled by the server. */
export const answerSave = (id: number, token: string, dice: string) => ask("chat:save", { id, token, dice });
/** A target's roll against an opposed roll (a maneuver); `name`: the sheet roll it used. */
export const answerOpposed = (id: number, token: string, dice: string, name?: string) => ask("chat:oppose", { id, token, dice, ...(name ? { name } : {}) });
/** A target's controller uses a sheet entry's reaction to being hit (Durão); used again, it's taken off. */
export const takeHit = (id: number, token: string) => ask("chat:take", { id, token });
export const reactToHit = (id: number, token: string, r: HitReact) => { ask("chat:react", { id, token, ...r }).catch(err => toast((err as Error).message, "err")); };
export const markSaved = (id: number, token: string, saved: boolean) => { ask("chat:saved", { id, token, saved }).catch(err => toast((err as Error).message, "err")); };
/** Takes a message or roll off the chat, for everyone (owner, admin, master). */
export const eraseMessage = (id: number) => { ask("chat:remove", { id }).catch(err => toast((err as Error).message, "err")); };

/** What the sheet's dice are in the table's game: initiative is never against a number. */
export function diceOnSheet(r: Pick<Rollable, "kind" | "roll">, { rolls }: System, luck: Luck | number = null): string {
  if (r.kind === "damage" || !r.roll) return r.roll;
  return sheetRoll(r.kind === "initiative" && rolls.way !== "total" ? { ...rolls, count: rolls.way === "pool" ? 1 : rolls.count, way: "total" } : rolls, r.roll, luck);
}
/** The effects on a token that work now: those of an area that work only inside it rest while it's out. */
const effectsOn = (token: string) => working(get().tokens[token]?.effects, token, get().drawings);
/** What changes a token's rolls and its sheet: the effects on it and its size (a system's own), and the effects to read them in. */
function changing(token: string) {
  const { system, resources, tokens } = get(), t = tokens[token], on = effectsOn(token) ?? [], book = playEffects(system);
  const size = sizeEffect(system.actions, t?.sizeName, resources);
  if (!size) return { on, book, took: [] };
  // a penalty on a bar goes to its most; what it has loses only what was really taken (it may have had less left)
  const took: SheetFx[] = Object.entries(t?.sizeTook ?? {}).flatMap(([id, n]) => { const r = n ? resources.find(x => String(x.id) === id && x.kind === "bar") : undefined; return r ? [{ ref: r.name, part: "value" as const, name: size.name, n: -n }] : []; });
  const res = size.res?.filter(r => typeof r.value === "number" && r.value > 0);
  return { on: [...on, { name: size.name, gave: t?.sizeGave }], book: [...book, { ...size, res }], took };
}
/** The roll as the effects on the sheet's token change it (the master's effects, matched by the roll's name). */
export function withEffects(r: Rollable, token: string): { rollable: Rollable; bonus: Bonus; luck: RollLuck } {
  // its own name, and every attack's or every damage roll's
  const names = r.kind === "damage" ? [...tEvery("effects.damageOf", { name: r.label }), ...tEvery("effects.damageRolls")]
    : r.kind === "attack" ? [r.label, ...tEvery("effects.attackRolls")] : [r.label];
  const { on, book } = changing(token), bonus = effectBonus(on, book, names);
  return { rollable: (bonus.bonus || bonus.dice.length) && r.roll ? { ...r, roll: withEffectsRoll(r.roll, bonus) } : r, bonus, luck: rollerLuck(token, r.kind === "damage" ? [] : names) };
}
/** A sheet roll an attack is made with (Luta), as `withEffects`, and with what's on every attack; an effect on both counts once, as it
 *  says for attacks. */
export function attackWith(r: Rollable, token: string): Rollable {
  const { rollable } = withEffects(r, token);
  if (r.kind === "attack" || !rollable.roll) return rollable;                   // an attack's own roll has them already
  const { on, book } = changing(token);
  return { ...rollable, roll: asAttack(rollable.roll, r.label, on, book, tEvery("effects.attackRolls")) };
}
/** What the token's size adds to a roll that goes by these names, only for these tags and picks ("Manobra": Agarrar). */
export function taggedBonus(token: string, names: string[], tags: string[]): Bonus {
  const { on, book } = changing(token);
  return effectBonus(on, book, names, tags);
}
const NO_LUCK: RollLuck = { better: 0, worse: 0, from: [] };
/** What the effects on a token make better or worse of its roll that goes by these names; nothing where the table has no advantage. */
export function rollerLuck(token: string, names: string[]): RollLuck {
  const { system } = get();
  return system.rolls.advantage && names.length ? effectLuck(effectsOn(token), playEffects(system), names) : NO_LUCK;
}
/** The advantage or disadvantage asked with a click, as one more thing that makes the roll better or worse. */
export const askedLuck = (l: Luck): Lucks => ({ better: l === "adv" ? 1 : 0, worse: l === "dis" ? 1 : 0 });
/** A sheet's roll as it's rolled now: with the effects on its token, better or worse as they and the click make it. `why`: those effects. */
export function sheetDice(sheet: Rollable, token: string, luck: Luck = null): { rollable: Rollable; dice: string; why: string } {
  const { system } = get(), { rollable, bonus, luck: theirs } = withEffects(sheet, token);
  return { rollable, dice: diceOnSheet(rollable, system, netLuck(system.rolls, theirs, askedLuck(luck))), why: [bonusText(bonus), luckText(theirs)].filter(Boolean).join(", ") };
}
/** The damage of its own type the effects on a token add to its attacks ("+1d6 Fire"); `attack`: the sheet's attack, by name. */
export function extraDamage(token: string, attack = "") {
  const { system } = get();
  return effectDamage(effectsOn(token), playEffects(system), [...(attack ? tEvery("effects.damageOf", { name: attack }) : []), ...tEvery("effects.damageRolls")]);
}
/** The damage the effects on these targets add to an attack of `roller`'s at them (a mark). */
export function marksOn(targets: string[], roller: string, tags: string[]) {
  return markDamage(targets.map(id => ({ id, effects: effectsOn(id) ?? [] })), playEffects(get().system), tags, roller);
}
/** A JSON sheet as the effects on its token leave it (its numbers, and the formulas that use them). */
export function liveOf<S extends JsonSheet>(sheet: S, token: string | undefined) {
  const { resources } = get(), { on, book, took } = token ? changing(token) : { on: [], book: [], took: [] };
  const attacks = tEvery("effects.attackRolls"), damages = tEvery("effects.damageRolls");
  return liveSheet(withMissing(sheet, missingRolls(get().system.actions)), on.length ? [...sheetFx(on, book, resources, [...attacks, ...damages]), ...everyFx(on, book, attacks, damages), ...took] : []);
}
/** Something on a character's sheet was clicked. Initiative puts its token in the turn order; an attack and its damage are rolled apart. */
export function rollFromSheet(character: string, sheet: Rollable, token: string, luck: Luck = null) {
  const { rollable: r, dice, why: changed } = sheetDice(sheet, token, luck);
  const named = (l: string) => `${character}: ${l}`.slice(0, 90), label = named(r.label), t = get().tokens[token];
  // an attack's and its damage's labels pair them, so only a plain check's tells which effects changed it
  const why = changed ? named(`${r.label} (${changed})`) : label;
  const done = r.kind === "attack" ? ask("chat:attack", { label, ...(r.of ? { of: named(r.of) } : {}), hit: dice, threat: r.threat ?? 20, times: r.times ?? 2 } satisfies Attack)
    : r.kind === "damage" ? ask("chat:damage", { label: named(r.of ?? r.label), damage: r.roll } satisfies AttackDamage)
    : r.kind === "initiative" && t && mayEdit(t) ? rollInitiative(token, dice) : say(`/r ${dice} ${why}`);
  // what effects add as damage of its own type: a roll of its own, after it
  const extra = r.kind === "damage" ? extraDamage(token, r.of ?? r.label) : [];
  done.then(async () => { for (const x of extra) await say(`/r ${x.dice} ${named(`${r.of ?? r.label}: ${x.type} (${x.name})`)}`); })
    .catch(err => toast((err as Error).message, "err"));
}

// ------------------------------------------------------------------ people
export function setMemberRole(key: string, role: Role) {
  set({ membersProblem: "" });
  socket.emit("members:setRole", { session_id: get().sessionId, key, role });
}
/** Accounts are banned, guests put out. */
export function ban(key: string) {
  set({ membersProblem: "" });
  socket.emit("members:ban", { session_id: get().sessionId, key });
}
/** Lets someone at the door in with a role, or sends them away (null). */
export function decide(request_id: string, role: Role | null) {
  set({ membersProblem: "" });
  socket.emit("access:decide", role ? { request_id, approve: true, role } : { request_id, approve: false });
}
export const inviteFriend = (display_name: string, role: Role) =>
  request(socket, "session:invite", { session_id: get().sessionId, display_name, role }, "session:invite:success", "session:invite:error");
export const createLink = (role: Role, days: number) =>
  request(socket, "invite:create", { session_id: get().sessionId, role, days }, "invite:created", "invite:error");
/** A new link, emailed to `to` (in their language, or else this page's). */
export const emailLink = (role: Role, days: number, to: string) => ask("invite:email", { session_id: get().sessionId, role, days, to, lang: getLang() });
export const revokeLink = (token: string) => socket.emit("invite:revoke", { session_id: get().sessionId, token });
/** Sent as the moment it is, not the browser's clock time, so everyone sees it in their own time zone. */
export const schedule = (scheduled_at: string | null) =>
  request(socket, "session:schedule", { session_id: get().sessionId, scheduled_at: scheduled_at ? new Date(scheduled_at).toISOString() : null }, "session:schedule:success", "session:schedule:error");
