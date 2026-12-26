// chat.service.ts — the table chat: text messages, "/r" dice rolls (rolled here, so nobody can fake a roll) and "/r" commands.
// Messages are kept per session and the last 100 are sent to anyone who joins.
import { LIMITS, OUTSIDE_ROLLS, canEraseChat, forPlayers, clampNumber, critOf, criticalDamage, isD20, mentionsIn, personKey, readCommand, readRoll, seesHidden, worstOf, type ChatMessage, type Command, type CritEffect, type Identity, type Mention, type Roll, type RollPart, type SkinLook, type System } from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { forbidden, invalid } from "../../core/errors";
import type { Hooks } from "../../core/hooks";
import type { Live } from "../../core/live";
import type { Pace } from "../../core/pace";
import type { Seat } from "../../core/socket";
import type { Access } from "../sessions/access";
import type { ChatRepository } from "./chat.repository";
import { roll } from "./dice";

const HISTORY = 100;
const WAITS_MS = 10 * 60_000;      // a critical, for its damage

export type NewMessage = Omit<ChatMessage, "id" | "at">;

/** Where messages go: kept, and shown to everyone at the table (private ones: only to those who run it). */
export function createBoard({ repo, live, hooks }: { repo: ChatRepository; live: Live; /** told what players may see */ hooks?: Pick<Hooks, "emit"> }) {
  /** A roll on targets: players get it without hidden tokens nor how much each changed. */
  const tell = async (sessionId: string, m: ChatMessage, event: "chat:message" | "chat:changed") => {
    if (!m.result?.targeted) return live.about(sessionId, { hidden: m.private }).emit(event, m);
    const players = forPlayers(m);
    await live.toEach(sessionId, (role, _key, emit) => { if (seesHidden(role)) emit(event, m); else if (!m.private) emit(event, players); });
  };
  const post = async (sessionId: string, message: NewMessage) => {
    const m: ChatMessage = { id: await repo.add(sessionId, message), ...message, at: new Date().toISOString() };
    await tell(sessionId, m, "chat:message");
    if (m.private) return m;
    const seen = forPlayers(m);
    hooks?.emit("chat", { sessionId, message: seen });
    if (seen.result) hooks?.emit("roll", { sessionId, message: seen });
    return m;
  };
  return {
    post,
    /** A message whose roll changed. */
    changed: (sessionId: string, m: ChatMessage) => tell(sessionId, m, "chat:changed"),
    /** Something nobody wrote. */
    announce: async (sessionId: string, body: string, more: { mentions?: Mention[]; private?: boolean } = {}) => {
      await post(sessionId, { author: "", name: "", kind: "event", body, result: null, mentions: [], ...more });
    },
  };
}
export type Board = ReturnType<typeof createBoard>;

export type ChatNeeds = {
  repo: ChatRepository;
  access: Access;
  board: Board;
  live: Live;
  /** who may be mentioned at that table */
  people(sessionId: string): Promise<Mention[]>;
  /** the rules of that table's game */
  system(sessionId: string): Promise<System>;
  /** what "/r initiative:…" and the like do */
  command(seat: Seat, c: Command): Promise<Pick<ChatMessage, "kind" | "body" | "result" | "private">>;
  /** the dice skin an account's 3D throws carry */
  skinOf(userId: number | undefined): Promise<SkinLook | null>;
};

type DicePart = Extract<RollPart, { kind: "dice" }>;
/** A critical that waits for its damage, with the rules it was rolled by. */
type Waiting = { label: string; effect: CritEffect; times: number; confirm: boolean; at: number };
const attackLabel = (raw: unknown) => nameLine(raw, 90) || "Attack";
/** Damage is never less than 0, whatever its dice and what takes from them. */
const atLeast0 = (r: Roll): Roll => (r.total < 0 ? { ...r, total: 0 } : r);
function criticalRoll(hurt: string, { effect, times }: Pick<Waiting, "effect" | "times">, flat = false): Roll {
  const multiplied = (by: number): Roll => { const r = roll(hurt, flat); return { ...r, total: r.total * by, times: by }; };
  const c = criticalDamage(hurt, effect, times);
  if (c.times !== 1) return multiplied(c.times);
  try { return roll(c.roll, flat); } catch { return multiplied(times); }      // more dice than can be rolled
}

