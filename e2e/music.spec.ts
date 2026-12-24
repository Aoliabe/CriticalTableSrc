// Music: added by the master, heard by everyone at the same moment, and as loud as each one wants.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, open, ownTable, problems, seated, sit, sql, join, person } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

/** A hum that long. */
function wav(seconds: number, hertz = 220): Buffer {
  const rate = 8000, n = Math.round(rate * seconds), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * hertz * i) / rate)), 44 + i * 2);
  return b;
}
const song = (name: string, seconds: number, hertz?: number) => ({ name, mimeType: "audio/wav", buffer: wav(seconds, hertz) });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

/** What that page plays: remembered as it begins. */
const listen = (page: Page) => page.addInitScript(() => {
  const all: HTMLMediaElement[] = ((window as any).heard = []), play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { if (!all.includes(this)) all.push(this); return play.call(this); };
});
const now = (page: Page) => page.evaluate(() => {
  const a = ((window as any).heard as HTMLMediaElement[]).filter(x => !x.paused && x.src).at(-1);
  return a ? { at: a.currentTime, long: a.duration, loud: a.volume } : null;
});
const music = async (gm: Page) => { await gm.getByRole("button", { name: "Scene", exact: true }).click(); await gm.getByRole("tab", { name: "Music" }).click(); };
async function party(browser: Parameters<typeof ownTable>[0]) {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann");
  for (const p of [gm.page, ann.page]) { await listen(p); await p.reload(); await expect(p.locator(".menu-open-button")).toBeVisible(); await p.mouse.click(300, 300); }
  await music(gm.page);
  return { gm: gm.page, ann: ann.page, table };
}
const add = (gm: Page, ...files: ReturnType<typeof song>[]) => gm.locator('.map-add ~ input[type="file"]').first().setInputFiles(files);
const titles = (gm: Page) => gm.locator(".track-title").evaluateAll(all => all.map(x => (x as HTMLInputElement).value));

test("everyone hears it, where the table is in it", async ({ browser }) => {
  const { gm, ann, table } = await party(browser);
  await add(gm, song("the_inn.wav", 40), song("boss-fight.wav", 30, 330));
  await expect.poll(() => titles(gm)).toEqual(["the inn", "boss fight"]);
  await expect(gm.locator(".track-time")).toHaveText(["0:40", "0:30"]);
  await expect(ann.locator(".music-open-button")).toHaveCount(0);

  await gm.getByRole("button", { name: "Play the inn" }).click();
  for (const p of [gm, ann]) await expect.poll(async () => (await now(p))?.long).toBe(40);
  await expect(ann.locator(".music-open-button")).toBeVisible();
  await expect.poll(async () => { const [a, b] = await Promise.all([now(gm), now(ann)]); return Math.abs(a!.at - b!.at); }).toBeLessThan(0.3);

  await expect.poll(async () => (await now(gm))!.loud).toBeCloseTo(0.25, 1);                         // half of it, as ears hear it
  await shot(gm, "music-gm");

  // ann's own volume
  await ann.locator(".music-open-button").click();
  await ann.getByLabel("Your volume").fill("40");
  await expect.poll(async () => (await now(ann))!.loud).toBeCloseTo(0.04, 2);
  await shot(ann, "music-ann");
  await ann.getByRole("checkbox", { name: "Silent" }).check();
  await expect.poll(async () => (await now(ann))!.loud).toBe(0);
  await expect(ann.locator(".music-open-button")).toHaveClass(/silent/);
  await ann.getByRole("checkbox", { name: "Silent" }).uncheck();
  await expect(ann.locator("body")).not.toContainText("the inn");
  await ann.keyboard.press("Escape");
  await expect(ann.locator(".music-box")).toHaveCount(0);
  expect((await now(gm))!.loud).toBeCloseTo(0.25, 1);           // only hers

  // paused, elsewhere in it, and on
  await gm.locator(".player").getByRole("button", { name: "Pause" }).click();
  for (const p of [gm, ann]) await expect.poll(() => now(p)).toBeNull();
  await gm.getByLabel("Where it is").fill("25");
  await gm.getByLabel("Where it is").blur();
  await gm.locator(".player").getByRole("button", { name: "Play", exact: true }).click();
  for (const p of [gm, ann]) await expect.poll(async () => (await now(p))?.at ?? 0).toBeGreaterThan(25);

  // the next one; someone who comes late hears it too
  await gm.locator(".player").getByRole("button", { name: "Next" }).click();
  for (const p of [gm, ann]) await expect.poll(async () => (await now(p))?.long).toBe(30);
  const bob = await person(browser, "Bob");
  await join(bob, table, "player");
  await listen(bob.page);
  await sit(bob.page, table);
  await bob.page.mouse.click(300, 300);
  await expect.poll(async () => (await now(bob.page))?.long).toBe(30);
  await expect.poll(async () => Math.abs((await now(bob.page))!.at - (await now(ann))!.at)).toBeLessThan(0.8);

  await gm.getByRole("button", { name: "Stop" }).click();
  for (const p of [gm, ann, bob.page]) { await expect.poll(() => now(p)).toBeNull(); await expect(p.locator(".music-open-button")).toHaveCount(0); }
});

