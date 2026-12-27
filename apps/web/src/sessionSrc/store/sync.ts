// sync.ts — keeps the store as the backend says: every event about this table ends up here.
import { cleanGrid, drawFog, effectsOn, isManager, plays, runsTable, seesHidden, shownTotal, unpackFog, type DiscordStatus, type Handout } from "@criticaltable/shared";
import { api } from "../../shared/api";
import { tutorialShelf } from "../../shared/library";
import { toast } from "../../shared/notice";
import { serverText } from "../../i18n/i18n";
import { socket } from "../network/sockets";
import { startTour, tourDone } from "../panels/tour/Tour";
import { restoreGrid } from "./actions";
import { throw3d } from "../dice3d";
import { chosenSkin } from "../dice3d/skins";
import { dicePrefs } from "../dice3d/prefs";
import { aim, dropDrawings, dropHandout, dropTokens, enterMap, openHandout, patchToken, putDrawing, putHandout, putMusic, putSystem, putToken, setTokens, table } from "./tableStore";

const { getState: get, setState: set } = table;

const askManagers = () => {
  const { sessionId: session_id, role } = get();
  if (!isManager(role)) return;
  socket.emit("access:list", { session_id });
  socket.emit("invite:list", { session_id });
  void askDiscord();
};

/** Who's here, and the session's name and date. */
export const askPeople = () => {
  const { sessionId: session_id } = get();
  socket.emit("members:list", { session_id });
  socket.emit("session:get_details", { session_id, page: 1, limit: 1 });
  askManagers();
};

/** Takes a place: the map comes, whole; and what was said, as this person may know it. */
function askTable() {
  const { sessionId: session_id, role, mapId, activeMap } = get(), runs = seesHidden(role);
  socket.emit("room:join", runs && mapId && mapId !== activeMap ? { session_id, map: mapId } : { session_id });
  if (runs) socket.emit("settings:get", { session_id });
  socket.emit("chat:history", { session_id });
  socket.emit("music:get", { session_id });
  void askHandouts();
}

async function askDiscord() {
  try { set({ discord: await api.get<DiscordStatus>(`/api/discord-channel/${get().sessionId}`) }); }
  catch (err) { console.warn("Discord:", err); }
}

async function askHandouts() {
  try {
    const { handouts } = await api.get<{ handouts: Handout[] }>(`/api/session-handouts/${get().sessionId}`);
    set(s => ({ handouts, openHandouts: s.openHandouts.filter(o => handouts.some(h => h.id === o.id)) }));
  } catch (err) { console.warn("The handouts:", err); }
}

/** Takes a place at the table and asks for everything; again on every (re)connect, because a new socket starts outside. */
function join() {
  const { sessionId: session_id } = get();
  socket.emit("resources:list", { session_id });
  askTable();
  askPeople();
}

