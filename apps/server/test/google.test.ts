// Logging in with Google: new people, known ones, and accounts that already have that email.
import { describe, expect, it } from "vitest";
import { codeFor } from "./support/fakeGoogle";
import { PASSWORD, Person, address, query, unique, useServer, user } from "./support/server";

useServer();

/** Follows no redirects; keeps cookies. */
async function go(p: Person, path: string) {
  const r = await fetch(address() + path, { redirect: "manual", headers: { Cookie: [...p.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
  for (const c of r.headers.getSetCookie()) {
    const pair = c.split(";")[0]!, i = pair.indexOf("=");
    if (pair.slice(i + 1)) p.cookies.set(pair.slice(0, i), pair.slice(i + 1)); else p.cookies.delete(pair.slice(0, i));
  }
  return { status: r.status, to: new URL(r.headers.get("location") ?? "http://none.test"), cookies: r.headers.getSetCookie().join("\n") };
}
const gid = () => unique("g");
/** There and back; returns where they end up. */
async function visit(p: Person, code: string | null, query = "", change: { state?: string } = {}) {
  const start = await go(p, `/api/google/start${query}`), state = change.state ?? start.to.searchParams.get("state")!;
  const back = await go(p, `/api/google/callback?${new URLSearchParams({ state, ...(code === null ? { error: "access_denied" } : { code }) })}`);
  return { start, back, page: back.to.pathname, google: back.to.searchParams.get("google"), next: back.to.searchParams.get("next"), state };
}
const me = async (p: Person) => (await p.http("GET", "/api/me")).body;

describe("someone new", () => {
  it("chooses a name, has an account without a password, and is known the next time", async () => {
    const p = new Person(), id = gid(), email = `${id}@example.test`, code = codeFor({ id, email, name: "Gina <b>" });
    const v = await visit(p, code, "?next=%2Fsession.html%3Fid%3Dx");
    expect(v.start.to.hostname).toBe("accounts.google.test");
    expect(v.start.cookies).toMatch(/vtt_google=.*Path=\/api\/google;.*HttpOnly.*SameSite=Lax/i);
    expect([v.page, v.google, v.next]).toEqual(["/login.html", "new", "/session.html?id=x"]);
    expect((await p.http("GET", "/api/me")).status).toBe(401);
    expect((await p.http("GET", "/api/google/pending")).body).toEqual({ page: "new", email, name: "", password: false });
    const taken = await user("taken");
    for (const bad of ["", "x", "<b>x</b>", taken.name, 7, null])
      expect((await p.http("POST", "/api/google/join", { displayName: bad })).status).toBe(400);
    const name = unique("Gina");
    expect((await p.http("POST", "/api/google/join", { displayName: name })).status).toBe(200);
    expect(await me(p)).toMatchObject({ displayName: name, email });
    const [row] = await query("SELECT google_id, password FROM users WHERE email = ?", [email]);
    expect(row).toMatchObject({ google_id: id, password: null });
    expect((await p.http("POST", "/api/google/join", { displayName: unique("again") })).status).toBe(410);

    const again = new Person(), w = await visit(again, code, "?remember=1");
    expect([w.page, w.google]).toEqual(["/login.html", "in"]);
    expect(w.back.cookies).toMatch(/vtt_auth=.*Max-Age=2592000/);
    expect(await me(again)).toMatchObject({ displayName: name });
    // also after their email at Google changed
    const moved = new Person();
    expect((await visit(moved, codeFor({ id, email: `new-${email}` }))).google).toBe("in");
    // no way in with a password there isn't
    for (const password of ["", "null", PASSWORD]) expect((await new Person().http("POST", "/api/login", { email, password })).status).toBe(401);
    for (const currentPassword of ["", "null", null]) expect((await p.http("POST", "/api/change-password", { newPassword: "another one 1", currentPassword })).status).toBe(403);
    expect((await p.http("POST", "/api/google/disconnect")).status).toBe(400);
    expect((await p.http("GET", "/api/google/status")).body).toEqual({ available: true, connected: true, password: false });
  });

  it("isn't let in with an email Google didn't check", async () => {
    const p = new Person(), id = gid();
    expect((await visit(p, codeFor({ id, email: `${id}@example.test`, verified: false }))).google).toBe("unverified");
    expect((await p.http("POST", "/api/google/join", { displayName: unique("no") })).status).toBe(410);
  });
});

describe("someone whose email has an account", () => {
  it("gives its password once; nobody gets in without", async () => {
    const owner = await user("owner"), id = gid(), code = codeFor({ id, email: owner.email.toUpperCase().toLowerCase() });
    const p = new Person();
    expect((await visit(p, code)).google).toBe("link");
    expect((await p.http("GET", "/api/google/pending")).body.page).toBe("link");
    expect((await p.http("POST", "/api/google/join", { displayName: unique("thief") })).status).toBe(400);
    for (const password of ["", "wrong one 12", null]) expect((await p.http("POST", "/api/google/link", { password })).status).toBe(403);
    expect((await p.http("GET", "/api/me")).status).toBe(401);
    expect((await p.http("POST", "/api/google/link", { password: PASSWORD })).status).toBe(200);
    expect((await me(p)).id).toBe(owner.id);
    expect((await visit(new Person(), code)).google).toBe("in");
    // another Google account with the same email doesn't take it over
    const other = new Person();
    await visit(other, codeFor({ id: gid(), email: owner.email }));
    expect((await other.http("POST", "/api/google/link", { password: PASSWORD })).status).toBe(400);
  });

  it("has only a few tries", async () => {
    const owner = await user("owner"), p = new Person();
    await visit(p, codeFor({ id: gid(), email: owner.email }));
    const tries: number[] = [];
    for (let i = 0; i < 6; i++) tries.push((await p.http("POST", "/api/google/link", { password: `wrong one ${i}` })).status);
    expect(tries).toEqual([403, 403, 403, 403, 403, 429]);
    expect((await p.http("POST", "/api/google/link", { password: PASSWORD })).status).toBe(410);
  });
});

describe("an answer from Google", () => {
  it("only counts for the attempt it belongs to, in the browser that began it, once", async () => {
    const id = gid(), code = codeFor({ id, email: `${id}@example.test` });
    expect((await visit(new Person(), code, "", { state: "made up" })).google).toBe("failed");
    const p = new Person(), v = await visit(p, code);
    expect(v.google).toBe("new");
    const twice = await go(p, `/api/google/callback?${new URLSearchParams({ state: v.state, code })}`);
    expect(twice.to.searchParams.get("google")).toBe("failed");
    const start = await go(new Person(), "/api/google/start"), elsewhere = new Person();
    const r = await go(elsewhere, `/api/google/callback?${new URLSearchParams({ state: start.to.searchParams.get("state")!, code })}`);
    expect(r.to.searchParams.get("google")).toBe("failed");
  });
  it("may be a no, or broken", async () => {
    expect((await visit(new Person(), null)).google).toBe("denied");
    expect((await visit(new Person(), "broken")).google).toBe("failed");
  });
});

describe("connecting from the profile", () => {
  it("needs a login, works with any email, and can be taken back", async () => {
    expect((await go(new Person(), "/api/google/start?connect=1")).to.pathname).toBe("/login.html");
    const a = await user("a"), id = gid(), code = codeFor({ id, email: `${id}@example.test`, verified: false });
    const v = await visit(a, code, "?connect=1");
    expect([v.page, v.google]).toEqual(["/profile.html", "connected"]);
    expect((await a.http("GET", "/api/google/status")).body).toEqual({ available: true, connected: true, password: true });
    const b = await user("b");
    expect((await visit(b, code, "?connect=1")).google).toBe("taken");
    // begun as one person, finished as another
    const start = await go(a, "/api/google/start?connect=1");
    a.cookies.set("vtt_auth", b.cookies.get("vtt_auth")!);
    const r = await go(a, `/api/google/callback?${new URLSearchParams({ state: start.to.searchParams.get("state")!, code: codeFor({ id: gid(), email: "x@example.test" }) })}`);
    expect(r.to.searchParams.get("google")).toBe("failed");
    const a2 = new Person();
    expect((await visit(a2, code)).google).toBe("in");
    expect((await a2.http("POST", "/api/google/disconnect")).status).toBe(200);
    expect((await visit(new Person(), code)).google).toBe("unverified");
  });
});