test("stop for me: only theirs stops, also at the next one, and it comes back where the table is", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await add(gm, song("the_inn.wav", 40), song("boss-fight.wav", 30, 330));
  await expect.poll(() => titles(gm)).toEqual(["the inn", "boss fight"]);
  await gm.getByRole("button", { name: "Play the inn" }).click();
  await expect.poll(async () => (await now(ann))?.long).toBe(40);

  await ann.locator(".music-open-button").click();
  await ann.getByRole("button", { name: "Stop for me" }).click();
  await expect.poll(() => now(ann)).toBeNull();
  await expect(ann.locator(".music-open-button")).toHaveClass(/silent/);
  expect((await now(gm))?.long).toBe(40);                       // the others hear it still

  await gm.locator(".player").getByRole("button", { name: "Next" }).click();
  await expect.poll(async () => (await now(gm))?.long).toBe(30);
  await ann.waitForTimeout(1000);
  expect(await now(ann)).toBeNull();

  await ann.getByRole("button", { name: "Play for me" }).click();
  await expect.poll(async () => (await now(ann))?.long).toBe(30);
  await expect.poll(async () => Math.abs((await now(gm))!.at - (await now(ann))!.at)).toBeLessThan(0.8);
});

test("the list: titles, order, one after the other, dropped on the table, and deleted", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await add(gm, song("one.wav", 2), song("two.wav", 20), { name: "letter.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect.poll(() => titles(gm)).toEqual(["one", "two"]);
  await expect(gm.getByText("letter.txt: Pick a music file.")).toBeVisible();

  await gm.getByRole("button", { name: "Play one" }).click();
  await expect.poll(async () => (await now(ann))?.long).toBe(2);
  await expect.poll(async () => (await now(ann))?.long).toBe(20);               // by itself
  await expect(gm.locator(".player-title")).toHaveText("two");

  await gm.locator(".track-title").first().fill("The first");
  await gm.locator(".track-title").first().press("Enter");
  await expect(gm.getByRole("button", { name: "Play The first" })).toBeVisible();
  await gm.getByRole("button", { name: "Move The first" }).focus();
  await gm.keyboard.press("ArrowDown");
  await expect.poll(() => titles(gm)).toEqual(["two", "The first"]);
  await gm.reload();
  await music(gm);
  await expect.poll(() => titles(gm)).toEqual(["two", "The first"]);

  // dropped anywhere on the table
  await gm.getByRole("tab", { name: "Maps" }).click();
  const data = await gm.evaluateHandle(bytes => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], "storm.wav", { type: "audio/wav" })); return d; }, [...wav(3)]);
  await gm.dispatchEvent("#viewport", "drop", { dataTransfer: data });
  await expect.poll(() => titles(gm)).toEqual(["two", "The first", "storm"]);
  await ann.dispatchEvent("#viewport", "drop", { dataTransfer: await ann.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["x"], "mine.mp3", { type: "audio/mpeg" })); return d; }) });
  await expect(ann.getByText("Only the owner, an admin or the master can play music.")).toBeVisible();

  await gm.getByRole("button", { name: "Delete two" }).click();
  await gm.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => titles(gm)).toEqual(["The first", "storm"]);
  await expect(gm.locator(".player")).toHaveCount(0);
  await expect.poll(() => now(ann)).toBeNull();
});

test("the tab has the table's name; the front page leads on", async ({ browser }) => {
  const { gm, table } = await ownTable(browser);
  await expect(gm.page).toHaveTitle("The Table");
  await sql("UPDATE sessions SET name = 'Curse of the Crypt' WHERE session_id = ?", [table]);
  await gm.page.reload();
  await expect(gm.page).toHaveTitle("Curse of the Crypt");
  await gm.page.goto("/");
  await expect(gm.page).toHaveURL(/profile\.html/);
  const stranger = await open(browser, "stranger");
  await stranger.goto("/");
  await expect(stranger.getByRole("link", { name: "Log in" }).first()).toBeVisible();
  await expect(stranger).toHaveURL(/5273\/$/);
});

