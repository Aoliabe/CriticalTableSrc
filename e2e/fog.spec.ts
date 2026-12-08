// The fog of war: drawn with the mouse by the master, black for players, and monsters under it unseen.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated, closePanel, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
async function putToken(page: Page, name: string) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await page.locator(".td-place").click();
  await expect(token(page, name)).toBeVisible();
  await closePanel(page);
}
/** How opaque the fog is over a point of the map, 0 to 255 (-1 when there is none). */
const fogAt = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const c = document.getElementById("fogCanvas") as HTMLCanvasElement | null;
  if (!c || c.hidden) return -1;
  const s = c.style, col = Math.floor((x! - parseFloat(s.left)) / (parseFloat(s.width) / c.width)), row = Math.floor((y! - parseFloat(s.top)) / (parseFloat(s.height) / c.height));
  return c.getContext("2d")!.getImageData(col, row, 1, 1).data[3]!;
}, [x, y]);
const covered = (page: Page, x: number, y: number, yes: boolean) => expect.poll(async () => { const a = await fogAt(page, x, y); return a > 240 ? "fog" : a < 15 ? "clear" : a; }, `${x},${y}`).toBe(yes ? "fog" : "clear");

test("covering, the four tools, undo, and what players see", async ({ browser }) => {
  test.setTimeout(90_000);
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page;
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Maps" }).click();
  await expect(gm.locator(".master-panel").getByText("No map yet.").last()).toBeVisible();
  await gm.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "cave.png", mimeType: "image/png", buffer: png(980, 840, [90, 110, 70]) });
  await expect(gm.locator(".grid-panel")).toBeVisible();
  await closePanel(gm);
  await putToken(gm, "Ogre");                                             // in the middle of the window: 700,450 -> cell 700..770
  await putToken(ann, "Nortella");
  await expect(token(ann, "Ogre")).toBeVisible();
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Maps" }).click();

  // everything covered: black for players, see-through for the master, and the monster is gone
  await gm.getByRole("button", { name: "Cover all" }).click();
  await expect(token(ann, "Ogre")).toHaveCount(0);
  await expect(token(ann, "Nortella")).toBeVisible();
  await expect(token(gm, "Ogre")).toHaveClass(/fogged/);
  await covered(ann, 500, 500, true);
  await expect(gm.locator("#fogCanvas")).toHaveClass(/see-through/);
  await expect(ann.locator("#fogCanvas")).not.toHaveClass(/see-through/);
  await gm.getByRole("button", { name: "See it as the players do" }).click();
  await expect(gm.locator("#fogCanvas")).not.toHaveClass(/see-through/);
  await gm.getByRole("button", { name: "See it as the players do" }).click();

  // a rectangle reveals whole cells
  const drag = async (x1: number, y1: number, x2: number, y2: number, button: "left" | "right" = "left") => {
    await gm.mouse.move(x1, y1);
    await gm.mouse.down({ button });
    await gm.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 3 });
    await gm.mouse.move(x2, y2, { steps: 3 });
    await gm.mouse.up({ button });
  };
  await gm.getByRole("button", { name: "Rectangle" }).click();
  await drag(100, 160, 180, 190);
  await covered(ann, 95, 165, false);
  await covered(ann, 185, 185, false);
  await covered(ann, 240, 240, true);
  await covered(ann, 40, 165, true);
  // the same, covering (the closed eye), and back with Ctrl+Z
  await gm.getByRole("button", { name: "Cover", exact: true }).click();
  await drag(80, 150, 90, 160);
  await covered(ann, 95, 170, true);
  await gm.keyboard.press("Control+z");
  await covered(ann, 95, 170, false);
  await gm.getByRole("button", { name: "Reveal", exact: true }).click();

  // a polygon, closed with a double click; its corners catch the grid's
  await gm.getByRole("button", { name: "Polygon" }).click();
  const first = gm.locator("#fogOverlay circle.first");
  for (const [x, y] of [[352, 282], [560, 281], [561, 488]]) { await expect(first).toBeHidden(); await gm.mouse.click(x!, y!); }
  await expect(first).toBeVisible();                                      // a click there would close it
  if (process.env.SHOTS) { await gm.mouse.move(352, 489); await gm.screenshot({ path: `${process.env.SHOTS}/poly.png`, clip: { x: 250, y: 200, width: 400, height: 380 } }); }
  await gm.mouse.dblclick(352, 489);
  await covered(ann, 450, 400, false);
  await covered(ann, 320, 400, true);
  await expect(first).toBeHidden();

  // brush and eraser; the monster appears when uncovered
  await gm.getByRole("button", { name: "Eraser: takes fog away" }).click();
  if (process.env.SHOTS) { await gm.mouse.move(735, 455); await gm.screenshot({ path: `${process.env.SHOTS}/gm.png` }); }
  await drag(700, 450, 770, 480);
  await expect(token(ann, "Ogre")).toBeVisible();
  await expect(token(gm, "Ogre")).not.toHaveClass(/fogged/);
  if (process.env.SHOTS) { await ann.waitForTimeout(600); await ann.screenshot({ path: `${process.env.SHOTS}/ann.png` }); }
  await gm.getByRole("button", { name: "Brush: adds fog" }).click();
  await drag(440, 400, 470, 400);
  await covered(ann, 450, 400, true);
  await gm.getByRole("button", { name: "Undo", exact: true }).click();
  await covered(ann, 450, 400, false);

  // the right button still moves the table, and Escape stops
  const before = await gm.locator("#tabletop").evaluate(e => (e as HTMLElement).style.transform);
  await drag(300, 600, 340, 620, "right");
  expect(await gm.locator("#tabletop").evaluate(e => (e as HTMLElement).style.transform)).not.toBe(before);
  await gm.keyboard.press("Escape");
  await expect(gm.locator("body")).not.toHaveClass(/fog-tool/);
  await expect(gm.locator(".master-panel")).toBeVisible();

  // kept after a reload; another map has none; then all of it goes
  await ann.reload();
  await covered(ann, 900, 800, true);
  await covered(ann, 450, 400, false);
  await gm.getByRole("button", { name: "Reveal all" }).click();
  await gm.locator(".inline-confirm").getByRole("button", { name: "Reveal" }).click();
  await covered(ann, 900, 800, false);
  await expect(ann.locator("#fogCanvas")).toBeHidden();
});
