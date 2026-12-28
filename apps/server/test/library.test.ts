// The library: files people import, share with friends and use as their picture, and the cloud accounts behind them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Person, address, befriend, libraryItem, query, table, unique, useServer, user } from "./support/server";

useServer();

const item = (extra: object = {}) => ({
  provider: "link", link: `https://example.test/${unique("f")}.png`, file_type: "image", share_rule: "private",
  title: "Goblin", file_extension: "png", ...extra,
});
const add = async (p: Person, extra: object = {}) => {
  const r = await p.http("POST", "/api/media/add", item(extra));
  expect(r).toMatchObject({ status: 200, body: { success: true } });
  return r.body.asset_id as number;
};
const list = async (p: Person, path = "list") => (await p.http("GET", `/api/media/${path}`)).body.assets as any[];

// ---------------------------------------------------------------- the cloud: answers for Google and Microsoft
type Reply = { status?: number; type?: string; body?: unknown };
let cloud: Record<string, Reply> = {};
let asked: { url: string; auth: string | null; body: string }[] = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
  cloud = {}; asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (url.startsWith("http://127.0.0.1")) return realFetch(input, init);
    asked.push({ url, auth: new Headers(init?.headers).get("authorization"), body: String(init?.body ?? "") });
    const hit = Object.keys(cloud).find(k => url.includes(k));
    if (!hit) throw new Error("no such place: " + url);
    const { status = 200, type = "application/json", body } = cloud[hit]!;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": type } });
  });
});
afterEach(() => { vi.restoreAllMocks(); });

const link = (p: Person, provider: string, { expired = false, refresh = "refresh" as string | null } = {}) => query(
  `INSERT INTO user_authorizations (user_id, provider, access_token, refresh_token, expires_at)
   VALUES (?, ?, 'access', ?, NOW() + INTERVAL ? MINUTE)`, [p.id, provider, refresh, expired ? -5 : 60]);

// ---------------------------------------------------------------- tests
describe("your library", () => {
  it("lists what you add, newest page by page", async () => {
    const p = await user();
    const ids = [await add(p), await add(p), await add(p)];
    const first = (await p.http("GET", "/api/media/list?page=1&limit=2")).body;
    expect(first).toMatchObject({ currentPage: 1, totalPages: 2, totalItems: 3 });
    const second = (await p.http("GET", "/api/media/list?page=2&limit=2")).body;
    expect([...first.assets, ...second.assets].map(a => a.asset_id).sort()).toEqual(ids.sort());
    expect(first.assets[0]).toMatchObject({ provider: "link", file_type: "image", share_rule: "private", title: "Goblin", is_user_token: 0 });
  });

  it("keeps one copy of the same file", async () => {
    const p = await user();
    const same = { link: "https://example.test/same.png" };
    expect(await add(p, same)).toBe(await add(p, same));
  });

  it("refuses what isn't a usable file", async () => {
    const p = await user();
    for (const bad of [{ provider: "ftp" }, { link: "" }, { link: "http://example.test/a.png" }, { link: "not a link" },
                       { share_rule: "everyone" }, { file_type: 7 }, { file_type: "a word far too long to be a type" }])
      expect((await p.http("POST", "/api/media/add", item(bad))).status, JSON.stringify(bad)).toBe(400);
    expect((await p.http("POST", "/api/media/add", {})).status).toBe(400);
    expect(await list(p)).toEqual([]);
  });

  it("refuses a type the library doesn't have, without an internal error", async () => {
    expect((await (await user()).http("POST", "/api/media/add", item({ file_type: "archive" }))).status).toBe(400);
  });

  it("takes a file without an extension", async () => {
    await add(await user(), { link: "https://example.test/noext", file_extension: undefined });
  });

  it("needs a login", async () => {
    for (const path of ["list", "friends", "preview"])
      expect((await new Person().http("GET", `/api/media/${path}`)).status).toBe(401);
  });

  it("is deleted and shared only by its owner", async () => {
    const p = await user(), other = await user();
    const id = await add(p);
    expect((await other.http("POST", "/api/media/delete", { asset_id: id })).status).toBe(404);
    expect((await other.http("POST", "/api/media/updateShareRule", { asset_id: id, share_rule: "all" })).status).toBe(404);
    expect((await p.http("POST", "/api/media/updateShareRule", { asset_id: id, share_rule: "nobody" })).status).toBe(400);
    expect((await p.http("POST", "/api/media/updateShareRule", { asset_id: id, share_rule: "friends" })).status).toBe(200);
    expect((await list(p))[0].share_rule).toBe("friends");
    expect((await p.http("POST", "/api/media/delete", { asset_id: id })).status).toBe(200);
    expect(await list(p)).toEqual([]);
  });
});