/** Where YouTube's player says it is, by what it tells the page. */
const tubeAt = (page: Page) => page.evaluate(() => (window as any).tubeAt ?? 0);
const watchTube = (page: Page) => page.addInitScript(() => {
  window.addEventListener("message", e => {
    if (!/youtube/.test(e.origin)) return;
    try { const at = JSON.parse(e.data)?.info?.currentTime; if (typeof at === "number") (window as any).tubeAt = at; } catch { /* not that */ }
  });
});

const letYoutube = async (...pages: Page[]) => {
  for (const p of pages) await p.context().route(url => /(^|\.)(youtube\.com|ytimg\.com|googlevideo\.com|ggpht\.com|google\.com|gstatic\.com)$/.test(url.hostname), r => r.continue());
};

test("a YouTube link: everyone's page plays it with YouTube's player, which is seen", async ({ browser }) => {
  test.setTimeout(120_000);                                     // (YouTube, on the internet)
  const { gm, ann } = await party(browser);
  for (const p of [gm, ann]) { await watchTube(p); await p.reload(); await p.mouse.click(300, 300); }
  await music(gm);
  await letYoutube(gm, ann);
  await gm.locator(".maps").getByRole("button", { name: "Import from a link" }).click();
  await gm.locator("#linkInput").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s");
  await gm.locator("#importLinkBtn").click();
  await expect(gm.locator("#linkModal")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => titles(gm)).toEqual([expect.stringContaining("Never Gonna Give You Up")]);
  await expect(gm.locator(".track-time")).toHaveText([/^3:3\d$/]);

  await gm.getByRole("button", { name: /^Play / }).click();
  for (const p of [gm, ann]) {
    const box = p.locator(".youtube-box");
    await expect(box.locator("iframe")).toBeVisible({ timeout: 30_000 });
    expect(await box.evaluate(b => [b.clientWidth >= 198, b.clientHeight >= 198])).toEqual([true, true]);
  }
  await expect(ann.locator(".music-open-button")).not.toHaveClass(/youtube|missing/);
  for (const p of [gm, ann]) await expect.poll(() => tubeAt(p), { timeout: 30_000 }).toBeGreaterThan(1);           // it really plays
  await gm.getByLabel("Where it is").fill("100");
  await gm.getByLabel("Where it is").dispatchEvent("pointerup");
  for (const p of [gm, ann]) await expect.poll(() => tubeAt(p), { timeout: 30_000 }).toBeGreaterThan(99);
  await shot(gm, "music-youtube");
  await gm.locator(".player").getByRole("button", { name: "Stop" }).click();
  for (const p of [gm, ann]) await expect(p.locator(".youtube-box")).toHaveCount(0);
});

test("a YouTube handout: a large player for whom it's shown to; their music waits for it", async ({ browser }) => {
  test.setTimeout(75_000);                                      // (YouTube, on the internet)
  const { gm, ann } = await party(browser);
  await add(gm, song("the_inn.wav", 120));
  await gm.getByRole("button", { name: "Play the inn" }).click();
  await expect.poll(async () => (await now(ann))?.long, { timeout: 20_000 }).toBe(120);      // (it comes from gm's browser)
  await letYoutube(gm, ann);
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Handouts" }).click();
  await gm.getByRole("button", { name: "Import from a link" }).filter({ visible: true }).click();
  await gm.locator("#linkInput").fill("https://youtu.be/aqz-KE-bpKQ");
  await gm.locator("#importLinkBtn").click();
  await expect(gm.locator("#linkModal")).toHaveCount(0, { timeout: 30_000 });
  await gm.getByRole("button", { name: /^Show Big Buck Bunny/ }).click();
  await gm.locator(".show-map").getByRole("button", { name: "Show", exact: true }).click();

  const video = ann.locator(".fw-tube iframe");
  await expect(video).toBeVisible({ timeout: 30_000 });
  expect((await video.boundingBox())!.width).toBeGreaterThan(700);
  await expect.poll(() => now(ann)).toBeNull();
  expect((await now(gm))?.long).toBe(120);                      // only hers waits
  await shot(ann, "handout-youtube");

  await ann.locator(".fw").getByRole("button", { name: "Minimize" }).click();
  await expect.poll(async () => (await now(ann))?.long).toBe(120);
  await ann.getByTitle("Bring it back").click();
  await expect.poll(() => now(ann)).toBeNull();
  await ann.locator(".fw").getByRole("button", { name: "Close" }).click();
  await expect(video).toHaveCount(0);
  await expect.poll(async () => (await now(ann))?.long).toBe(120);
  await expect.poll(async () => Math.abs((await now(gm))!.at - (await now(ann))!.at)).toBeLessThan(0.8);
});
