// The terms of service: agreed to once read, asked again when the admin page publishes new ones; the site's news; the
// account's language, and the newsletter to those of one language.
import { describe, expect, it } from "vitest";
import { PASSWORD, Person, query, unique, useServer, user } from "./support/server";
import { news } from "./support/fakeMail";

useServer();

async function admin() {
  const a = await user("admin");
  await query("UPDATE users SET is_admin = 1 WHERE user_id = ?", [a.id]);
  expect((await a.http("POST", "/api/admin/unlock", { password: PASSWORD })).status).toBe(200);
  return a;
}
const me = async (p: Person) => (await p.http("GET", "/api/me")).body;
const terms = async (p: Person) => (await p.http("GET", "/api/terms")).body as { version: number; text: string; accepted: boolean };

describe("the terms of service", () => {
  it("start as the draft, and a new account must agree to the ones in force", async () => {
    const p = await user();
    expect((await me(p)).termsAccepted).toBe(true);                // agreed on the sign-up form
    await query("UPDATE users SET terms_accepted = 0 WHERE user_id = ?", [p.id]);   // as when new ones come out
    expect((await me(p)).termsAccepted).toBe(false);
    const now = await terms(p);
    expect(now.text.length).toBeGreaterThan(100);
    expect(now.accepted).toBe(false);
    expect((await p.http("POST", "/api/terms/accept", { version: now.version + 1 })).status).toBe(409);
    expect((await me(p)).termsAccepted).toBe(false);
    expect((await p.http("POST", "/api/terms/accept", { version: now.version })).status).toBe(200);
    expect((await me(p)).termsAccepted).toBe(true);
    expect((await terms(p)).accepted).toBe(true);
    expect((await new Person().http("GET", "/api/terms")).status).toBe(401);
  });

  it("new ones from the admin page ask everyone again and make news; a small fix doesn't", async () => {
    const a = await admin(), p = await user();
    const before = await terms(p);
    await p.http("POST", "/api/terms/accept", { version: before.version });
    expect((await p.http("GET", "/api/admin/terms")).status).toBe(404);
    expect((await p.http("POST", "/api/admin/terms", { text: "Mine" })).status).toBe(404);

    const fixed = `${before.text}\n${unique("Typo")}`;
    expect((await a.http("POST", "/api/admin/terms", { text: fixed, minor: true })).body).toEqual({ version: before.version, minor: true });
    expect(await terms(p)).toMatchObject({ version: before.version, text: fixed, accepted: true });
    expect((await me(p)).termsAccepted).toBe(true);
    expect((await a.http("POST", "/api/admin/terms", { text: fixed })).status).toBe(400);   // nothing changed
    expect((await a.http("POST", "/api/admin/terms", { text: "  " })).status).toBe(400);

    const text = unique("New terms");
    const r = await a.http("POST", "/api/admin/terms", { text });
    expect(r.body).toEqual({ version: expect.any(Number), minor: false });
    expect(r.body.version).toBeGreaterThan(before.version);
    expect((await a.http("GET", "/api/admin/terms")).body).toMatchObject({ version: r.body.version, text });
    expect((await me(p)).termsAccepted).toBe(false);
    expect(await terms(p)).toMatchObject({ version: r.body.version, text, accepted: false });
    expect((await p.http("POST", "/api/terms/accept", { version: before.version })).status).toBe(409);
    expect((await p.http("POST", "/api/terms/accept", { version: r.body.version })).status).toBe(200);

    const items = (await p.http("GET", "/api/news")).body.news as { id: number; kind: string }[];
    expect(items[0]).toMatchObject({ kind: "terms" });
    const log = await query("SELECT action FROM admin_actions WHERE admin_id = ?", [a.id]);
    expect(log.map((x: any) => x.action)).toEqual(expect.arrayContaining(["terms-fix", "terms"]));
  });
});

describe("the language", () => {
  it("is kept with the account, and the newsletter can go to one language only", async () => {
    const a = await admin(), en = await user(), pt = await user(), never = await user();
    for (const p of [en, pt, never]) await p.http("POST", "/api/newsletter", { on: true });
    expect((await me(never)).language).toBe(null);
    expect((await en.http("POST", "/api/language", { lang: "en" })).status).toBe(200);
    expect((await pt.http("POST", "/api/language", { lang: "pt" })).status).toBe(200);
    expect((await pt.http("POST", "/api/language", { lang: "klingon" })).status).toBe(400);
    expect((await me(pt)).language).toBe("pt");

    const sent = async (language: string) => {
      const subject = unique("News");
      expect((await a.http("POST", "/api/admin/newsletter", { subject, text: "Hi", language })).status).toBe(200);
      return news.filter(n => n.mail.subject === subject).map(n => n.to);
    };
    const toPt = await sent("pt");
    expect(toPt).toContain(pt.email);
    expect(toPt).not.toContain(en.email);
    expect(toPt).not.toContain(never.email);
    const toEn = await sent("en");
    expect(toEn).toEqual(expect.arrayContaining([en.email, never.email]));
    expect(toEn).not.toContain(pt.email);
    expect(await sent("")).toEqual(expect.arrayContaining([en.email, pt.email, never.email]));
    expect((await a.http("POST", "/api/admin/newsletter", { subject: "x", text: "x", language: "xx" })).status).toBe(400);
  });
});

describe("the privacy policy and the admin page's news", () => {
  it("a new privacy policy is public and makes news, without asking anyone to agree", async () => {
    const a = await admin(), p = await user();
    const before = (await new Person().http("GET", "/api/privacy/public")).body;
    expect(before.text).toContain("1. Who we are");
    const v = await terms(p);
    await p.http("POST", "/api/terms/accept", { version: v.version });
    const text = `<p>${unique("Policy")}</p>`;
    expect((await a.http("POST", "/api/admin/privacy", { text })).body).toMatchObject({ minor: false });
    expect((await new Person().http("GET", "/api/privacy/public")).body.text).toBe(text);
    expect((await me(p)).termsAccepted).toBe(true);
    expect((await terms(p)).version).toBe(v.version);                       // the terms didn't change
    expect(((await p.http("GET", "/api/news")).body.news as { kind: string }[])[0]).toMatchObject({ kind: "privacy" });
  });

  it("news written on the admin page reaches everyone, and can be taken back", async () => {
    const a = await admin(), p = await user();
    expect((await p.http("POST", "/api/admin/news", { title: "x", text: "y" })).status).toBe(404);
    expect((await a.http("POST", "/api/admin/news", { title: "x" })).status).toBe(400);
    expect((await a.http("POST", "/api/admin/news", { title: "x", text: "y", link: "javascript:alert(1)" })).status).toBe(400);
    const title = unique("Hello");
    const { id } = (await a.http("POST", "/api/admin/news", { title, text: "Sessions on Fridays", link: "https://example.com" })).body;
    const items = (await p.http("GET", "/api/news")).body.news as any[];
    expect(items[0]).toMatchObject({ id, kind: "post", title, text: "Sessions on Fridays", link: "https://example.com" });
    expect((await a.http("POST", `/api/admin/news/${id}/remove`)).status).toBe(200);
    expect(((await p.http("GET", "/api/news")).body.news as any[]).some(n => n.id === id)).toBe(false);
  });
});