describe("friends' files", () => {
  it("show what friends share, and nothing else", async () => {
    const me = await user(), friend = await user(), stranger = await user();
    await befriend(me, friend);
    const shared = await add(friend, { share_rule: "friends" });
    await add(friend, { share_rule: "private" });
    const strangers = await add(stranger, { share_rule: "friends" });
    expect((await list(me, "friends")).map(a => a.asset_id)).toEqual([shared]);
    expect((await list(me, "friends"))[0].display_name).toBe(friend.name);
    expect((await me.http("GET", `/api/media/asset/${strangers}/preview`)).status).toBe(404);
  });
});

describe("public files", () => {
  it("are listed for everyone, their owner too, and can be looked at and copied", async () => {
    const me = await user(), stranger = await user();
    const open = await add(stranger, { share_rule: "all", title: unique("Open map") });
    const friendsOnly = await add(stranger, { share_rule: "friends" });
    const mine = await add(me, { share_rule: "all" });
    const rows = (await me.http("GET", "/api/media/public?limit=50")).body.assets as any[];
    const ids = rows.map(a => a.asset_id);
    expect(ids).toContain(open);
    expect(ids).not.toContain(friendsOnly);
    expect(rows.find(a => a.asset_id === mine)).toMatchObject({ mine: true, provider: "link" });
    expect(rows.find(a => a.asset_id === open)).toMatchObject({ mine: false });
    expect((await me.http("GET", `/api/media/asset/${friendsOnly}/preview`)).status).toBe(404);
    expect((await me.http("POST", "/api/media/clone", { asset_id: open })).body).toEqual({ success: true });
  });

  it("narrowed to sheets: JSON files the sheet workshop saved or marked, and their clones", async () => {
    const me = await user(), stranger = await user();
    const json = { file_type: "json", file_extension: "json", share_rule: "all" };
    const sheet = await add(stranger, { ...json, json_kind: "sheet" });
    const other = await add(stranger, json);
    const picture = await add(stranger, { share_rule: "all", json_kind: "sheet" });     // not JSON: not a sheet
    const sheets = async () => ((await me.http("GET", "/api/media/public?kind=sheet&limit=50")).body.assets as any[]).map(a => a.asset_id);
    expect(await sheets()).toContain(sheet);
    expect(await sheets()).not.toContain(other);
    expect(await sheets()).not.toContain(picture);
    expect((await me.http("POST", "/api/media/json-kind", { asset_id: other, kind: "sheet" })).status).toBe(404);   // not yours
    expect((await stranger.http("POST", "/api/media/json-kind", { asset_id: other, kind: "nope" })).status).toBe(400);
    expect((await stranger.http("POST", "/api/media/json-kind", { asset_id: picture, kind: "sheet" })).status).toBe(404);
    expect((await stranger.http("POST", "/api/media/json-kind", { asset_id: other, kind: "sheet" })).body).toEqual({ success: true });
    expect(await sheets()).toContain(other);
    expect((await me.http("POST", "/api/media/clone", { asset_id: sheet })).body).toEqual({ success: true });
    expect(await query("SELECT json_kind FROM user_assets WHERE user_id = ?", [me.id])).toEqual([{ json_kind: "sheet" }]);
  });

  it("narrowed to systems: the system workshop's files, apart from sheets", async () => {
    const me = await user(), stranger = await user();
    const json = { file_type: "json", file_extension: "json", share_rule: "all" };
    const system = await add(stranger, { ...json, json_kind: "system" });
    const sheet = await add(stranger, { ...json, json_kind: "sheet" });
    const list = async (kind: string) => ((await me.http("GET", `/api/media/public?kind=${kind}&limit=50`)).body.assets as any[]).map(a => a.asset_id);
    expect(await list("system")).toContain(system);
    expect(await list("system")).not.toContain(sheet);
    expect(await list("sheet")).not.toContain(system);
    expect((await stranger.http("POST", "/api/media/json-kind", { asset_id: sheet, kind: "system" })).body).toEqual({ success: true });
    expect(await list("system")).toContain(sheet);
  });
});