/** Call once, when the store knows the session and the role. */
export function syncTable() {
  const here = (session_id: string) => session_id === get().sessionId;

  // ---------------------------------------------------------------- me
  socket.on("role:changed", ({ role }) => set({ role }));
  socket.on("login:ended", () => location.reload());             // the door, to log in again
  socket.on("access:revoked", () => location.reload());          // the door decides what they see now
  const showRole = () => document.body.classList.toggle("read-only", !plays(get().role));
  table.subscribe((s, before) => {
    if (s.role === before.role) return;
    showRole();
    if (seesHidden(s.role) !== seesHidden(before.role)) askTable();      // what's hidden comes, or goes
    if (!seesHidden(s.role)) set({ maps: [], activeMap: null, showing: null, tracks: [], monsterHp: null, sharedSight: null, spectatorsSeeAll: null, ...(s.side === "master" ? { side: null, details: null } : {}) });
    if (!isManager(s.role)) set({ requests: [], links: [], discord: null });
    else if (!isManager(before.role)) askManagers();
  });
  showRole();

  // ---------------------------------------------------------------- people
  socket.on("members:data", ({ members }) => set({ members }));
  socket.on("members:changed", () => socket.emit("members:list", { session_id: get().sessionId }));
  socket.on("members:error", ({ message }) => set({ membersProblem: serverText(message) }));
  socket.on("access:error", ({ message }) => set({ membersProblem: serverText(message) }));
  socket.on("access:pending", requests => { if (isManager(get().role)) set({ requests }); });
  socket.on("access:request", r => {
    const { requests, role, side, masterTab } = get();
    if (!isManager(role) || requests.some(x => x.request_id === r.request_id)) return;
    set({ requests: [...requests, r] });
    if (side !== "master" || masterTab !== "social") toast(`${r.name} wants to join — open the Game master panel to let them in.`, "info");
  });
  socket.on("access:resolved", ({ request_id }) => set(s => ({ requests: s.requests.filter(r => r.request_id !== request_id) })));
  socket.on("discord:changed", ({ session_id }) => { if (here(session_id) && isManager(get().role)) void askDiscord(); });
  socket.on("invite:links", ({ session_id, links }) => { if (here(session_id)) set({ links }); });

  // ---------------------------------------------------------------- the session
  socket.on("session:details", d => {
    if (!here(d.session_id)) return;
    set({ name: d.name, scheduledAt: d.scheduled_at ?? null });
    tutorial = !!d.tutorial_of;
    tutorialShelf.set(tutorial);              // its files pickers offer the tutorial library
    maybeTour();
  });
  socket.on("session:mode", ({ session_id, mode }) => {
    if (!here(session_id)) return;
    const was = get().mode;
    set({ mode });
    if (was === "light" && mode === "full") location.reload();      // made full: everything it has comes in anew
  });
  socket.on("session:scheduled", ({ session_id, scheduled_at }) => { if (here(session_id)) set({ scheduledAt: scheduled_at }); });

  // ---------------------------------------------------------------- chat
  socket.on("chat:history", ({ messages }) => set({ messages }));
  socket.on("chat:removed", ({ id }) => set(s => ({ messages: s.messages?.filter(m => m.id !== id) ?? null })));
  socket.on("chat:changed", m => set(s => ({ messages: s.messages?.map(x => (x.id === m.id ? m : x)) ?? null })));
  socket.on("chat:message", m => {
    const { chatOpen, myKey } = get(), forMe = m.author !== myKey && m.mentions.some(x => x.key === myKey);
    const counts = !chatOpen && m.author !== myKey && (m.kind !== "event" || forMe);
    set(s => ({ messages: [...(s.messages ?? []), m], unread: counts ? s.unread + 1 : s.unread }));
    // 3D dice, only for who turned them on (Settings → Dice): a roll sent with a look is thrown in it (the roller's skin), any other in mine
    const dp = dicePrefs();
    if (m.result && m.dice3d && dp.see) void throw3d(m.result, m.dice3d.color, m.dice3d.skin);
    else if (m.result && dp.see) void (dp.useSkin ? chosenSkin() : Promise.resolve(null)).then(k => throw3d(m.result!, dp.color, k ?? undefined));
    if (m.author === myKey && m.result && !chatOpen) toast(`${m.result.label || m.result.expression}: ${shownTotal(m.result)}`, "info", 5000);      // your own roll, when the chat doesn't show it
    if (forMe && !chatOpen) toast(m.name ? `${m.name}: ${m.body}` : m.body, "info", 8000);
    // a roll waiting for its targets' saves (System -> Rolls): the save pop-up opens for a token of yours, filled in
    const t = m.result?.targeted, save = t?.effects?.find(e => e.save)?.save, s = get();
    const asked = t?.save && !runsTable(s.role) && !s.aiming ? t.save.ask.find(id => s.tokens[id]?.owner === myKey) : undefined;
    if (asked && t?.save) return aim({ way: "save", dice: "", label: t.save.name, secret: false, roller: asked, answer: { msg: m.id, token: asked, tags: t.tags } });
    // an opposed roll (a maneuver) asked of a token of yours: its pop-up opens, with the names it may be rolled with
    const opposed = t?.vs && !runsTable(s.role) && !s.aiming ? t.vs.ask.find(id => s.tokens[id]?.owner === myKey) : undefined;
    if (opposed && t?.vs) return aim({ way: "save", dice: "", label: m.result!.label || t.vs.names.join(", "), secret: false, roller: opposed, answer: { msg: m.id, token: opposed, vs: t.vs.names, tags: t.tags } });
    // an effect with a saving throw landed on a token of yours: the save pop-up opens for it
    const mine = save && !runsTable(s.role) && !s.aiming ? t!.hits.find(h => h.outcome !== "miss" && !h.saved && s.tokens[h.token]?.owner === myKey && effectsOn(t!.effects!, h.outcome === "crit").some(e => e.save)) : undefined;
    if (mine && save) aim({ way: "save", dice: "", label: save, secret: false, roller: mine.token });
  });

  // ---------------------------------------------------------------- handouts
  socket.on("handout:put", putHandout);
  socket.on("handout:gone", ({ id }) => dropHandout(id));
  socket.on("handout:show", ({ id }) => openHandout(id));

  // ---------------------------------------------------------------- what's drawn
  socket.on("draw:added", putDrawing);
  socket.on("draw:all", ({ drawings }) => set({ drawings }));
  // what follows a token comes with it
  let asking = 0;
  table.subscribe((s, before) => {
    if (s.tokens === before.tokens || seesHidden(s.role) || s.mapId !== before.mapId || !Object.keys(s.tokens).some(id => !before.tokens[id])) return;
    clearTimeout(asking);
    asking = window.setTimeout(() => socket.emit("draw:get", {}), 150);
  });
  socket.on("draw:removed", ({ ids }) => dropDrawings(ids));

  // ---------------------------------------------------------------- music
  socket.on("music:state", putMusic);
  socket.on("music:tracks", ({ tracks }) => { if (seesHidden(get().role)) set({ tracks }); });

  // ---------------------------------------------------------------- tokens, resources, turns, grid
  // the tutorial table shows its player around the first time (the ? in the settings drawer shows it again, anywhere)
  let entered = false, tutorial = false, toured = false;
  const maybeTour = () => {
    const s = get();
    if (toured || !tutorial || !entered || !plays(s.role) || runsTable(s.role) || s.tour !== null || tourDone()) return;
    toured = true;
    startTour();
  };
  socket.on("map:enter", m => {
    enterMap(m); restoreGrid();
    // a player who comes in without a token of their own finds where to make one
    const s = get();
    if (!entered && plays(s.role) && !runsTable(s.role) && !s.side && !m.tokens.some(t => t.owner === s.myKey))
      table.setState({ side: "adventure", adventureTab: "characters" });
    entered = true;
    maybeTour();
  });
  socket.on("map:list", ({ maps, active }) => set({ maps, activeMap: active }));
  socket.on("fog:op", op => set(s => (op.layer ? { shades: { ...s.shades, [op.layer]: drawFog(s.shades[op.layer], op) } } : { fog: drawFog(s.fog, op) })));
  socket.on("fog:state", ({ fog, layer }) => set(s => (layer ? { shades: { ...s.shades, [layer]: unpackFog(fog) } } : { fog: unpackFog(fog) })));
  socket.on("scene:pictures", ({ pictures }) => set(s => ({ pictures, picked: pictures.some(p => p.id === s.picked) ? s.picked : null })));
  socket.on("scene:walls", ({ walls }) => set({ walls }));
  socket.on("entrance:state", ({ at }) => set({ entrance: at }));
  socket.on("exits:state", ({ exits }) => set({ exits }));
  socket.on("fight:state", fight => set({ fight }));
  socket.on("log:state", ({ entries }) => set({ log: entries }));
  socket.on("settings:state", ({ monsterHp, sharedSight, spectatorsSeeAll }) => set({ monsterHp, sharedSight, spectatorsSeeAll }));
  socket.on("system:state", ({ system }) => putSystem(system));
  socket.on("light:state", ({ light }) => set({ light }));
  socket.on("lights:state", ({ lights }) => set({ lights }));
  socket.on("sight:state", ({ eyes }) => set({ eyes }));
  socket.on("token:all", ({ tokens }) => setTokens(Object.fromEntries(tokens.map(t => [t.id, t]))));
  socket.on("token:added", putToken);
  socket.on("token:updated", ({ id, patch }) => patchToken(id, patch));
  // what the table did to a token goes into its character's sheet (this connection was picked to write it)
  socket.on("token:sheet", ({ id, change }) => void import("../panels/sheets/sheetValues").then(m => m.sheetBy(id, change)).catch(() => { /* the token keeps its number */ }));
  socket.on("token:removed", ({ id }) => dropTokens([id]));
  socket.on("token:removedMany", ({ ids }) => dropTokens(ids));
  socket.on("resources:data", ({ session_id, resources }) => { if (here(session_id)) set({ resources }); });
  socket.on("grid:update", raw => {
    if (!get().gridWaiting) set({ grid: cleanGrid(raw) });               // don't undo what you're changing
  });

  socket.on("connect", join);
  if (socket.connected) join();
}
