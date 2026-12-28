// Reports, the admin page, takedowns, bans by email, the CyberTipline and the newsletter.
import { describe, expect, it } from "vitest";
import { createCyberTip, tipText, type TipFacts } from "../src/features/moderation/ncmec";
import { PASSWORD, Person, befriend, query, unique, useServer, user } from "./support/server";
import { news, tips } from "./support/fakeMail";

useServer();

const add = async (p: Person, share_rule = "all") => {
  const r = await p.http("POST", "/api/media/add", {
    provider: "link", link: `https://example.test/${unique("f")}.png`, file_type: "image", share_rule, title: unique("Map"), file_extension: "png",
  });
  expect(r.status).toBe(200);
  return r.body.asset_id as number;
};
const ids = async (p: Person, path: string) => ((await p.http("GET", `/api/media/${path}?limit=100`)).body.assets as any[]).map(a => a.asset_id);
const report = (p: Person, assetId: number, reason = "spam", details = "") => p.http("POST", "/api/reports", { assetId, reason, details });

/** An admin who typed their password again. */
async function admin() {
  const a = await user("admin");
  await query("UPDATE users SET is_admin = 1 WHERE user_id = ?", [a.id]);
  expect((await a.http("POST", "/api/admin/unlock", { password: PASSWORD })).status).toBe(200);
  return a;
}
const reportOf = async (a: Person, assetId: number, status = "open") =>
  ((await a.http("GET", `/api/admin/reports?status=${status}`)).body.reports as any[]).find(r => r.assetId === assetId);

describe("reporting", () => {
  it("takes what you can see and isn't yours, once", async () => {
    const me = await user(), friend = await user(), stranger = await user();
    await befriend(me, friend);
    const friends = await add(friend, "friends"), open = await add(stranger), hidden = await add(stranger, "private"), mine = await add(me);
    expect((await report(me, friends)).status).toBe(200);
    expect((await report(me, open, "copyright", "My art")).status).toBe(200);
    expect((await report(me, open)).status).toBe(200);
    expect((await report(me, hidden)).status).toBe(404);
    expect((await report(me, mine)).status).toBe(404);
    expect((await report(me, open, "boring")).status).toBe(400);
    expect((await new Person().http("POST", "/api/reports", { assetId: open, reason: "spam" })).status).toBe(401);
    expect(await query("SELECT reason, details FROM asset_reports WHERE asset_id = ? AND reporter_id = ?", [open, me.id]))
      .toEqual([{ reason: "copyright", details: "My art" }]);
  });
});

describe("the admin page", () => {
  it("doesn't exist for anyone else, and needs the password again", async () => {
    const p = await user();
    expect((await p.http("GET", "/api/admin/me")).status).toBe(404);
    expect((await new Person().http("GET", "/api/admin/me")).status).toBe(401);
    await query("UPDATE users SET is_admin = 1 WHERE user_id = ?", [p.id]);
    expect((await p.http("GET", "/api/admin/me")).body).toEqual({ unlocked: false });
    expect((await p.http("GET", "/api/admin/reports")).body).toMatchObject({ locked: true });
    expect((await p.http("POST", "/api/admin/unlock", { password: "wrong password" })).status).toBe(403);
    expect((await p.http("POST", "/api/admin/unlock", { password: PASSWORD })).status).toBe(200);
    expect((await p.http("GET", "/api/admin/me")).body).toEqual({ unlocked: true });
    expect((await p.http("GET", "/api/admin/reports")).status).toBe(200);
    await p.http("POST", "/api/admin/lock");
    expect((await p.http("GET", "/api/admin/reports")).status).toBe(403);
  });

  it("takes an asset down: nobody sees it, its owner can't remove or add it again, and it can be restored", async () => {
    const a = await admin(), owner = await user(), friend = await user(), me = await user();
    await befriend(owner, friend);
    const id = await add(owner);
    const link = (await query("SELECT link FROM user_assets WHERE asset_id = ?", [id]))[0].link;
    await report(me, id, "violence");
    await report(friend, id, "hate");
    const r = await reportOf(a, id);
    expect(r).toMatchObject({ ownerEmail: owner.email, reports: 2, takenDown: false });
    expect((await a.http("POST", `/api/admin/reports/${r.id}/takedown`, { note: "Gore" })).status).toBe(200);
    expect(await ids(me, "public")).not.toContain(id);
    expect(await ids(friend, "friends")).not.toContain(id);
    expect(await ids(owner, "list")).not.toContain(id);
    expect((await me.http("GET", `/api/media/asset/${id}/preview`)).status).toBe(404);
    expect((await owner.http("POST", "/api/media/delete", { asset_id: id })).status).toBe(404);
    const again = await owner.http("POST", "/api/media/add", { provider: "link", link, file_type: "image", share_rule: "all", title: "x", file_extension: "png" });
    expect(again.status).toBe(403);
    expect(await reportOf(a, id)).toBeUndefined();
    expect(await reportOf(a, id, "actioned")).toMatchObject({ takenDown: true, takedownReason: "Gore" });
    expect((await a.http("POST", `/api/admin/reports/${r.id}/restore`)).status).toBe(200);
    expect(await ids(me, "public")).toContain(id);
    const log = (await a.http("GET", "/api/admin/actions")).body.actions as any[];
    expect(log.map(x => x.action)).toEqual(expect.arrayContaining(["unlock", "takedown", "restore"]));
  });

  it("dismisses a report", async () => {
    const a = await admin(), owner = await user(), me = await user();
    const id = await add(owner);
    await report(me, id);
    const r = await reportOf(a, id);
    expect((await a.http("POST", `/api/admin/reports/${r.id}/dismiss`)).status).toBe(200);
    expect(await reportOf(a, id, "dismissed")).toBeDefined();
    expect(await ids(me, "public")).toContain(id);
  });
});

