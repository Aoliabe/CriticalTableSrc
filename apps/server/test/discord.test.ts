// Discord: logging in with it, and the channel of a table.
import { describe, expect, it } from "vitest";
import { plain, rolled } from "../src/features/discord/messages";
import { createWebhooks } from "../src/features/discord/webhooks";
import { fakeHooks, type Kept } from "./support/fakeDiscord";
import { codeFor } from "./support/fakeGoogle";
import { PASSWORD, Person, address, guest, libraryItem, member, pause, query, table, unique, until, useServer, user } from "./support/server";

useServer();

/** Follows no redirects; keeps cookies. */
async function go(p: Person, path: string) {
  const r = await fetch(address() + path, { redirect: "manual", headers: { Cookie: [...p.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
  for (const c of r.headers.getSetCookie()) {
    const pair = c.split(";")[0]!, i = pair.indexOf("=");
    if (pair.slice(i + 1)) p.cookies.set(pair.slice(0, i), pair.slice(i + 1)); else p.cookies.delete(pair.slice(0, i));
  }
  return { status: r.status, text: r.headers.get("location") ? "" : await r.text(), to: new URL(r.headers.get("location") ?? "http://none.test") };
}
async function visit(p: Person, way: "google" | "discord", code: string, query = "") {
  const start = await go(p, `/api/${way}/start${query}`);
  const back = await go(p, `/api/${way}/callback?${new URLSearchParams({ state: start.to.searchParams.get("state")!, code })}`);
  return back.to.searchParams.get(way);
}

describe("logging in", () => {
  it("works like Google's, beside it", async () => {
    const id = unique("d"), email = `${id}@example.test`, code = codeFor({ id, email, name: "Dora" }), p = new Person();
    expect((await p.http("GET", "/api/discord/available")).body).toEqual({ available: true });
    expect(await visit(p, "discord", code)).toBe("new");
    expect((await p.http("GET", "/api/discord/pending")).body).toEqual({ page: "new", email, name: "Dora", password: false });
    expect((await p.http("POST", "/api/google/join", { displayName: unique("no") })).status).toBe(410);       // each its own
    expect((await p.http("POST", "/api/discord/join", { displayName: unique("Dora") })).status).toBe(200);
    const [row] = await query("SELECT discord_id, google_id, password FROM users WHERE email = ?", [email]);
    expect(row).toMatchObject({ discord_id: id, google_id: null, password: null });
    expect(await visit(new Person(), "discord", code)).toBe("in");
    // the same number at Google is someone else
    expect(await visit(new Person(), "google", codeFor({ id, email: `x${email}` }))).toBe("new");

    // same email: Google can't come in without a password, and there's none
    const g = new Person(), gid = unique("g");
    expect(await visit(g, "google", codeFor({ id: gid, email }))).toBe("link");
    expect((await g.http("GET", "/api/google/pending")).body).toMatchObject({ page: "link", password: false });
    expect((await g.http("POST", "/api/google/link", { password: "" })).status).toBe(403);
    // …but the one who's logged in connects it, and may then leave Discord
    expect((await p.http("POST", "/api/discord/disconnect")).status).toBe(400);
    expect(await visit(p, "google", codeFor({ id: gid, email }), "?connect=1")).toBe("connected");
    expect((await p.http("POST", "/api/discord/disconnect")).status).toBe(200);
    expect((await p.http("POST", "/api/google/disconnect")).status).toBe(400);
  });
  it("needs the password of an account with that email, and an email Discord checked", async () => {
    const a = await user("ann"), id = unique("d"), p = new Person();
    expect(await visit(p, "discord", codeFor({ id, email: a.email }))).toBe("link");
    expect((await p.http("POST", "/api/discord/link", { password: "not this 1" })).status).toBe(403);
    expect((await p.http("POST", "/api/discord/link", { password: PASSWORD })).status).toBe(200);
    expect(await visit(new Person(), "discord", codeFor({ id: unique("d"), email: `${id}@example.test`, verified: false }))).toBe("unverified");
    expect(await visit(new Person(), "discord", codeFor({ id: unique("d"), email: "" }))).toBe("unverified");
  });
});

// ------------------------------------------------------------------ the channel
let next = 5000;
async function connect(p: Person, t: string, channel = String(next++), who = p) {
  const start = await go(p, `/api/discord-channel/${t}/start`);
  if (start.status !== 302) return { status: start.status, channel, text: "" };
  const back = await go(who, `/api/discord-channel/callback?${new URLSearchParams({ state: start.to.searchParams.get("state")!, code: channel })}`);
  return { status: back.status, channel, text: back.text };
}
const status = (p: Person, t: string) => p.http("GET", `/api/discord-channel/${t}`);
const posts = (channel: string): Kept["post"][] => fakeHooks.posts.filter(k => k.channel === channel).map(k => k.post);
const arrive = async (channel: string, n: number) => { await until(() => posts(channel).length >= n, `${n} posts`); return posts(channel); };
const inAWeek = () => new Date(Math.floor(Date.now() / 60_000) * 60_000 + 7 * 86_400_000);
/** As the page sends it: in local time. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

describe("connecting a channel", () => {
  it("is for the owner and the admins; the token never leaves the server", async () => {
    const gm = await user("gm"), t = await table(gm), admin = await member(gm, t, "admin"), master = await member(gm, t, "master"), player = await member(gm, t, "player"), g = await guest(gm, t);
    for (const p of [master, player, await user("stranger")]) {
      expect((await status(p, t)).status).toBe(403);
      expect((await connect(p, t)).status).toBe(403);
      expect((await p.http("PATCH", `/api/discord-channel/${t}`, { rolls: true })).status).toBe(403);
      expect((await p.http("DELETE", `/api/discord-channel/${t}`)).status).toBe(403);
      expect((await p.http("POST", `/api/discord-channel/${t}/link`, { token: "x" })).status).toBe(403);
    }
    for (const p of [g, new Person()]) expect((await status(p, t)).status).toBe(401);
    expect((await status(gm, t)).body).toEqual({ available: true, channel: null, settings: { schedule: true, handouts: false, rolls: false, chat: false } });
    expect((await gm.http("PATCH", `/api/discord-channel/${t}`, { rolls: true })).status).toBe(410);

    await gm.enter(t);
    await player.enter(t);
    const heard = gm.next("discord:changed"), unheard = player.listen("discord:changed");
    const { text, channel } = await connect(admin, t);
    expect(text).toContain("The channel is connected");
    await heard;
    const s = await status(gm, t);
    expect(s.body.channel).toBe(`https://discord.com/channels/77/${channel}`);
    expect(JSON.stringify(s.body)).not.toContain("secret");
    expect((await gm.http("PATCH", `/api/discord-channel/${t}`, { rolls: true, schedule: "no", other: 1 })).status).toBe(200);
    expect((await status(admin, t)).body.settings).toEqual({ schedule: true, handouts: false, rolls: true, chat: false });
    expect(unheard).toEqual([]);

    // another one takes its place, with the same choices; the old one is deleted in Discord
    const [{ webhook_id }] = await query("SELECT webhook_id FROM session_discord WHERE session_id = ?", [t]);
    const again = await connect(gm, t);
    expect((await status(gm, t)).body).toMatchObject({ channel: `https://discord.com/channels/77/${again.channel}`, settings: { rolls: true } });
    expect(fakeHooks.removed).toContain(webhook_id);
    expect((await gm.http("DELETE", `/api/discord-channel/${t}`)).status).toBe(200);
    expect((await status(gm, t)).body.channel).toBe(null);
  });

  it("an answer only counts for whoever asked, once, and while they manage the table", async () => {
    const gm = await user("gm"), t = await table(gm), admin = await member(gm, t, "admin");
    expect((await connect(gm, t, "5", admin)).text).toContain("didn't work");
    expect((await connect(gm, t, "not a channel")).text).toContain("didn't work");
    const start = await go(admin, `/api/discord-channel/${t}/start`), q = (code: string) => `/api/discord-channel/callback?${new URLSearchParams({ state: start.to.searchParams.get("state")!, code })}`;
    await gm.attempt("session:changeRole", { session_id: t, user_id: admin.id, role: "player" });
    expect((await go(admin, q("9"))).text).toContain("didn't work");
    const mine = await go(gm, `/api/discord-channel/${t}/start`), m = (extra: object) => `/api/discord-channel/callback?${new URLSearchParams({ state: mine.to.searchParams.get("state")!, ...extra })}`;
    expect((await go(gm, m({ error: "access_denied" }))).text).toContain("No channel was connected");
    expect((await go(gm, m({ code: "9" }))).text).toContain("didn't work");
    expect((await go(gm, "/api/discord-channel/callback?state=made-up&code=9")).text).toContain("didn't work");
    expect((await status(gm, t)).body.channel).toBe(null);
  });

  it("ends when it's deleted in Discord, and with the table", async () => {
    const gm = await user("gm"), t = await table(gm), { channel } = await connect(gm, t), { token } = await gm.ask("invite:create", { session_id: t, role: "player", days: 7 }, "invite:created");
    fakeHooks.answers.set(channel, ["gone"]);
    expect((await gm.http("POST", `/api/discord-channel/${t}/link`, { token })).status).toBe(410);
    expect((await status(gm, t)).body.channel).toBe(null);
    await connect(gm, t);
    const [{ webhook_id }] = await query("SELECT webhook_id FROM session_discord WHERE session_id = ?", [t]);
    const other = await user("other");
    other.socket.emit("session:delete", { session_id: t });
    await pause();
    expect(fakeHooks.removed).not.toContain(webhook_id);
    await gm.ask("session:delete", { session_id: t }, "session:delete:success");
    expect(fakeHooks.removed).toContain(webhook_id);
    expect(await query("SELECT 1 FROM session_discord WHERE session_id = ?", [t])).toEqual([]);
  });
});

describe("what's posted", () => {
  it("invite links, to play or to watch, with the next session; never a master's", async () => {
    const gm = await user("gm"), t = await table(gm), { channel } = await connect(gm, t);
    const link = async (role: string) => (await gm.ask("invite:create", { session_id: t, role, days: 7 }, "invite:created")).token as string;
    const send = (token: unknown) => gm.http("POST", `/api/discord-channel/${t}/link`, { token });
    const token = await link("player");
    expect((await send(token)).status).toBe(200);
    expect(posts(channel)[0]).toMatchObject({ username: "Test table", embeds: [{ title: "Test table", description: expect.stringMatching(new RegExp(`^\\*\\*\\[Join the game\\]\\(\\S+/session\\.html\\?id=${t}&invite=${token}\\)\\*\\*$`)) }] });
    expect((await send(await link("spectator"))).status).toBe(200);
    expect(posts(channel)[1]!.embeds[0]!.description).toContain("Watch the game");
    expect((await send(await link("master"))).status).toBe(403);
    for (const bad of ["", null, 7, "a".repeat(24)]) expect((await send(bad)).status).toBe(410);
    // a link of another table
    const other = await table(gm), { token: theirs } = await gm.ask("invite:create", { session_id: other, role: "player", days: 7 }, "invite:created");
    expect((await send(theirs)).status).toBe(410);
    expect((await gm.http("POST", `/api/discord-channel/${other}/link`, { token: theirs })).status).toBe(410);
    const when = inAWeek();
    await gm.ask("session:schedule", { session_id: t, scheduled_at: local(when) }, "session:schedule:success");
    await arrive(channel, 3);
    expect((await send(token)).status).toBe(200);
    expect(posts(channel)[3]!.embeds[0]!.description).toContain("Next session: <t:");
    fakeHooks.answers.set(channel, ["failed"]);
    expect((await send(token)).status).toBe(502);
    // Discord asks to wait
    fakeHooks.answers.set(channel, [{ wait: 10 }, { wait: 10 }]);
    expect((await send(token)).status).toBe(200);
    expect(posts(channel)).toHaveLength(5);
  });

  it("the next session, once, in everyone's own time", async () => {
    const gm = await user("gm"), t = await table(gm), { channel } = await connect(gm, t), when = inAWeek();
    const set = (at: string | null) => gm.ask("session:schedule", { session_id: t, scheduled_at: at }, "session:schedule:success");
    await set(local(when));
    await set(local(when));
    await set(null);
    await set(local(new Date(Date.now() - 86_400_000)));
    const [p] = await arrive(channel, 1);
    await pause();
    expect(posts(channel)).toHaveLength(1);
    expect(p!.embeds[0]).toMatchObject({ title: "Next session", description: `<t:${when.getTime() / 1000}:F> (<t:${when.getTime() / 1000}:R>)` });
    await gm.http("PATCH", `/api/discord-channel/${t}`, { schedule: false });
    await set(local(new Date(when.getTime() + 60_000)));
    await pause();
    expect(posts(channel)).toHaveLength(1);
  });

  it("rolls everyone sees, together, only when asked for", async () => {
    const gm = await user("gm"), t = await table(gm), player = await member(gm, t, "player"), { channel } = await connect(gm, t);
    await gm.enter(t);
    await player.enter(t);
    const say = (p: Person, text: string, secret = false) => p.ack("chat:send", { text, secret });
    await say(player, "/r 1d20+5 Stealth");
    await pause(1500);
    expect(posts(channel)).toEqual([]);
    await gm.http("PATCH", `/api/discord-channel/${t}`, { rolls: true });
    await say(player, "/r 1d20+5 @everyone **Stealth**");
    await say(gm, "/gm 1d20 secret");
    await say(gm, "/r 1d20 secret too", true);
    await say(player, "hello");
    await say(gm, "/r 2d6-1");
    await arrive(channel, 1);
    await pause(1500);
    expect(posts(channel)).toHaveLength(1);
    expect(posts(channel)[0]!.embeds.map(e => [e.author!.name, e.description])).toEqual([
      [player.name, expect.stringMatching(/^\*\*\d+\*\*  \\@everyone \\\*\\\*Stealth\\\*\\\*\n1d20 \(\d+\) \+ 5$/)], [gm.name, expect.stringMatching(/^\*\*\d+\*\*\n2d6 \(\d, \d\) − 1$/)]]);
  });

  it("chat messages, when asked for, with the rolls in their order; never the table's notices", async () => {
    const gm = await user("gm"), t = await table(gm), player = await member(gm, t, "player"), { channel } = await connect(gm, t);
    await gm.enter(t);
    await player.enter(t);
    await player.ack("chat:send", { text: "not yet" });
    await pause(1500);
    expect(posts(channel)).toEqual([]);
    await gm.http("PATCH", `/api/discord-channel/${t}`, { chat: true, rolls: true });
    await player.ack("chat:send", { text: "hi @everyone **there**" });
    await gm.ack("chat:send", { text: "/r 1d4" });
    await gm.ack("chat:send", { text: "/gm 1d20 secret" });
    await arrive(channel, 1);
    await pause(1500);
    expect(posts(channel)).toHaveLength(1);
    expect(posts(channel)[0]!.embeds.map(e => [e.author!.name, e.description])).toEqual([
      [player.name, "hi \\@everyone \\*\\*there\\*\\*"], [gm.name, expect.stringMatching(/^\*\*\d\*\*\n1d4 \(\d\)$/)]]);
  });

  it("handouts shown to everyone, not those for some, only when asked for", async () => {
    const gm = await user("gm"), t = await table(gm), player = await member(gm, t, "player"), { channel } = await connect(gm, t);
    const add = async (title: string, asset?: object) => (await gm.http("POST", `/api/session-handouts/${t}`, { title, text: "Meet me", asset })).body.handout;
    const show = (h: any, to: unknown) => gm.http("POST", `/api/session-handouts/${t}/${h.id}/show`, { to });
    const letter = await add("Letter");
    await show(letter, "all");
    await pause();
    expect(posts(channel)).toEqual([]);
    await gm.http("PATCH", `/api/discord-channel/${t}`, { handouts: true });
    await show(await add("For you"), [`u:${player.id}`]);
    await show(letter, "all");
    // its file can't be fetched (the test has no such site): the rest is posted all the same
    const lib = await libraryItem(gm, "image", "Map");
    await show(await add("Map", { assetId: "a".repeat(64), name: "map.png", mime: "image/png", size: 10, lib }), "all");
    await arrive(channel, 2);
    expect(posts(channel).map(p => p.embeds[0]!.title)).toEqual(["Letter", "Map"]);
    expect(posts(channel)[0]!.embeds[0]!.description).toBe("Meet me");
    // a YouTube video has no file: its link goes instead
    await show(await add("Trailer", { assetId: "youtube:dQw4w9WgXcQ", name: "Trailer", mime: "video/x-youtube", size: 0 }), "all");
    await arrive(channel, 3);
    expect(posts(channel)[2]!.embeds[0]!.description).toBe("Meet me\n\nhttps://youtu.be/dQw4w9WgXcQ");
  });
});

describe("to Discord itself", () => {
  it("nobody can be pinged, and what was written doesn't format", async () => {
    const seen: [string, RequestInit][] = [], real = globalThis.fetch;
    globalThis.fetch = (async (u: any, i: any) => { seen.push([String(u), i]); return new Response("{}", { status: 200 }); }) as typeof fetch;
    try {
      const w = createWebhooks({ DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "s" }), hook = { id: "5", token: "t", guild: null, channel: "6" };
      expect(new URL(w.authorizeUrl("st")).searchParams.get("scope")).toBe("webhook.incoming");
      expect(await w.post(hook, { embeds: [{ title: "x" }] })).toBe("ok");
      expect(await w.post(hook, { embeds: [], file: { name: "a.png", type: "image/png", bytes: Buffer.from("x") } })).toBe("ok");
      const [plainPost, withFile] = seen;
      expect(plainPost![0]).toBe("https://discord.com/api/v10/webhooks/5/t?wait=true");
      expect(JSON.parse(plainPost![1].body as string)).toEqual({ embeds: [{ title: "x" }], allowed_mentions: { parse: [] } });
      const form = withFile![1].body as FormData;
      expect(JSON.parse(form.get("payload_json") as string).allowed_mentions).toEqual({ parse: [] });
      expect((form.get("files[0]") as File).name).toBe("a.png");
      for (const [code, want] of [[404, "gone"], [401, "gone"], [400, "failed"], [503, { wait: 2000 }], [429, { wait: 1500 }]] as const) {
        globalThis.fetch = (async () => new Response(JSON.stringify({ retry_after: 1.5 }), { status: code })) as typeof fetch;
        expect(await w.post(hook, { embeds: [] })).toEqual(want);
      }
    } finally { globalThis.fetch = real; }
    expect(plain("*a* [b](https://c) <@1> # d")).toBe("\\*a\\* \\[b\\]\\(https\\://c\\) \\<\\@1\\> \\# d");
    expect(rolled({ name: "", result: { expression: "2d20kh1", label: "", total: 15, parts: [{ kind: "dice", sign: 1, count: 2, sides: 20, keep: "kh1", rolls: [{ value: 15, kept: true }, { value: 4, kept: false }], subtotal: 15 }] } } as any))
      .toEqual({ author: { name: "Someone" }, description: "**15**\n2d20kh1 (15, ~~4~~)" });
  });
});