describe("ordering", () => {
  it("orders every list by name, source, date or who sees it, either way", async () => {
    const me = await user(), friend = await user();
    await befriend(me, friend);
    const word = unique("Order");
    const b = await add(me, { title: `${word} b`, share_rule: "all" });
    const a = await add(me, { title: `${word} a`, share_rule: "private" });
    const c = await add(me, { title: `${word} c`, share_rule: "friends" });
    await query("UPDATE user_assets SET provider = 'google' WHERE asset_id = ?", [c]);
    const f1 = await add(friend, { title: `${word} z`, share_rule: "all" });
    const f2 = await add(friend, { title: `${word} y`, share_rule: "friends" });
    const ids = async (path: string, q: string) =>
      (await me.http("GET", `/api/media/${path}?name=${encodeURIComponent(word)}&${q}`)).body.assets.map((x: any) => x.asset_id);
    expect(await ids("list", "")).toEqual([c, a, b]);
    expect(await ids("list", "order=date&dir=asc")).toEqual([b, a, c]);
    expect(await ids("list", "order=name")).toEqual([a, b, c]);
    expect(await ids("list", "order=name&dir=desc")).toEqual([c, b, a]);
    expect(await ids("list", "order=source")).toEqual([c, a, b]);          // google before link
    expect(await ids("list", "order=share")).toEqual([b, c, a]);           // public, friends, private
    expect(await ids("list", "order=drop table")).toEqual([c, a, b]);      // unknown: newest first
    expect(await ids("friends", "order=name")).toEqual([f2, f1]);
    expect(await ids("public", "order=name")).toEqual([b, f1]);
  });
});

describe("searching by name", () => {
  it("narrows every list, whatever the case, taking % and _ as they are", async () => {
    const me = await user(), friend = await user();
    await befriend(me, friend);
    const word = unique("Dragon");
    const dragon = await add(me, { title: `Red ${word} lair` });
    await add(me, { title: "Goblin cave" });
    const percent = await add(me, { title: `${word} 100%` });
    const theirs = await add(friend, { share_rule: "all", title: `Blue ${word}` });
    const found = async (path: string, name: string) =>
      (await me.http("GET", `/api/media/${path}?name=${encodeURIComponent(name)}`)).body.assets.map((a: any) => a.asset_id);
    expect(await found("list", word.toUpperCase())).toEqual([percent, dragon]);
    expect(await found("list", "0%")).toEqual([percent]);
    expect(await found("list", "_")).toEqual([]);
    expect(await found("friends", word)).toEqual([theirs]);
    expect(await found("public", word)).toEqual([theirs]);           // only public ones: mine are private
    expect((await me.http("GET", `/api/media/list?name=${encodeURIComponent(word)}`)).body.totalItems).toBe(2);
  });
});