describe("a ban by email", () => {
  it("ends the logins, refuses logging in and registering, hides the assets, and is undone by unban", async () => {
    const a = await admin(), bad = await user(), me = await user();
    const id = await add(bad);
    expect((await a.http("POST", "/api/admin/ban", { email: bad.email.toUpperCase(), reason: "Spam" })).body).toEqual({ account: true });
    expect((await bad.http("GET", "/api/me")).status).toBe(401);
    const login = await new Person().http("POST", "/api/login", { email: bad.email, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.error).toMatch(/suspended/);
    expect(await ids(me, "public")).not.toContain(id);
    expect((await a.http("GET", "/api/admin/bans")).body.bans.map((b: any) => b.email)).toContain(bad.email);

    const unknown = `${unique("nobody")}@example.test`;
    expect((await a.http("POST", "/api/admin/ban", { email: unknown })).body).toEqual({ account: false });
    expect((await new Person().http("POST", "/api/register", { email: unknown, password: PASSWORD, displayName: unique("n"), terms: true })).status).toBe(403);

    expect((await a.http("POST", "/api/admin/ban", { email: a.email })).status).toBe(400);
    expect((await a.http("POST", "/api/admin/ban", { email: "not an email" })).status).toBe(400);

    expect((await a.http("POST", "/api/admin/unban", { email: bad.email })).status).toBe(200);
    expect((await new Person().http("POST", "/api/login", { email: bad.email, password: PASSWORD })).status).toBe(200);
    expect(await ids(me, "public")).toContain(id);
    expect((await a.http("POST", "/api/admin/unban", { email: bad.email })).status).toBe(404);
  });

  it("comes with a takedown when asked", async () => {
    const a = await admin(), bad = await user(), me = await user();
    const id = await add(bad);
    await report(me, id, "scam");
    const r = await reportOf(a, id);
    await a.http("POST", `/api/admin/reports/${r.id}/takedown`, { ban: true });
    expect((await bad.http("GET", "/api/me")).status).toBe(401);
    expect((await a.http("GET", "/api/admin/bans")).body.bans.find((b: any) => b.email === bad.email)).toMatchObject({ reason: "scam" });
  });
});

describe("the CyberTipline", () => {
  it("names the account holder as the one responsible, and goes once, only for child abuse reports", async () => {
    const a = await admin(), bad = await user(), me = await user();
    const id = await add(bad), other = await add(bad);
    await report(me, id, "child", "A photo of a child");
    await report(me, other, "spam");
    const r = await reportOf(a, id), spam = await reportOf(a, other);
    expect((await a.http("GET", "/api/admin/reports")).body.reports[0].reason).toBe("child");
    expect((await a.http("GET", `/api/admin/reports/${spam.id}/cybertip`)).status).toBe(400);
    await a.http("POST", `/api/admin/reports/${r.id}/takedown`, { ban: true });
    const { text } = (await a.http("GET", `/api/admin/reports/${r.id}/cybertip`)).body;
    expect(text).toContain(`the email ${bad.email}`);
    expect(text).toContain("does not host or store users' files");
    expect(text).toContain("the account was suspended");
    const sent = await a.http("POST", `/api/admin/reports/${r.id}/cybertip`);
    expect(sent.status).toBe(200);
    expect(tips.at(-1)).toMatchObject({ reportId: r.id, owner: { email: bad.email, banned: true } });
    expect((await reportOf(a, id, "actioned")).ncmecReportId).toBe(sent.body.id);
    expect((await a.http("POST", `/api/admin/reports/${r.id}/cybertip`)).status).toBe(400);
  });

  it("submits, then finishes, with the provider's credentials", async () => {
    const asked: { url: string; auth: string; body: string }[] = [];
    const http = (async (url: string, init: any) => {
      asked.push({ url, auth: init.headers.Authorization, body: init.body });
      return new Response(url.endsWith("/submit")
        ? "<reportResponse><responseCode>0</responseCode><reportId>4242</reportId></reportResponse>"
        : "<reportResponse><responseCode>0</responseCode></reportResponse>");
    }) as unknown as typeof fetch;
    const env = { NCMEC_USER: "u", NCMEC_PASSWORD: "p", NCMEC_REPORTER_FIRST: "A", NCMEC_REPORTER_LAST: "B", NCMEC_REPORTER_EMAIL: "a@b.test" };
    const tip = createCyberTip(env, http);
    expect(tip).toMatchObject({ configured: true, environment: "test" });
    const facts: TipFacts = {
      reportId: 7, reportedAt: new Date("2026-01-02T03:04:05Z"), takenDownAt: null, provider: "google", link: "abc<1>", title: "Pic",
      type: "image", owner: { id: 9, name: "Bad & Co", email: "bad@example.test", banned: false }, details: "", appUrl: "https://ct.test",
    };
    expect(await tip.submit(facts)).toBe("4242");
    expect(asked.map(x => x.url)).toEqual(["https://exttest.cybertip.org/ispws/submit", "https://exttest.cybertip.org/ispws/finish"]);
    expect(asked[0]!.auth).toBe(`Basic ${Buffer.from("u:p").toString("base64")}`);
    expect(asked[0]!.body).toContain("<email>bad@example.test</email>");
    expect(asked[0]!.body).toContain("<screenName>Bad &amp; Co</screenName>");
    expect(asked[0]!.body).toContain("https://drive.google.com/file/d/abc%3C1%3E/view");
    expect(asked[1]!.body).toBe("id=4242");
    expect(tipText(facts)).not.toContain("suspended");
    expect(createCyberTip({}, http).configured).toBe(false);
  });
});

describe("the newsletter", () => {
  it("is off until you tick it, and goes only to those who did", async () => {
    const a = await admin(), reader = await user(), other = await user();
    expect((await reader.http("GET", "/api/me")).body.newsletter).toBe(false);
    expect((await reader.http("POST", "/api/newsletter", { on: true })).status).toBe(200);
    expect((await reader.http("GET", "/api/me")).body.newsletter).toBe(true);

    const subject = unique("News");
    const attachments = [{ filename: "terms.txt", content: Buffer.from("The terms").toString("base64") }];
    expect((await a.http("POST", "/api/admin/newsletter", { subject, text: "Hello", attachments, testTo: other.email })).body).toEqual({ sent: 1, of: 1 });
    const test = news.filter(n => n.mail.subject === subject);
    expect(test.map(n => n.to)).toEqual([other.email]);
    expect(test[0]!.mail.attachments[0]).toMatchObject({ filename: "terms.txt" });
    expect(test[0]!.mail.attachments[0]!.content.toString()).toBe("The terms");

    const all = unique("News");
    await a.http("POST", "/api/admin/newsletter", { subject: all, text: "Hello all" });
    const to = news.filter(n => n.mail.subject === all).map(n => n.to);
    expect(to).toContain(reader.email);
    expect(to).not.toContain(other.email);

    await reader.http("POST", "/api/newsletter", { on: false });
    expect((await reader.http("GET", "/api/me")).body.newsletter).toBe(false);
    expect((await a.http("POST", "/api/admin/newsletter", { subject: "", text: "x" })).status).toBe(400);
  });
});

describe("others with the reported file", () => {
  it("are listed for the admin, who takes down the chosen ones", async () => {
    const a = await admin(), owner = await user(), first = await user(), second = await user(), linked = await user(), other = await user();
    const id = await add(owner), [{ link }] = await query("SELECT link FROM user_assets WHERE asset_id = ?", [id]) as any;
    const copy = await add(first), copyOfCopy = await add(second), unrelated = await add(other);
    await query("UPDATE user_assets SET cloned_from = ? WHERE asset_id = ?", [id, copy]);
    await query("UPDATE user_assets SET cloned_from = ? WHERE asset_id = ?", [copy, copyOfCopy]);
    const same = (await linked.http("POST", "/api/media/add", { provider: "link", link, file_type: "image", share_rule: "all", title: "x", file_extension: "png" })).body.asset_id;
    await report(first, id);
    const r = await reportOf(a, id), copies = async () => (await a.http("GET", `/api/admin/reports/${r.id}/copies`)).body.copies as any[];
    expect((await copies()).map(c => [c.id, c.how])).toEqual([[copy, "copy"], [copyOfCopy, "copy"], [same, "link"]]);
    expect((await first.http("GET", `/api/admin/reports/${r.id}/copies`)).status).toBe(404);
    expect((await a.http("POST", `/api/admin/reports/${r.id}/copies/takedown`, { ids: [] })).status).toBe(400);
    expect((await a.http("POST", `/api/admin/reports/${r.id}/copies/takedown`, { ids: [copyOfCopy, same, unrelated] })).body).toEqual({ taken: 2 });
    expect((await copies()).map(c => c.takenDown)).toEqual([false, true, true]);
    expect(await ids(second, "list")).toEqual([]);
    expect(await ids(other, "list")).toEqual([unrelated]);
    expect(await ids(first, "list")).toEqual([copy]);
  });
});

describe("storage", () => {
  it("says how full the server is, to admins", async () => {
    const a = await admin(), r = await a.http("GET", "/api/admin/storage");
    expect(r.body).toMatchObject({ database: expect.any(Number), accounts: expect.any(Array), disk: { total: expect.any(Number), free: expect.any(Number) } });
    expect((await (await user()).http("GET", "/api/admin/storage")).status).toBe(404);
  });
});
