// Handouts: made by the master, popping up for everyone or only for some, kept in their notes, and taken back.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const window = (page: Page, title: string) => page.getByRole("dialog", { name: title, exact: true });
const notes = async (page: Page) => { if (await page.locator(".notes-panel").isHidden()) await page.getByRole("button", { name: "Notes", exact: true }).click(); };

test("a picture for everyone, a letter for one", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = await seated(browser, table, "player", "ann"), bob = await seated(browser, table, "player", "bob");
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Handouts" }).click();
  await gm.locator('.map-add ~ input[type="file"]').first().setInputFiles({ name: "treasure_map.png", mimeType: "image/png", buffer: png(300, 200, [180, 150, 60]) });
  await expect(gm.locator(".handout-title")).toHaveText("treasure map");

  // for everyone
  await gm.getByRole("button", { name: "Show treasure map" }).click();
  await expect(gm.locator(".show-list input:checked")).toHaveCount(2);
  await gm.locator(".show-map").getByRole("button", { name: "Show", exact: true }).click();
  for (const p of [ann.page, bob.page]) {
    await expect(window(p, "treasure map").locator("img")).toBeVisible();
    await expect.poll(() => window(p, "treasure map").locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  }
  await expect(window(gm, "treasure map")).toHaveCount(0);
  const [out] = await Promise.all([bob.page.waitForEvent("popup"), window(bob.page, "treasure map").getByRole("button", { name: "In a window of its own" }).click()]);
  await expect.poll(() => out.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  await Promise.all([out.waitForEvent("close"), out.getByRole("button", { name: "Back to the table" }).click()]);
  await expect(window(bob.page, "treasure map").locator("img")).toBeVisible();
  await expect(gm.locator(".handout-who")).toHaveText("Everyone");
  if (process.env.SHOTS) { await gm.screenshot({ path: `${process.env.SHOTS}/gm.png` }); await ann.page.screenshot({ path: `${process.env.SHOTS}/ann.png` }); }

  // a letter, only for ann
  await gm.locator('.map-add ~ input[type="file"]').first().setInputFiles({ name: "letter.png", mimeType: "image/png", buffer: png(120, 160, [220, 210, 180]) });
  await gm.locator(".handout-title", { hasText: "letter" }).click();
  await gm.getByLabel("Title", { exact: true }).fill("A letter");
  await gm.getByLabel("Text", { exact: true }).fill("Meet me at dawn.");
  await expect(gm.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await gm.getByRole("button", { name: "Back to the handouts" }).click();
  await gm.getByRole("button", { name: "Show A letter" }).click();
  await gm.locator(".show-list label", { hasText: bob.name }).locator("input").uncheck();
  await gm.locator(".show-map").getByRole("button", { name: "Show", exact: true }).click();
  await expect(window(ann.page, "A letter").locator(".handout-text")).toHaveText("Meet me at dawn.");
  await expect(gm.locator(".handout-who").first()).toHaveText(ann.name);

  // closed, and found again in the notes; bob has only the map
  for (const t of ["A letter", "treasure map"]) await window(ann.page, t).getByRole("button", { name: "Close" }).click();
  await notes(ann.page);
  await ann.page.locator(".notes-shows").getByRole("button", { name: "Handouts" }).click();
  await expect(ann.page.locator(".note-row strong")).toHaveText(["A letter", "treasure map"]);
  await ann.page.locator(".note-row").last().click();
  await expect(window(ann.page, "treasure map")).toBeVisible();
  await notes(bob.page);
  await expect(bob.page.locator(".note-row strong")).toHaveText(["treasure map"]);

  // taken back
  await gm.getByRole("button", { name: "Take treasure map back" }).click();
  for (const p of [ann.page, bob.page]) await expect(window(p, "treasure map")).toHaveCount(0);
  await expect(bob.page.locator(".note-row")).toHaveCount(0);
  await expect(ann.page.locator(".note-row strong")).toHaveText(["A letter"]);

  // and from the profile
  await ann.page.goto("/profile.html#sessions");
  await ann.page.getByRole("button", { name: "Notes", exact: true }).click();
  await ann.page.locator(".note-row", { hasText: "A letter" }).click();
  await expect(ann.page.locator(".note-read")).toHaveText("Meet me at dawn.");
});
