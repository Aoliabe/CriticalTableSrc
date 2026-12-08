// server.ts — starts the real backend on a free port and gives tests people to act as.
// Tests go through HTTP and sockets only, like a browser, so they keep working while the inside is refactored.
import type { AddressInfo } from "net";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll } from "vitest";
import { pool } from "../../src/core/db";
import { ensureSchema } from "../../src/schema";
import { createServerApp } from "../../src/app";
import { fakeDiscord, fakeWebhooks } from "./fakeDiscord";
import { fakeGoogle } from "./fakeGoogle";
import { fakeCyberTip, fakeMailer } from "./fakeMail";
import { TEST_DB } from "./mysql";

let server: ReturnType<typeof createServerApp>;
let url = "";
const open: Socket[] = [];

/** Call at the top of a test file. */
export function useServer() {
  beforeAll(async () => {
    const [rows]: any = await pool.query("SELECT DATABASE() AS db");
    if (rows[0].db !== TEST_DB) throw new Error(`Refusing to run tests on database "${rows[0].db}"`);
    await ensureSchema();
    server = createServerApp({ google: fakeGoogle, discord: fakeDiscord, webhooks: fakeWebhooks, mailer: fakeMailer, cybertip: fakeCyberTip });
    await server.loadLogins();
    await new Promise<void>(ok => server.httpServer.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    open.splice(0).forEach(s => s.disconnect());
    await server.io.close();
    await pool.end();
  });
}

export const query = async (sql: string, args: unknown[] = []) => (await pool.query(sql, args as any[]))[0] as any;

let counter = 0;
export const unique = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const pause = (ms = 250) => new Promise(r => setTimeout(r, ms));

/** Waits for something to become true (for server handlers that send no answer). */
export async function until(check: () => unknown, what: string, ms = 5000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${what}`);
    await pause(15);
  }
}

type Reply = { status: number; body: any; headers: Headers };
type Ack = { ok: boolean; error?: string };

/** A browser: keeps its cookies, makes requests, opens a socket. */
export class Person {
  cookies = new Map<string, string>();
  id = 0;
  name = "";
  email = "";
  socket!: Socket;

  private cookieHeader() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); }

  async http(method: string, path: string, body?: unknown): Promise<Reply> {
    const r = await fetch(url + path, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), Cookie: this.cookieHeader() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of r.headers.getSetCookie()) {
      const pair = c.split(";")[0]!;
      const i = pair.indexOf("=");
      const [k, v] = [pair.slice(0, i), pair.slice(i + 1)];
      if (v) this.cookies.set(k, v); else this.cookies.delete(k);
    }
    const text = await r.text();
    let parsed: unknown = text;
    try { parsed = JSON.parse(text); } catch { /* plain text */ }
    return { status: r.status, body: parsed, headers: r.headers };
  }

  /** Opens the socket with the current cookies. */
  async connect() {
    this.socket = connect(url, {
      extraHeaders: { Cookie: this.cookieHeader() }, transports: ["websocket"], forceNew: true, reconnection: false,
    });
    open.push(this.socket);
    await new Promise<void>((ok, no) => { this.socket.once("connect", () => ok()); this.socket.once("connect_error", no); });
    return this;
  }

  /** Sends an event and waits for its reply event. */
  async ask(event: string, data: unknown, reply: string): Promise<any> {
    const answer = this.next(reply);
    this.socket.emit(event, data);
    return answer;
  }

  /** Sends an event that answers with either `${event}:success` or `${event}:error`. */
  async attempt(event: string, data: unknown, replies = event): Promise<Ack> {
    const ok = this.next(`${replies}:success`).then(() => ({ ok: true }));
    const no = this.next(`${replies}:error`).then(d => ({ ok: false, error: d?.message as string }));
    const loser = (p: Promise<unknown>) => { p.catch(() => {}); };
    loser(ok); loser(no);
    this.socket.emit(event, data);
    const r = await Promise.race([ok, no]);
    this.socket.off(`${replies}:${r.ok ? "error" : "success"}`);
    return r;
  }

  /** Sends an event that answers through its callback. */
  ack(event: string, data: unknown): Promise<Ack> {
    return this.socket.timeout(5000).emitWithAck(event, data);
  }

  /** The next time this event arrives. Start waiting before causing it. */
  next(event: string, ms = 5000): Promise<any> {
    return new Promise((ok, no) => {
      const h = (d: any) => { clearTimeout(t); ok(d); };
      const t = setTimeout(() => { this.socket.off(event, h); no(new Error(`${this.name}: no ${event} in ${ms} ms`)); }, ms);
      this.socket.once(event, h);
    });
  }

  /** Collects an event's arrivals, to check that something is NOT sent. */
  listen(event: string) {
    const seen: any[] = [];
    this.socket.on(event, d => seen.push(d));
    return seen;
  }

  /** Enters a table's room and waits until the server has done it. */
  async enter(sessionId: string) {
    this.socket.emit("room:join", { session_id: sessionId });
    await until(() => this.isIn(sessionId) && this.liveRole(), `${this.name} in the room`);
    return this;
  }
  /** True while this person's open socket receives the table's events. */
  isIn(sessionId: string) { return !!server.io.sockets.adapter.rooms.get(`session:${sessionId}`)?.has(this.socket.id!); }
  /** The role the server is using right now for this person's open socket. */
  liveRole() { return server.io.sockets.sockets.get(this.socket.id!)?.data.role as string | undefined; }

  async access(sessionId: string) { return (await this.http("GET", `/api/session-access/${sessionId}`)).body; }
}

export const PASSWORD = "correct horse 1";

/** A registered, logged-in person with an open socket. */
export async function user(prefix = "user"): Promise<Person> {
  const p = new Person();
  p.name = unique(prefix);
  p.email = `${p.name}@example.test`.toLowerCase();
  const reg = await p.http("POST", "/api/register", { email: p.email, password: PASSWORD, displayName: p.name, terms: true });
  if (reg.status !== 200) throw new Error("register failed: " + JSON.stringify(reg.body));
  const login = await p.http("POST", "/api/login", { email: p.email, password: PASSWORD });
  if (login.status !== 200) throw new Error("login failed: " + JSON.stringify(login.body));
  p.id = login.body.id;
  return p.connect();
}

/** A new table owned by `owner`. */
export async function table(owner: Person): Promise<string> {
  return (await owner.ask("session:create", { name: "Test table" }, "session:create:success")).session_id;
}

/** Invites by display name; the invited person accepts. */
export async function invite(owner: Person, p: Person, sessionId: string, role: string) {
  const r = await owner.attempt("session:invite", { session_id: sessionId, display_name: p.name, role });
  if (!r.ok) throw new Error("invite failed: " + r.error);
  await p.ask("session:answerInvite", { session_id: sessionId, reply: "accept" }, "session:answerInvite:success");
}

/** A new person who belongs to the table with that role. */
export async function member(owner: Person, sessionId: string, role: string): Promise<Person> {
  const p = await user(role);
  // invitations only go up to master; admins are promoted by the owner
  await invite(owner, p, sessionId, role === "admin" ? "player" : role);
  if (role === "admin") {
    const r = await owner.attempt("session:changeRole", { session_id: sessionId, user_id: p.id, role });
    if (!r.ok) throw new Error("promotion failed: " + r.error);
  }
  return p;
}

/** A guest who joined through a new invite link. */
export async function guest(owner: Person, sessionId: string, role = "player", name = "Gina"): Promise<Person> {
  const { token } = await owner.ask("invite:create", { session_id: sessionId, role, days: 7 }, "invite:created");
  const g = new Person();
  g.name = name;
  const r = await g.http("POST", `/api/session-access/${sessionId}/join-by-link`, { token, name });
  if (r.status !== 200) throw new Error("guest join failed: " + JSON.stringify(r.body));
  return g.connect();
}

/** A new row in someone's library. */
export async function libraryItem(p: Person, type: "image" | "video" | "pdf" | "json" = "image", title = "File"): Promise<number> {
  const r = await query(
    `INSERT INTO user_assets (user_id, provider, link, file_type, title, is_user_token, file_extension)
     VALUES (?, 'link', ?, ?, ?, 0, 'png')`,
    [p.id, `https://example.test/${unique("f")}`, type, title]);
  return r.insertId;
}

/** Two people become friends. */
export async function befriend(a: Person, b: Person) {
  await a.http("POST", "/api/friends/request-by-name", { friendName: b.name });
  const r = await b.http("POST", "/api/friends/respond", { requests: [{ fromId: a.id, accept: true }] });
  if (r.status !== 200) throw new Error("befriend failed: " + JSON.stringify(r.body));
}

/** The test server's address. */
export const address = () => url;

/** Writes the tables' scenes to the database now, instead of a moment later. */
export const flushScenes = () => server.flush();