describe("downloading", () => {
  it("saves the file under its title, for whoever may see it", async () => {
    const me = await user(), stranger = await user();
    await link(me, "google");
    cloud["drive/v3/files/dl"] = { type: "image/png", body: "PNG" };
    const id = await add(me, { title: "Röd drake" });
    await query("UPDATE user_assets SET provider = 'google', link = 'https://drive.google.com/file/d/dl/view' WHERE asset_id = ?", [id]);
    const r = await me.http("GET", `/api/media/asset/${id}/download`);
    expect(r).toMatchObject({ status: 200, body: "PNG" });
    expect(r.headers.get("content-disposition")).toBe(`attachment; filename="R_d drake.png"; filename*=UTF-8''${encodeURIComponent("Röd drake.png")}`);
    expect((await stranger.http("GET", `/api/media/asset/${id}/download`)).status).toBe(404);
  });

  it("can be copied when they're links; the copy is private and made once", async () => {
    const me = await user(), friend = await user(), stranger = await user();
    await befriend(me, friend);
    const id = await add(friend, { share_rule: "friends" });
    const hidden = await add(friend, { share_rule: "private" });
    expect((await me.http("POST", "/api/media/clone", { asset_id: id })).body).toEqual({ success: true });
    expect((await me.http("POST", "/api/media/clone", { asset_id: id })).body).toEqual({ success: true, already: true });
    expect(await list(me)).toMatchObject([{ share_rule: "private", title: "Goblin", file_extension: "png" }]);
    expect((await me.http("POST", "/api/media/clone", { asset_id: hidden })).status).toBe(404);
    expect((await stranger.http("POST", "/api/media/clone", { asset_id: id })).status).toBe(404);
    expect((await friend.http("POST", "/api/media/clone", { asset_id: id })).status).toBe(404);   // your own
  });

  it("from a cloud account is copied by the browser into the cloner's cloud, then marked once", async () => {
    const me = await user(), friend = await user(), stranger = await user();
    await befriend(me, friend);
    const id = await libraryItem(friend);
    await query("UPDATE user_assets SET provider = 'google', share_rule = 'friends' WHERE asset_id = ?", [id]);
    const clone = (p: Person, copy?: number) => p.http("POST", "/api/media/clone", { asset_id: id, copy });
    expect((await clone(me)).body).toEqual({ success: true, needsCopy: true });
    const theirs = await libraryItem(stranger), mine = await libraryItem(me);
    expect((await clone(me, theirs)).status).toBe(404);   // not yours to mark
    expect((await clone(me, mine)).body).toEqual({ success: true });
    expect((await clone(me)).body).toEqual({ success: true, already: true });
    expect(await query("SELECT cloned_from FROM user_assets WHERE asset_id = ?", [mine])).toEqual([{ cloned_from: id }]);
  });
});

describe("the profile picture", () => {
  const meta = (p: Person, whose = p) => p.http("GET", `/api/user/${whose.id}/token-meta`);

  it("is the one marked last, and can be framed and cleared", async () => {
    const p = await user();
    expect((await meta(p)).status).toBe(404);
    expect((await p.http("POST", "/api/media/token-crop", { token_scale: 2 })).status).toBe(404);

    const same = { link: "https://example.test/me.png" };
    await add(p, same);
    await add(p, { ...same, is_user_token: true, token_scale: 2, token_x: 0.5, token_y: -0.5 });
    expect((await meta(p)).body).toMatchObject({ link: same.link, token_scale: 2, token_x: 0.5, token_y: -0.5 });

    await add(p, { link: "https://example.test/new.png", is_user_token: true });
    expect((await meta(p)).body).toMatchObject({ link: "https://example.test/new.png" });
    expect((await list(p)).filter(a => a.is_user_token)).toHaveLength(1);

    expect((await p.http("POST", "/api/media/token-crop", { token_scale: 99, token_x: 1, token_y: "x" })).status).toBe(200);
    expect((await meta(p)).body).toMatchObject({ token_scale: 4, token_x: 1, token_y: 0 });

    expect((await p.http("POST", "/api/media/token-clear", {})).status).toBe(200);
    expect((await meta(p)).status).toBe(404);
    expect(await list(p)).toHaveLength(2);
  });

  it("keeps its framing when it's a new file", async () => {
    const p = await user();
    await add(p, { is_user_token: true, token_scale: 2, token_x: 0.5, token_y: -0.5 });
    expect((await meta(p)).body).toMatchObject({ token_scale: 2, token_x: 0.5, token_y: -0.5 });
  });

  it("is yours only", async () => {
    const p = await user(), other = await user();
    await add(p, { is_user_token: true });
    for (const path of ["token-meta", "token-image"])
      expect((await other.http("GET", `/api/user/${p.id}/${path}`)).status).toBe(403);
    expect((await new Person().http("GET", `/api/user/${p.id}/token-meta`)).status).toBe(401);
  });
});

