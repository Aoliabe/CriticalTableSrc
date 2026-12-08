// Accounts and logins.
import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import { Person, PASSWORD, guest, pause, query, table, unique, until, useServer, user } from "./support/server";

useServer();

const account = () => {
  const displayName = unique("name");
  return { email: `${displayName}@example.test`, password: PASSWORD, displayName, terms: true };
};
const register = (body: object) => new Person().http("POST", "/api/register", body);

describe("register", () => {
  it("creates an account and never stores the password itself", async () => {
    const a = account();
    const r = await register(a);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ user_id: expect.any(Number), email: a.email, display_name: a.displayName });
    const [row] = await query("SELECT password FROM users WHERE user_id = ?", [r.body.user_id]);
    expect(row.password).toMatch(/^\$2[aby]\$/);
  });

  it("logs the new account in; a refused sign-up logs nobody in", async () => {
    const a = account();
    const p = new Person();
    const r = await p.http("POST", "/api/register", a);
    expect(r.headers.getSetCookie().join()).toMatch(/vtt_auth=.*HttpOnly/i);
    expect((await p.http("GET", "/api/me")).body).toMatchObject({ id: r.body.user_id, displayName: a.displayName });
    expect((await register(a)).headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["a bad email",{ email: "nope" }, /valid email/],
    ["a short password", { password: "1234567" }, /8 to 72/],
    ["a password bcrypt would cut", { password: "x".repeat(73) }, /8 to 72/],
    ["no agreement to the terms", { terms: false }, /terms of service/],
    ["a one-letter name", { displayName: "A" }, /2 to 30/],
    ["HTML in the name", { displayName: "<b>Bob</b>" }, /no < or >/],
  ])("refuses %s", async (_what, change, message) => {
    const r = await register({ ...account(), ...change });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(message);
  });

  it("refuses a name or an email that's taken (emails in any case)", async () => {
    const a = account();
    await register(a);
    expect((await register({ ...account(), displayName: a.displayName })).body.error).toMatch(/name already in use/i);
    expect((await register({ ...account(), email: a.email.toUpperCase() })).body.error).toMatch(/email already in use/i);
  });
});

