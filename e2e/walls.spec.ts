// Walls drawn on a map go with it: mirrored or moved, the map takes its walls along, and they're there again after a reload.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const tab = (page: Page, name: string) => page.locator(".scene-panel").getByRole("tab", { name, exact: true }).click();
/** The walls as the overlay draws them, in table pixels. */
const walls = (page: Page) => page.locator("#sceneOverlay line").evaluateAll(ls => ls.map(l => ["x1", "y1", "x2", "y2"].map(k => Number(l.getAttribute(k)))));
/** Where the map lies, in table pixels. */
const box = (page: Page) => page.locator("#pictures .picture").evaluate((el: HTMLElement) => ({ x: parseFloat(el.style.left), w: parseFloat(el.style.width) }));

test("walls go with the map they're drawn on", async ({ browser }) => {
  const { gm: { page } } = await ownTable(browser);
  await page.getByRole("button", { name: "Scene", exact: true }).click();
  await tab(page, "Maps");
  await page.locator('.scene-panel .map-add ~ input[type="file"]').setInputFiles({ name: "cave.png", mimeType: "image/png", buffer: png(400, 200, [60, 40, 30]) });
  await expect.poll(async () => (await box(page)).w).toBe(400);

  // a wall across the map's left part
  await tab(page, "Perception");
  await page.getByRole("button", { name: /^Line:/ }).click();
  const on = (await page.locator("#pictures .picture").boundingBox())!;
  await page.mouse.click(on.x + on.width * 0.6, on.y + on.height * 0.3);
  await page.mouse.click(on.x + on.width * 0.6, on.y + on.height * 0.7);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await walls(page)).length).toBe(1);
  const [drawn] = await walls(page), { x, w } = await box(page);

  // mirrored: the wall goes to the other side of the map
  await tab(page, "Maps");
  await page.locator(".picture-row .map-thumb").click();
  await page.getByRole("button", { name: "Mirror horizontally" }).click();
  await tab(page, "Perception");
  const mirrored = [2 * x + w - drawn![0]!, drawn![1]!, 2 * x + w - drawn![2]!, drawn![3]!];
  await expect.poll(() => walls(page)).toEqual([mirrored]);

  // and it's what the server keeps
  await page.reload();
  await page.getByRole("button", { name: "Scene", exact: true }).click();
  await tab(page, "Perception");
  await expect.poll(() => walls(page)).toEqual([mirrored]);
});
