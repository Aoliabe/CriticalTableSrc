// Several maps: prepared alone, shown to the players with whom the master chooses, and tokens dragged from one to another.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated, closePanel, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
async function putToken(page: Page, name: string, color: [number, number, number]) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, color) });
  await page.locator(".td-place").click();
  await expect(token(page, name)).toBeVisible();
  await closePanel(page);
}
const mapWidth = (page: Page) => page.locator("#mapImage").evaluate((i: HTMLImageElement) => (i.style.display === "none" ? 0 : i.naturalWidth));

test("a map is prepared while the players are on another, then shown", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page, bob = (await seated(browser, table, "player", "bob")).page;
  await putToken(ann, "Nortella", [150, 60, 160]);
  await putToken(bob, "Boris", [60, 60, 200]);
  await putToken(gm, "Wolf", [90, 90, 110]);
  await expect(token(gm, "Boris")).toBeVisible();

  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Maps" }).click();
  const row = (name: string) => gm.locator(".map-row").filter({ has: gm.locator(`input[value="${name}"]`) });
  const chips = (name: string) => row(name).locator(".map-tokens .turn-face");
  await expect(gm.locator(".map-row")).toHaveCount(1);
  await expect(chips("Map 1")).toHaveCount(3);

  // a new one: only the master goes there
  await gm.locator('.map-add ~ input[type="file"]').setInputFiles({ name: "dark_cave.png", mimeType: "image/png", buffer: png(900, 600, [60, 40, 30]) });
  await expect(gm.locator(".elsewhere")).toContainText("dark cave");
  await expect.poll(() => mapWidth(gm)).toBe(900);
  await expect(gm.locator(".token")).toHaveCount(0);
  await putToken(gm, "Bat", [40, 40, 40]);
  await expect(token(ann, "Nortella")).toBeVisible();
  await expect(token(ann, "Bat")).toHaveCount(0);
  expect(await mapWidth(ann)).toBe(0);
  await expect(ann.locator(".elsewhere")).toHaveCount(0);

  // back and forth
  await gm.getByRole("button", { name: "Go back" }).click();
  await expect(token(gm, "Wolf")).toBeVisible();
  await expect(token(gm, "Bat")).toHaveCount(0);
  await expect.poll(() => mapWidth(gm)).toBe(0);
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Maps" }).click();
  await row("dark cave").getByLabel("Map name").fill("Cave");
  await gm.keyboard.press("Enter");
  await expect(row("Cave")).toBeVisible();

  // a token dragged there, and back
  await chips("Map 1").filter({ has: gm.locator("xpath=self::*[@title='Wolf']") }).dragTo(row("Cave"));
  await expect(chips("Cave")).toHaveCount(2);
  await expect(token(ann, "Wolf")).toHaveCount(0);
  await row("Cave").locator('.turn-face[title="Wolf"]').dragTo(row("Map 1"));
  await expect(token(ann, "Wolf")).toBeVisible();

  // shown: everyone goes, but Boris was left behind
  await gm.getByRole("button", { name: "Show Cave to the players" }).click();
  await expect(gm.locator(".show-list input:checked")).toHaveCount(2);
  await gm.locator(".show-list label", { hasText: "Boris" }).locator("input").uncheck();
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/show.png` });
  await gm.getByRole("button", { name: "Show to the players", exact: true }).click();
  for (const p of [ann, bob, gm]) {
    await expect(token(p, "Bat")).toBeVisible();
    await expect(token(p, "Nortella")).toBeVisible();
    await expect.poll(() => mapWidth(p)).toBe(900);
    await expect(token(p, "Boris")).toHaveCount(0);
    await expect(token(p, "Wolf")).toHaveCount(0);
  }
  await expect(gm.locator(".elsewhere")).toHaveCount(0);
  await expect(row("Cave").locator(".map-live")).toBeVisible();
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/maps.png` });

  // after a reload too; players can't change the map any more
  await ann.reload();
  await expect(token(ann, "Nortella")).toBeVisible();
  await expect.poll(() => mapWidth(ann)).toBe(900);
  await ann.locator(".menu-open-button").click();
  await ann.getByRole("tab", { name: "Assets" }).click();
  await ann.locator('.drawer-form input[type="file"]').first().setInputFiles({ name: "x.png", mimeType: "image/png", buffer: png(50, 50) });
  await expect(ann.locator(".inline-confirm").getByRole("button", { name: "Token" })).toBeVisible();
  await expect(ann.locator(".inline-confirm").getByRole("button", { name: "Map" })).toHaveCount(0);

  // ordered: by the grip, by the row itself, with the keyboard
  const order = () => gm.locator(".map-row input").evaluateAll(l => l.map(i => (i as HTMLInputElement).value));
  await gm.getByRole("button", { name: "Move Cave" }).dragTo(row("Map 1"), { targetPosition: { x: 120, y: 4 } });
  await expect.poll(order).toEqual(["Cave", "Map 1"]);
  await row("Cave").dragTo(row("Map 1"), { sourcePosition: { x: 200, y: 4 }, targetPosition: { x: 120, y: 70 } });
  await expect.poll(order).toEqual(["Map 1", "Cave"]);
  const a = (await row("Map 1").boundingBox())!, b = (await row("Cave").boundingBox())!;       // into the gap, where the line is
  await gm.mouse.move(b.x + 200, b.y + 4);
  await gm.mouse.down();
  await gm.mouse.move(a.x + 120, a.y + 6, { steps: 5 });
  await expect(gm.locator(".map-row.drop-here")).toHaveCount(1);
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/drag.png`, clip: { x: 1060, y: 0, width: 340, height: 500 } });
  await gm.mouse.move(a.x + 120, a.y - 4, { steps: 2 });
  await gm.mouse.up();
  await expect.poll(order).toEqual(["Cave", "Map 1"]);
  await gm.getByRole("button", { name: "Move Cave" }).focus();
  await gm.keyboard.press("ArrowDown");
  await expect.poll(order).toEqual(["Map 1", "Cave"]);
  await gm.keyboard.press("ArrowUp");
  await expect.poll(order).toEqual(["Cave", "Map 1"]);
  await gm.getByRole("button", { name: "Look at Map 1" }).dragTo(row("Cave"));             // the picture isn't a handle
  await expect.poll(order).toEqual(["Cave", "Map 1"]);

  // a map is copied and deleted
  await gm.getByRole("button", { name: "Copy Cave" }).click();
  await expect(gm.locator(".map-row")).toHaveCount(3);
  await expect(chips("Cave copy")).toHaveCount(1);                                 // the bat; Nortella is only in one place
  await gm.getByRole("button", { name: "Delete Cave copy" }).click();
  await gm.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
  await expect(gm.locator(".map-row")).toHaveCount(2);
});
