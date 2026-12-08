// Vision: the master says how far each character sees, and how much light there is; players see no further.
import { test, expect, type Page } from "@playwright/test";
import { closePanel, leaveAll, mapTools, ownTable, png, problems, seated, tokenForm } from "./support";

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
/** How black it is there (0 to 255), in table pixels; -1: nothing is. */
const blackAt = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const c = document.getElementById("sightCanvas") as HTMLCanvasElement | null;
  if (!c || c.hidden) return -1;
  const k = c.width / parseFloat(c.style.width);
  return c.getContext("2d")!.getImageData(Math.floor(x! * k), Math.floor(y! * k), 1, 1).data[3]!;
}, [x, y]);
const look = (page: Page, x: number, y: number, what: "black" | "seen") =>
  expect.poll(async () => { const a = await blackAt(page, x, y); return a > 240 ? "black" : a < 15 ? "seen" : a; }, `${x},${y}`).toBe(what);

test("how far characters see, in each light, alone or together", async ({ browser }) => {
  test.setTimeout(90_000);
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page, bob = (await seated(browser, table, "player", "bob")).page;
  await mapTools(gm);
  await expect(gm.getByText("No characters on this map.")).toBeVisible();
  await gm.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "cave.png", mimeType: "image/png", buffer: png(1400, 910, [90, 110, 70]) });
  await expect(gm.locator(".grid-panel")).toBeVisible();
  await closePanel(gm);
  await putToken(ann, "Dwarf");                                           // in the middle of the window: 700,420
  await putToken(bob, "Human");
  await putToken(gm, "Rat");
  const move = async (page: Page, name: string, dx: number, dy: number) => {
    const b = (await token(page, name).boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  const corner = await token(gm, "Rat").evaluate(e => ({ x: parseFloat((e as HTMLElement).style.left), y: parseFloat((e as HTMLElement).style.top) }));
  const cell = (n: number) => corner.x + n * 70 + 35, y = corner.y + 35;
  await move(gm, "Rat", -280, 0);                                         // 4 cells to the left
  await move(bob, "Human", 490, 0);                                       // 7 cells to the right
  for (const p of [ann, bob]) await expect(token(p, "Rat")).toBeVisible();

  await mapTools(gm);
  const set = async (what: string, v: string) => { await gm.getByLabel(what, { exact: true }).fill(v); await gm.getByLabel(what, { exact: true }).press("Enter"); };
  await set("Darkness: Dwarf", "25");
  await set("Darkness: Human", "5");
  await set("Twilight: Human", "35");
  await expect(gm.getByLabel("Darkness: Dwarf")).toHaveValue("25");
  for (const p of [ann, bob, gm]) expect(await blackAt(p, 10, 10)).toBe(-1);

  // dark: each their own
  await gm.getByRole("button", { name: "Darkness" }).click();
  await expect(gm.getByRole("button", { name: "Darkness" })).toHaveAttribute("aria-pressed", "true");
  await expect(token(bob, "Rat")).toHaveCount(0);
  await expect(token(ann, "Rat")).toBeVisible();
  await expect(token(ann, "Human")).toBeVisible();                        // other characters always
  await look(ann, cell(0), y, "seen");
  await look(ann, cell(-5), y, "seen");
  await look(ann, cell(7), y, "black");
  await look(bob, cell(7), y, "seen");
  await look(bob, cell(0), y, "black");
  expect(await blackAt(gm, 10, 10)).toBe(-1);                             // the master sees everything, or as players do
  await gm.getByRole("button", { name: "See it as the players do" }).click();
  await look(gm, cell(7), y, "seen");
  await look(gm, cell(0), y, "seen");
  await look(gm, cell(4), y - 350, "black");
  if (process.env.SHOTS) { await gm.waitForTimeout(500); await gm.screenshot({ path: `${process.env.SHOTS}/gm.png` }); await ann.screenshot({ path: `${process.env.SHOTS}/ann.png` }); }
  await gm.getByRole("button", { name: "See it as the players do" }).click();

  // walking on, the circle comes along
  await move(ann, "Dwarf", 210, 0);
  await expect(token(ann, "Rat")).toHaveCount(0);
  await look(ann, cell(8), y, "seen");
  await look(ann, cell(-5), y, "black");
  await move(ann, "Dwarf", -210, 0);
  await expect(token(ann, "Rat")).toBeVisible();

  // together, and in another light
  await gm.getByLabel("Whose sight players get").selectOption("The whole party's sight");
  await expect(token(bob, "Rat")).toBeVisible();
  await look(bob, cell(0), y, "seen");
  await gm.getByLabel("Whose sight players get").selectOption("Only their own sight");
  await expect(token(bob, "Rat")).toHaveCount(0);
  await gm.getByRole("button", { name: "Twilight" }).click();
  await look(bob, cell(1), y, "seen");
  await expect.poll(() => blackAt(ann, 10, 10)).toBe(-1);                 // the dwarf has no limit in twilight
  await bob.reload();
  await look(bob, cell(-5), y, "black");
  await gm.getByRole("button", { name: "Normal light" }).click();
  await expect(token(bob, "Rat")).toBeVisible();
  await expect.poll(() => blackAt(bob, 10, 10)).toBe(-1);
});