export function createChatService({ repo, access, board, live, people, system, command, skinOf }: ChatNeeds) {
  /** "/r 2d6+3 sword" is rolled, "/r effect:…" is done ("/gm": secretly); anything else is said as it is. */
  async function read(seat: Seat, text: string, secret: boolean, flat = false): Promise<Pick<ChatMessage, "kind" | "body" | "result" | "mentions" | "private">> {
    const asked = /^\/(r|roll|gm)(\s+|$)/i.exec(text);
    if (!asked) return { kind: "text", body: text, result: null, mentions: text.includes("@") ? mentionsIn(text, await people(seat.sessionId)) : [] };
    const hide = secret || asked[1]!.toLowerCase() === "gm";
    if (hide && !seesHidden(seat.role)) throw forbidden("Only the owner, an admin or the master can roll in secret");
    const rest = text.slice(asked[0].length), c = readCommand(rest), only = hide ? { private: true } : {};
    if (c) return { ...(await command(seat, c)), mentions: [], ...only };
    // (a saving throw no roll asked for, from the pop-up: a plain number is its result, as when one did)
    const { rolls } = await system(seat.sessionId), result = roll(readRoll(rolls, rest), flat && rolls.way === "total");
    return { kind: "roll", body: result.expression + (result.label ? ` ${result.label}` : ""), result, mentions: [], ...only };
  }

  // ---------------------------------------------------------------- attacks
  /** Criticals whose damage wasn't rolled yet, by table and person. */
  const criticals = new Map<string, Waiting[]>();
  const place = (seat: Seat) => `${seat.sessionId} ${personKey(seat.who)}`;
  const waitingOf = (seat: Seat) => (criticals.get(place(seat)) ?? []).filter(w => Date.now() - w.at < WAITS_MS);
  const keep = (seat: Seat, left: Waiting[]) => { if (left.length) criticals.set(place(seat), left); else criticals.delete(place(seat)); };
  async function postRolls(seat: Seat, rolls: [Roll, string][], nameOf: () => Promise<string>, hide = false) {
    const author = personKey(seat.who), name = (await nameOf()) || "Someone", only = hide ? { private: true } : {};
    for (const [result, said] of rolls) await board.post(seat.sessionId, { author, name, kind: "roll", body: `${result.expression} ${said}`.trim(), result: { ...result, label: said }, mentions: [], ...only });
  }
  /** Whether a roll to hit is a natural 1 or a critical, as the table's game has them (`shown`: its main dice). */
  function hitOf(hit: Roll, threat: number, { rolls, criticals: rules }: System) {
    const { way, count, die } = rolls, pool = way === "pool", kept = (p: DicePart) => p.rolls.filter(r => r.kept);
    const main = hit.parts.find((p): p is DicePart => p.kind === "dice" && p.sides === die && (pool || kept(p).length === count));
    if (!main) return null;
    const shown = main.subtotal, missed = !pool && rules.missOn1 && shown === worstOf(rolls);
    return { shown, missed, critical: !pool && !missed && hit.goal?.passed !== false && (way === "under" ? shown <= threat : shown >= threat) };
  }

  return {
    async history(sessionId: string, who: Identity): Promise<ChatMessage[]> {
      const role = await access.belongs(sessionId, who);
      const all = await repo.last(sessionId, HISTORY, seesHidden(role));
      return seesHidden(role) ? all : all.map(forPlayers);
    },

    async say(seat: Seat | null, { text: raw, secret, dice3d, flat }: { text?: unknown; secret?: unknown; dice3d?: unknown; flat?: unknown }, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      const text = String(raw ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim();
      if (!text) throw invalid("Write something first");
      if (text.length > LIMITS.chatText) throw invalid(`Keep messages under ${LIMITS.chatText} characters`);
      pace();
      const name = (await nameOf()) || "Someone";
      const said = await read(seat, text, secret === true, flat === true);
      const { color, skin: wantsSkin } = (dice3d ?? {}) as { color?: unknown; skin?: unknown };
      const skin = wantsSkin === true ? await skinOf(seat.who.userId) : null;
      const skinned = skin ? { skin } : {};
      const thrown = said.kind === "roll" && typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? { dice3d: { color, ...skinned } } : {};
      await board.post(seat.sessionId, { author: personKey(seat.who), name, ...said, ...thrown });
    },

    /** Takes a message (a roll too) off the table's chat, for everyone. Only those who run the table. */
    async remove(seat: Seat | null, { id }: { id?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      if (!canEraseChat(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const n = Number(id);
      if (!Number.isSafeInteger(n) || n <= 0) throw invalid("That message isn't there");
      if (await repo.remove(seat.sessionId, n)) live.toTable(seat.sessionId).emit("chat:removed", { id: n });
    },

    /** To hit. A critical, as the table's game has it, waits for its damage. */
    async attack(seat: Seat | null, raw: { label?: unknown; of?: unknown; hit?: unknown; threat?: unknown; times?: unknown }, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      const game = await system(seat.sessionId), { criticals: rules, rolls } = game;
      const label = attackLabel(raw.label), hit = roll(textOf(raw.hit));
      const onSheet = isD20(rolls) ? clampNumber(raw.threat, 2, 20, 20) : rules.threat;
      const { threat, times } = critOf(rules, { threat: onSheet, times: Math.round(clampNumber(raw.times, 1, 10, 2)) });
      const came = hitOf(hit, threat, game);
      if (hit.label || !came) throw invalid("That's not a roll to hit");
      const { shown, missed, critical } = came;
      const all: [Roll, string][] = [[hit, missed ? `${label} (natural ${shown}: a miss)` : !critical ? label : rules.confirm ? `${label} (a threat!)` : `${label} (critical!)`]];
      if (critical && rules.confirm) all.push([roll(textOf(raw.hit)), `${label} (to confirm)`]);
      pace();
      if (critical) keep(seat, [...waitingOf(seat), { label: attackLabel(raw.of || raw.label), effect: rules.effect, times, confirm: rules.confirm, at: Date.now() }]);
      await postRolls(seat, all, nameOf);
    },

    /** An attack's damage: more of it if a critical of that attack waits for it. */
    async damage(seat: Seat | null, raw: { label?: unknown; damage?: unknown }, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      const label = attackLabel(raw.label), hurt = textOf(raw.damage).trim(), normal = atLeast0(roll(hurt));
      if (normal.label || normal.goal) throw invalid("That's not damage");
      pace();
      const waiting = waitingOf(seat), c = waiting.find(w => w.label === label), all: [Roll, string][] = [];
      if (!c || c.confirm) all.push([normal, `${label} damage`]);
      if (c && !(c.confirm && c.effect === "none")) {
        const much = c.effect === "none" ? "critical" : `critical ×${c.times}`;
        all.push([atLeast0(criticalRoll(hurt, c)), c.confirm ? `${label} damage, if confirmed (${much})` : `${label} damage (${much})`]);
      }
      if (c) keep(seat, waiting.filter(w => w !== c));
      await postRolls(seat, all, nameOf);
    },

    /** Dice another program asked for (Beyond20: docs/outside-rolls.md), all at once: a critical among them reaches their damage. */
    async outside(seat: Seat | null, raw: { name?: unknown; title?: unknown; secret?: unknown; rolls?: unknown }, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      if (raw.secret === true && !seesHidden(seat.role)) throw forbidden("Only the owner, an admin or the master can roll in secret");
      const rows = (Array.isArray(raw.rolls) ? raw.rolls : []).filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !!textOf(r.dice).trim());
      if (!rows.length) throw invalid("There are no dice in that");
      if (rows.length > OUTSIDE_ROLLS) throw invalid(`Roll at most ${OUTSIDE_ROLLS} things at a time`);
      const game = await system(seat.sessionId), { criticals: rules } = game;
      const title = [nameLine(raw.name, 40), nameLine(raw.title, 50)].filter(Boolean).join(": ");
      const said = (row: Record<string, unknown>, more = "") => [title, nameLine(row.label, 40)].filter(Boolean).join(" · ") + (more ? ` (${more})` : "");
      const read = (row: Record<string, unknown>) => { const r = roll(textOf(row.dice), true); if (r.label) throw invalid("That's not a roll"); return r; };
      const own = rows.some(r => r.kind === "critical"), all: [Roll, string][] = [];
      let critical = false;
      for (const row of rows.filter(r => r.kind === "hit")) {
        const hit = read(row), came = hitOf(hit, clampNumber(row.threat, 2, 20, isD20(game.rolls) ? 20 : rules.threat), game);
        critical ||= !!came?.critical;
        all.push([hit, said(row, came?.missed ? `natural ${came.shown}: a miss` : came?.critical ? "critical!" : "")]);
      }
      for (const row of rows.filter(r => r.kind !== "hit")) {
        if (row.kind === "critical") { const r = read(row); if (critical) all.push([atLeast0(r), said(row, "critical")]); continue; }
        const normal = read(row), hurts = row.kind === "damage";
        const more = hurts && critical && !own && rules.effect !== "none";
        all.push(more ? [atLeast0(criticalRoll(textOf(row.dice).trim(), rules, true)), said(row, `critical ×${rules.times}`)] : [hurts ? atLeast0(normal) : normal, said(row)]);
      }
      pace();
      await postRolls(seat, all, nameOf, raw.secret === true);
    },
  };
}
export type ChatService = ReturnType<typeof createChatService>;