describe("login", () => {
  it("sets a cookie scripts can't read, and /me knows who you are", async () => {
    const a = account();
    await register(a);
    const p = new Person();
    const r = await p.http("POST", "/api/login", a);
    expect(r.status).toBe(200);
    const cookie = r.headers.getSetCookie().find(c => c.startsWith("vtt_auth="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Max-Age/i);          // ends with the browser session
    expect((await p.http("GET", "/api/me")).body).toMatchObject({ id: r.body.id, displayName: a.displayName, email: a.email });
  });

  it("keeps you signed in for 30 days when asked", async () => {
    const a = account();
    await register(a);
    const r = await new Person().http("POST", "/api/login", { ...a, remember: true });
    expect(r.headers.getSetCookie().join()).toMatch(/Max-Age=2592000/);
  });

  it("answers the same for a wrong password and an unknown email", async () => {
    const a = account();
    await register(a);
    const wrong = await new Person().http("POST", "/api/login", { ...a, password: "wrong password" });
    const unknown = await new Person().http("POST", "/api/login", { ...a, email: "nobody@example.test" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("logs out", async () => {
    const p = await user();
    await p.http("POST", "/api/logout");
    expect((await p.http("GET", "/api/me")).status).toBe(401);
  });
});

describe("changing your name", () => {
  const rename = (p: Person, displayName: unknown) => p.http("POST", "/api/update-profile", { displayName });
  const nameOf = async (p: Person) => (await p.http("GET", "/api/me")).body.displayName;

  it("works, without the spaces around it", async () => {
    const p = await user();
    const name = unique("new");
    expect((await rename(p, `  ${name}  `)).status).toBe(200);
    expect(await nameOf(p)).toBe(name);
  });

  it.each([
    ["HTML", "<img src=x onerror=alert(1)>"],
    ["one letter", "A"],
    ["only spaces", "    "],
    ["too long", "x".repeat(31)],
    ["control characters", "Bob\u0007by"],
    ["something that isn't text", { toString: "x" }],
  ])("follows the same rules as signing up: %s is refused", async (_what, name) => {
    const p = await user();
    const r = await rename(p, name);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/2 to 30/);
    expect(await nameOf(p)).toBe(p.name);
  });

  it("can't take someone else's name, even with spaces around it", async () => {
    const p = await user(), other = await user();
    expect((await rename(p, ` ${other.name} `)).body.error).toMatch(/already in use/);
    expect(await nameOf(p)).toBe(p.name);
  });

  it("a refused name changes nothing else either", async () => {
    const p = await user();
    const email = `${unique("mail")}@example.test`;
    const r = await p.http("POST", "/api/update-profile", { displayName: "<b>", email, currentPassword: PASSWORD });
    expect(r.status).toBe(400);
    expect((await p.http("GET", "/api/me")).body).toMatchObject({ displayName: p.name, email: p.email });
  });
});

describe("changing your email", () => {
  const update = (p: Person, body: object) => p.http("POST", "/api/update-profile", body);
  const login = async (email: string, password: string) => (await new Person().http("POST", "/api/login", { email, password })).status;

  it("needs the current password", async () => {
    const p = await user();
    for (const currentPassword of [undefined, "", "wrong", { a: 1 }])
      expect((await update(p, { email: `${unique("mail")}@example.test`, currentPassword })).status).toBe(403);
    expect(await login(p.email, PASSWORD)).toBe(200);
  });

  it("works with it", async () => {
    const p = await user();
    const email = `${unique("mail")}@example.test`;
    expect((await update(p, { email, password: "not here 2", currentPassword: PASSWORD })).status).toBe(200);
    expect([await login(p.email, PASSWORD), await login(email, PASSWORD), await login(email, "not here 2")]).toEqual([401, 200, 401]);
    expect((await p.http("GET", "/api/me")).body).toMatchObject({ email, hasPassword: true });                 // still logged in
  });

  it("refuses someone else's email, and changes nothing else then", async () => {
    const p = await user(), other = await user();
    const r = await update(p, { displayName: unique("new"), email: other.email, currentPassword: PASSWORD });
    expect(r).toMatchObject({ status: 400, body: { error: "Email already in use" } });
    expect((await p.http("GET", "/api/me")).body).toMatchObject({ displayName: p.name, email: p.email });
  });

  it("follows the same rules as signing up", async () => {
    const p = await user();
    expect((await update(p, { email: "nope", currentPassword: PASSWORD })).body.error).toMatch(/valid email/);
  });
});

describe("changing your password", () => {
  const change = (p: Person, currentPassword: unknown, newPassword: unknown) => p.http("POST", "/api/change-password", { currentPassword, newPassword });
  const login = (p: Person, password: string) => new Person().http("POST", "/api/login", { email: p.email, password });
  const me = async (p: Person) => (await p.http("GET", "/api/me")).status;
  const elsewhere = async (p: Person) => {
    const other = new Person();
    await other.http("POST", "/api/login", { email: p.email, password: PASSWORD, remember: true });
    return other.connect();
  };

  it("needs the current one, and one that will do", async () => {
    const p = await user();
    for (const bad of [undefined, "", "wrong", { a: 1 }]) expect((await change(p, bad, "another one 2")).status).toBe(403);
    expect((await change(p, PASSWORD, "short")).body.error).toMatch(/8 to 72/);
    expect((await change(p, PASSWORD, undefined)).status).toBe(400);
    expect((await change(p, PASSWORD, PASSWORD)).body.error).toMatch(/you have now/);
    expect((await new Person().http("POST", "/api/change-password", { currentPassword: PASSWORD, newPassword: "another one 2" })).status).toBe(401);
    expect([(await login(p, PASSWORD)).status, await me(p)]).toEqual([200, 200]);
  });

  it("ends every login of that account, and nobody else's", async () => {
    const p = await user(), tablet = await elsewhere(p), other = await user(), t = await table(p), out = [p.next("login:ended"), tablet.next("login:ended")];
    await p.enter(t);
    const old = new Map(p.cookies);
    expect((await change(p, PASSWORD, "another one 2")).status).toBe(200);
    await Promise.all(out);
    await until(() => !p.socket.connected && !tablet.socket.connected, "both cut off");
    expect(p.cookies.has("vtt_auth")).toBe(false);
    p.cookies = old;                                             // a copy of the old login
    expect([await me(p), await me(tablet), await me(other)]).toEqual([401, 401, 200]);
    expect((await tablet.http("GET", `/api/session-access/${t}`)).body.loggedIn).toBe(false);
    await p.connect();
    p.socket.emit("room:join", { session_id: t });
    await pause();
    expect(p.isIn(t)).toBe(false);
    expect(other.socket.connected).toBe(true);
    expect([(await login(p, PASSWORD)).status, (await login(p, "another one 2")).status]).toEqual([401, 200]);

    const again = new Person();
    await again.http("POST", "/api/login", { email: p.email, password: "another one 2" });
    expect(await me(again)).toBe(200);
    const [row] = await query("SELECT logins_ended AS n FROM users WHERE user_id = ?", [p.id]);
    expect(row.n).toBe(1);
  });
});

describe("a forgotten password", () => {
  /** Asks for a reset and reads the link (without a mail server it's shown in the server's window). */
  async function token(email: string) {
    const log = vi.spyOn(console, "log");
    try {
      const r = await new Person().http("POST", "/api/forgot-password", { email });
      expect(r.status).toBe(200);
      await pause();
      const shown = log.mock.calls.map(c => String(c[0])).find(l => l.includes("reset.html#token=") && l.includes(email));
      return shown?.split("token=")[1];
    } finally { log.mockRestore(); }
  }
  const reset = async (t: unknown, newPassword: unknown) =>
    (await new Person().http("POST", "/api/reset-password", { token: t, newPassword })).status;
  const login = async (p: Person, password: string) => (await new Person().http("POST", "/api/login", { email: p.email, password })).status;

  it("can be replaced through the link, once", async () => {
    const p = await user();
    const t = await token(p.email);
    expect(await reset(t, "short")).toBe(400);              // doesn't use up the link
    expect((await p.http("GET", "/api/me")).status).toBe(200);
    expect(await reset(t, "brand new 3")).toBe(200);
    expect((await p.http("GET", "/api/me")).status).toBe(401);           // logged out everywhere
    expect([await login(p, PASSWORD), await login(p, "brand new 3")]).toEqual([401, 200]);
    expect(await reset(t, "brand new 4")).toBe(400);
    expect(await login(p, "brand new 3")).toBe(200);
  });

  it("a new link turns the old one off, and links run out", async () => {
    const p = await user();
    const first = await token(p.email), second = await token(p.email);
    expect(await reset(first, "brand new 3")).toBe(400);
    await query("UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?", [p.id]);
    expect(await reset(second, "brand new 3")).toBe(400);
    expect(await login(p, PASSWORD)).toBe(200);
  });

  it("gives nothing away, and takes no nonsense", async () => {
    expect(await token("nobody@example.test")).toBeUndefined();
    for (const t of [undefined, "", "x", { a: 1 }]) expect(await reset(t, "brand new 3")).toBe(400);
  });
});

describe("who counts as logged in", () => {
  it.each([
    ["no cookie", ""],
    ["nonsense", "not-a-token"],
    ["a token signed with another secret", jwt.sign({ sub: "1" }, "someone else's secret")],
    ["an expired token", jwt.sign({ sub: "1" }, "only-for-tests", { expiresIn: -10 })],
  ])("not: %s", async (_what, token) => {
    const p = new Person();
    if (token) p.cookies.set("vtt_auth", token);
    expect((await p.http("GET", "/api/me")).status).toBe(401);
  });

  it("not: a guest, even with their token in the login cookie", async () => {
    const owner = await user();
    const g = await guest(owner, await table(owner));
    expect((await g.http("GET", "/api/me")).status).toBe(401);
    g.cookies.set("vtt_auth", g.cookies.get("vtt_guest")!);
    expect((await g.http("GET", "/api/me")).status).toBe(401);
  });
});

describe("sockets", () => {
  it("a stranger's events are ignored", async () => {
    const p = await new Person().connect();
    const answers = [p.listen("session:create:success"), p.listen("session:list:success")];
    const name = unique("sneaky");
    p.socket.emit("session:create", { name });
    p.socket.emit("session:list", { page: 1 });
    await pause();
    expect(answers.flat()).toEqual([]);
    expect(await query("SELECT 1 FROM sessions WHERE name = ?", [name])).toEqual([]);
  });

  it("a guest can't do what needs an account", async () => {
    const owner = await user();
    const g = await guest(owner, await table(owner));
    const name = unique("guesty");
    g.socket.emit("session:create", { name });
    await pause();
    expect(await query("SELECT 1 FROM sessions WHERE name = ?", [name])).toEqual([]);
  });
});

describe("support", () => {
  it("sends a message from someone logged in, and refuses empty or too many", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const p = await user();
    expect((await new Person().http("POST", "/api/support", { text: "hi" })).status).toBe(401);
    expect((await p.http("POST", "/api/support", { topic: "Bug", text: "  " })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await p.http("POST", "/api/support", { topic: "Bug", text: `broken ${i}` })).status).toBe(200);
    expect(log.mock.calls.some(c => String(c[0]).includes("Support request") && String(c[0]).includes(p.email))).toBe(true);
    expect((await p.http("POST", "/api/support", { text: "one more" })).status).toBe(400);
    log.mockRestore();
  });
});
