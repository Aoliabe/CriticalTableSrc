// What the browser tests share: people with an account, their pages, and a picture that needs no network.
import crypto from "crypto";
import zlib from "zlib";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { connectToRunning } from "../apps/server/test/support/mysql";

export const PASSWORD = "correct horse 1";

/** A small red square. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8Dwn4GBgYFh1EDqGQgAnUUEBfSRzcsAAAAASUVORK5CYII=", "base64");

let n = 0;
export type Someone = { name: string; email: string; id: number; page: Page };

/** Script errors of the pages opened so far; check that it's empty. */
export const problems: string[] = [];

const contexts: BrowserContext[] = [];
/** Closes everyone's browser; open ones would slow the next tests down. Call after each test. */
export const leaveAll = async () => { await Promise.all(contexts.splice(0).map(c => c.close())); };

/** A fresh browser profile that never leaves this machine; every library file shows as the red square. */
export async function open(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext();
  contexts.push(context);
  await context.route(url => url.hostname !== "localhost", r => r.abort());   // Google / OneDrive scripts
  await context.route(/\/api\/(media\/(asset\/\d+\/)?preview|user\/\d+\/token-image)/, r => r.fulfill({ contentType: "image/png", body: PNG }));
  const page = await context.newPage();
  page.on("pageerror", e => problems.push(`${who}: ${e.message}`));
  return page;
}

/** Someone with a new account, logged in, on their profile. */
export async function person(browser: Browser, prefix = "Person", hash = ""): Promise<Someone> {
  const id = `${Date.now().toString(36)}${n++}`;
  const name = `${prefix} ${id}`, email = `${prefix.toLowerCase()}-${id}@example.test`;
  const page = await open(browser, name);
  const r = await page.request.post("/api/register", { data: { email, password: PASSWORD, displayName: name, terms: true } });
  expect(r.status()).toBe(200);
  const userId = (await r.json()).user_id as number;
  await page.addInitScript(([key, value]) => { if (!sessionStorage.getItem("in")) { localStorage.setItem(key!, value!); sessionStorage.setItem("in", "1"); } },
    ["ownerId", String(userId)]);
  await page.goto("/profile.html" + hash);
  await expect(page.locator("#user")).toContainText(name);
  return { name, email, id: userId, page };
}

export const post = async (p: Someone, path: string, data: object) => {
  const r = await p.page.request.post(path, { data });
  expect(r.status(), path).toBe(200);
  return r.json();
};

export async function befriend(a: Someone, b: Someone) {
  await post(a, "/api/friends/request-by-name", { friendName: b.name });
  await post(b, "/api/friends/respond", { requests: [{ fromId: a.id, accept: true }] });
}

/** A file in someone's library. */
export const asset = async (p: Someone, title: string, extra: object = {}): Promise<number> =>
  (await post(p, "/api/media/add", {
    provider: "link", link: `https://example.test/${encodeURIComponent(title)}-${n++}.png`, file_type: "image", share_rule: "private",
    title, file_extension: "png", ...extra,
  })).asset_id;

export async function sql(text: string, args: unknown[]) {
  const db = await connectToRunning("e2e");
  try { return (await db.query(text, args as any[]))[0] as any; } finally { await db.end(); }
}

// ---------------------------------------------------------------- at a table
/** A picture of that size, in one color. */
export function png(width: number, height: number, [r, g, b]: [number, number, number] = [40, 90, 60]): Buffer {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

/** A new table of `owner`. */
export async function newTable(owner: Someone, name = "The Table"): Promise<string> {
  const id = crypto.randomUUID();
  await sql("INSERT INTO sessions (session_id, name, user_id) VALUES (?, ?, ?)", [id, name, owner.id]);
  return id;
}
export const join = (p: Someone, table: string, role: string) =>
  sql("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, ?, 'accepted')", [p.id, table, role]);

/** Opens the table's page and waits until it's running. */
export async function sit(page: Page, table: string) {
  await page.goto(`/session.html?id=${table}`);
  await expect(page.locator(".menu-open-button")).toBeVisible();
  return page;
}

/** A new person at a table, with that role. */
export async function seated(browser: Browser, table: string, role: string, name = role): Promise<Someone> {
  const p = await person(browser, name[0]!.toUpperCase() + name.slice(1));
  await join(p, table, role);
  await sit(p.page, table);
  return p;
}

/** A new table, its owner sitting at it. */
export async function ownTable(browser: Browser): Promise<{ gm: Someone; table: string }> {
  const gm = await person(browser, "Gm");
  const table = await newTable(gm);
  await sit(gm.page, table);
  return { gm, table };
}

/** Where tokens are added: the Game master panel for those who run the table, Adventure for players. */
export async function tokenForm(page: Page) {
  await page.locator(".adventure-panel [role=tab]").first().waitFor({ state: "attached" });        // the role is known
  const runs = await page.locator(".master-open-button").count() > 0, side = runs ? "master" : "adventure";
  if (await page.locator(`.${side}-panel`).isHidden()) await page.locator(`.${side}-open-button`).click();
  await page.getByRole("tab", { name: runs ? "Tokens" : "Characters" }).click();
}
/** Closes the panel on the right, if one is open. */
export async function closePanel(page: Page) {
  const close = page.locator(".session-drawer, .adventure-panel, .notes-panel, .master-panel").filter({ visible: true }).locator(".drawer-head .drawer-close");
  if (await close.count()) await close.click();
}
async function masterTab(page: Page, name: string) {
  if (await page.locator(".master-panel").isHidden()) await page.locator(".master-open-button").click();
  await page.getByRole("tab", { name }).click();
}
/** The Maps tab of the Game master panel: maps, the grid, fog and vision. */
export const mapTools = (page: Page) => masterTab(page, "Maps");
/** Its System tab: the game, how it's measured, resources. */
export const systemTab = (page: Page) => masterTab(page, "System");
/** Its Social tab: members, invitations, the date. */
export const social = (page: Page) => masterTab(page, "Social");