describe("a cloud account", () => {
  it("shows whether it's linked, gives its owner the token, and can be unlinked", async () => {
    const p = await user();
    const status = async () => (await p.http("GET", "/api/auth/google/status")).body.linked;
    expect(await status()).toBe(false);
    expect((await p.http("GET", "/api/auth/google/token")).status).toBe(404);
    await link(p, "google");
    expect(await status()).toBe(true);
    const t = await p.http("GET", "/api/auth/google/token");
    expect(t.body).toEqual({ access_token: "access" });
    expect(t.headers.get("cache-control")).toBe("no-store");
    expect((await p.http("POST", "/api/auth/google/revoke")).body).toEqual({ success: true, provider: "google" });
    expect(await status()).toBe(false);
  });

  it("knows only the providers we support, and needs a login", async () => {
    const p = await user();
    expect((await p.http("GET", "/api/auth/dropbox/status")).status).toBe(400);
    expect((await p.http("POST", "/api/auth/dropbox/revoke")).status).toBe(400);
    expect((await p.http("GET", "/api/auth/dropbox/token")).status).toBe(404);
    for (const path of ["google/start", "onedrive/start", "google/status", "google/token"])
      expect((await new Person().http("GET", `/api/auth/${path}`)).status, path).toBe(401);
  });

  it("is renewed when its token has expired (OneDrive)", async () => {
    const p = await user();
    await link(p, "onedrive", { expired: true });
    cloud["login.microsoftonline.com"] = { body: { access_token: "fresh", expires_in: 3600, refresh_token: "next" } };
    expect((await p.http("GET", "/api/auth/onedrive/token")).body).toEqual({ access_token: "fresh" });
    expect(asked[0]!.body).toContain("grant_type=refresh_token");
    expect(await query("SELECT access_token, refresh_token FROM user_authorizations WHERE user_id = ?", [p.id]))
      .toEqual([{ access_token: "fresh", refresh_token: "next" }]);
    expect((await p.http("GET", "/api/auth/onedrive/token")).body).toEqual({ access_token: "fresh" });
    expect(asked).toHaveLength(1);                          // the second time it's still good
  });

  it("can't be used when it can't be renewed", async () => {
    const p = await user(), q = await user();
    await link(p, "onedrive", { expired: true });
    cloud["login.microsoftonline.com"] = { status: 400, body: { error: "invalid_grant" } };
    expect((await p.http("GET", "/api/auth/onedrive/token")).status).toBe(404);
    await link(q, "google", { expired: true, refresh: null });
    expect((await q.http("GET", "/api/auth/google/token")).status).toBe(404);
  });

  it("is linked only by whoever started, once, and for the provider they started", async () => {
    const p = await user();
    const start = async (provider: string) => {
      const r = await realFetch(await urlOf(`/api/auth/${provider}/start`),
        { redirect: "manual", headers: { Cookie: [...p.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
      expect(r.status).toBe(302);
      return new URL(r.headers.get("location")!).searchParams.get("state")!;
    };
    const back = async (path: string) =>
      (await realFetch(await urlOf(path), { redirect: "manual" })).headers.get("location")!;

    expect(await back("/api/auth/callback?state=made-up&code=c")).toContain("linkError=onedrive");
    expect(await back(`/api/auth/callback?state=${await start("google")}&code=c`)).toContain("linkError=onedrive");

    cloud["login.microsoftonline.com"] = { body: { access_token: "a1", expires_in: 3600, refresh_token: "r1" } };
    const state = await start("onedrive");
    expect(await back(`/api/auth/callback?state=${state}&code=c`)).toContain("linked=onedrive");
    expect((await p.http("GET", "/api/auth/onedrive/status")).body.linked).toBe(true);
    expect(await back(`/api/auth/callback?state=${state}&code=c`)).toContain("linkError=onedrive");
  });
});

describe("a file in the cloud", () => {
  it("is checked before it's added", async () => {
    const p = await user();
    const bad = () => p.http("POST", "/api/media/add", item({ provider: "google", link: "file-1" }));
    expect((await bad()).status).toBe(400);                 // not linked
    await link(p, "google");
    cloud["drive/v3/files/file-1"] = { status: 404, body: {} };
    expect((await bad()).status).toBe(400);                 // not there
    cloud["drive/v3/files/file-1"] = { body: { mimeType: "video/mp4", size: String(30 * 1024 * 1024) } };
    expect((await bad()).status).toBe(400);                 // too big
    cloud["drive/v3/files/file-1"] = { body: { mimeType: "image/png" } };
    expect((await bad()).status).toBe(200);
    expect(asked.at(-1)!.auth).toBe("Bearer access");
    expect((await p.http("POST", "/api/media/add", item({ provider: "google", link: "../../about" }))).status).toBe(400);

    await link(p, "onedrive");
    cloud["graph.microsoft.com"] = { body: { file: { mimeType: "image/png" } } };
    await add(p, { provider: "onedrive", link: "item!1" });
    cloud["graph.microsoft.com"] = { body: { folder: {} } };
    expect((await p.http("POST", "/api/media/add", item({ provider: "onedrive", link: "folder!1" }))).status).toBe(400);
  });

  it("is shown with its owner's account, safely", async () => {
    const me = await user(), friend = await user();
    await befriend(me, friend);
    await link(friend, "google");
    cloud["drive/v3/files/pic"] = { type: "image/png", body: "PNG" };
    const id = await libraryItem(friend);
    await query("UPDATE user_assets SET provider = 'google', link = 'https://drive.google.com/file/d/pic/view', share_rule = 'friends' WHERE asset_id = ?", [id]);
    const r = await me.http("GET", `/api/media/asset/${id}/preview`);
    expect(r).toMatchObject({ status: 200, body: "PNG" });
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
    expect(asked[0]!.auth).toBe("Bearer access");

    cloud["drive/v3/files/pic"] = { type: "text/html", body: "<script>" };
    expect((await me.http("GET", `/api/media/asset/${id}/preview`)).status).toBe(415);
    cloud["drive/v3/files/pic"] = { status: 500, body: "boom" };
    expect((await me.http("GET", `/api/media/asset/${id}/preview`)).status).toBe(502);
  });

  it("opens as a PDF only where sheets are read", async () => {
    const p = await user();
    await link(p, "onedrive");
    cloud["graph.microsoft.com"] = { type: "application/pdf", body: "%PDF" };
    const id = await libraryItem(p, "pdf");
    await query("UPDATE user_assets SET provider = 'onedrive', link = 'doc' WHERE asset_id = ?", [id]);
    const r = await p.http("GET", `/api/media/asset/${id}/preview`);
    expect([r.status, r.headers.get("content-type"), r.headers.get("content-disposition")]).toEqual([200, "application/pdf", "inline"]);
    expect((await p.http("GET", "/api/media/preview?provider=onedrive&link=doc")).status).toBe(415);
  });

  it("opens as JSON from the library only (a master's effects)", async () => {
    const p = await user();
    await link(p, "onedrive");
    cloud["graph.microsoft.com"] = { type: "text/plain", body: '{"format":"criticaltable-effects"}' };
    const id = await libraryItem(p, "json");
    await query("UPDATE user_assets SET provider = 'onedrive', link = 'effects.json' WHERE asset_id = ?", [id]);
    const r = await p.http("GET", `/api/media/asset/${id}/preview`);
    expect([r.status, r.headers.get("content-type")]).toEqual([200, "application/json"]);
    expect(r.body).toEqual({ format: "criticaltable-effects" });
    expect((await p.http("GET", "/api/media/preview?provider=onedrive&link=effects.json")).status).toBe(415);
    cloud["graph.microsoft.com"] = { type: "text/html", body: "<p>notes</p>" };                 // a web page isn't one
    expect((await p.http("GET", `/api/media/asset/${id}/preview`)).status).toBe(415);
  });

  it("can be previewed before it's saved, with your own account only", async () => {
    const p = await user();
    expect((await p.http("GET", "/api/media/preview?provider=google&link=x")).status).toBe(409);      // not linked
    expect((await p.http("GET", "/api/media/preview?provider=ftp&link=x")).status).toBe(400);
    expect((await p.http("GET", "/api/media/preview?provider=google")).status).toBe(400);
    await link(p, "google");
    cloud["drive/v3/files/x"] = { type: "image/jpeg", body: "JPG" };
    expect(await p.http("GET", "/api/media/preview?provider=google&link=x")).toMatchObject({ status: 200, body: "JPG" });
  });

  it("a link to a private address is never fetched", async () => {
    const p = await user();
    for (const l of ["https://127.0.0.1/a.png", "https://localhost/a.png", "http://example.test/a.png"])
      expect((await p.http("GET", `/api/media/preview?provider=link&link=${encodeURIComponent(l)}`)).status).toBe(500);
    expect(asked).toEqual([]);
  });

  it("on a table reaches only the people there, once someone saved it", async () => {
    const owner = await user(), stranger = await user();
    const t = await table(owner);
    await owner.enter(t);
    const assetId = "c".repeat(64);
    const get = (p: Person, id = assetId) => p.http("GET", `/api/session-asset/${t}/${id}`);
    expect((await get(owner)).status).toBe(404);
    await owner.ack("token:add", { asset: { assetId, name: "a", mime: "image/png", size: 1 } });
    expect((await get(owner)).status).toBe(404);            // on the table, but saved nowhere

    await link(owner, "google");
    const lib = await libraryItem(owner);
    await query("UPDATE user_assets SET provider = 'google', link = 'map' WHERE asset_id = ?", [lib]);
    cloud["drive/v3/files/map"] = { type: "image/png", body: "MAP" };
    owner.socket.emit("asset:source", { assetId, lib });
    await vi.waitFor(async () => expect(await get(owner)).toMatchObject({ status: 200, body: "MAP" }));
    expect((await get(stranger)).status).toBe(403);
    expect((await get(owner, "nope")).status).toBe(400);

    await query("DELETE FROM user_assets WHERE asset_id = ?", [lib]);
    expect((await get(owner)).status).toBe(404);
  });
});

/** The full address of a page of the test server. */
async function urlOf(path: string) { return address() + path; }

describe("removing a file that's in use", () => {
  const sheet = async (p: Person) => {
    const asset = await add(p, { file_type: "json", file_extension: "json" });
    const { body } = await p.http("POST", "/api/characters", { name: "Lia" });
    await p.http("POST", `/api/characters/${body.character.id}/files`, { asset });
    return { asset, character: body.character.id as number };
  };
  it("only takes it off the library; the sheet stays, and adding it again brings it back", async () => {
    const p = await user(), link = `https://example.test/${unique("f")}.json`;
    const asset = await add(p, { file_type: "json", file_extension: "json", link, share_rule: "all" });
    const id = (await p.http("POST", "/api/characters", { name: "Lia" })).body.character.id;
    await p.http("POST", `/api/characters/${id}/files`, { asset });
    await p.http("PATCH", `/api/characters/${id}/values/${asset}`, { values: { a: "1" } });
    expect((await p.http("POST", "/api/media/delete", { asset_id: asset })).status).toBe(200);
    expect(await list(p)).toEqual([]);
    const mine = (await p.http("GET", "/api/characters")).body.characters;
    expect(mine[0].files).toMatchObject([{ id: asset }]);
    expect((await p.http("GET", `/api/characters/${id}/values/${asset}`)).body.values).toEqual({ a: "1" });
    expect(await query("SELECT share_rule FROM user_assets WHERE asset_id = ?", [asset])).toEqual([{ share_rule: "private" }]);
    expect(await add(p, { file_type: "json", file_extension: "json", link })).toBe(asset);
    expect((await list(p)).map(a => a.asset_id)).toEqual([asset]);
  });
  it("one a table of theirs mentions too; one nothing uses is gone", async () => {
    const p = await user(), used = await add(p), free = await add(p), t = await table(p);
    await query("INSERT INTO session_handouts (session_id, title, body, asset) VALUES (?, 'x', '', ?)", [t, JSON.stringify({ lib: used })]);
    for (const id of [used, free]) expect((await p.http("POST", "/api/media/delete", { asset_id: id })).status).toBe(200);
    expect(await query("SELECT asset_id FROM user_assets WHERE user_id = ?", [p.id])).toEqual([{ asset_id: used }]);
  });
  it("someone else's character isn't enough to touch it", async () => {
    const p = await user(), other = await user(), { asset } = await sheet(p);
    expect((await other.http("POST", "/api/media/delete", { asset_id: asset })).status).toBe(404);
    expect(await list(p)).toHaveLength(1);
  });
});
