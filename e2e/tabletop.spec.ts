// The tabletop itself: moving and zooming it, the map, dragging tokens, the ruler, and files going from player to player.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated, sql, closePanel, tokenForm, mapTools, systemTab } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const tab = async (page: Page, name: string) => {
  if (await page.locator(".session-drawer").isHidden()) await page.locator(".menu-open-button").click();
  await page.getByRole("tab", { name }).click();
};
async function putMap(page: Page, width = 700, height = 490) {
  await mapTools(page);
  await page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "map.png", mimeType: "image/png", buffer: png(width, height) });
  await expect(page.locator("#mapImage")).toBeVisible();
  await expect(page.locator(".grid-panel")).toBeVisible();
  await closePanel(page);
}
async function putToken(page: Page, name: string) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await page.locator(".td-place").click();
  await expect(token(page, name)).toBeVisible();
  await closePanel(page);
}
const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
const at = (page: Page, name: string) => token(page, name).evaluate(e => ({ x: parseFloat((e as HTMLElement).style.left), y: parseFloat((e as HTMLElement).style.top) }));
const label = (page: Page) => page.locator(".ruler-label:visible");

/** How the table lies in the window. */
const view = (page: Page) => page.locator("#tabletop").evaluate(e => {
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, scale: r.width / (e as HTMLElement).offsetWidth };
});
/** The spot of the table under a point of the window. */
const spot = async (page: Page, x: number, y: number) => { const v = await view(page); return { x: (x - v.x) / v.scale, y: (y - v.y) / v.scale }; };
const pan = async (page: Page, dx: number, dy: number, from = { x: 300, y: 750 }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2);
  await page.mouse.move(from.x + dx, from.y + dy);
  await page.mouse.up();
};

test.describe("moving around", () => {
  test("dragging the table moves it, and only while you hold it", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await putMap(page);
    await pan(page, 120, -60);
    expect(await view(page)).toMatchObject({ x: 120, y: -60, scale: 1 });
    await page.mouse.move(100, 100);
    expect(await view(page)).toMatchObject({ x: 120, y: -60 });
    await page.getByRole("button", { name: "Recenter the map" }).click();
    expect(await view(page)).toMatchObject({ x: 0, y: 0, scale: 1 });
  });

  test("the wheel zooms, and what's under the mouse stays there", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await putMap(page);
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(1.1);
    const first = await spot(page, 400, 300);
    expect([first.x, first.y].map(Math.round)).toEqual([400, 300]);
    await pan(page, 150, -90);                              // also after the table was moved
    await page.mouse.move(500, 350);
    const before = await spot(page, 500, 350);
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(1.3);
    const after = await spot(page, 500, 350);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 100);
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(0.2);       // not smaller than that
  });

  test("the map fits the window, and zooming and moving go on from there", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await putMap(page, 700, 490);
    await page.getByRole("button", { name: "Fit map to width" }).click();
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(2);         // 1400 / 700
    await page.mouse.move(600, 400);
    const before = await spot(page, 600, 400);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(2.1);
    const after = await spot(page, 600, 400);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
    await page.getByRole("button", { name: "Fit map to height" }).click();
    await expect.poll(async () => (await view(page)).scale).toBeCloseTo(900 / 490);
    await pan(page, 30, 40);
    expect(await view(page)).toMatchObject({ x: 30, y: 40 });
    expect((await view(page)).scale).toBeCloseTo(900 / 490);                          // it doesn't jump back
  });
});

test.describe("dragging a token", () => {
  test("snaps to the grid, or stays where you drop it with Alt; also zoomed and moved", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await putToken(gm.page, "Orc");
    const drag = async (dx: number, dy: number, alt = false) => {
      const b = (await token(gm.page, "Orc").boundingBox())!;
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      await gm.page.mouse.move(x, y);
      await gm.page.mouse.down();
      await gm.page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 });
      await gm.page.mouse.move(x + dx, y + dy, { steps: 3 });
      if (alt) await gm.page.keyboard.down("Alt");
      await gm.page.mouse.up();
      if (alt) await gm.page.keyboard.up("Alt");
    };
    const start = await at(gm.page, "Orc");
    await drag(80, 0);
    expect(await at(gm.page, "Orc")).toEqual({ x: start.x + 70, y: start.y });
    await drag(25, 10, true);
    expect(await at(gm.page, "Orc")).toEqual({ x: start.x + 95, y: start.y + 10 });
    await expect.poll(() => at(ann.page, "Orc")).toEqual({ x: start.x + 95, y: start.y + 10 });
    await pan(gm.page, 60, -200, { x: 200, y: 800 });
    await gm.page.mouse.move(100, 100);
    for (let i = 0; i < 5; i++) await gm.page.mouse.wheel(0, -100);                   // 150 %
    await expect.poll(async () => (await view(gm.page)).scale).toBeCloseTo(1.5);
    await drag(210, 0);                                                               // 140 table pixels
    expect(await at(gm.page, "Orc")).toEqual({ x: start.x + 210, y: start.y });       // 95 + 140 → the nearest cell
    expect((await view(gm.page)).scale).toBeCloseTo(1.5);                             // the table itself didn't move
    await drag(1, 1);                                                                 // a click isn't a move
    expect(await at(gm.page, "Orc")).toEqual({ x: start.x + 210, y: start.y });
  });

  test("someone else's change while you drag doesn't end the drag", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const master = await seated(browser, table, "master");
    await putToken(gm.page, "Orc");
    const start = await at(gm.page, "Orc");
    const b = (await token(gm.page, "Orc").boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await gm.page.mouse.move(x, y);
    await gm.page.mouse.down();
    await gm.page.mouse.move(x + 60, y, { steps: 4 });
    await token(master.page, "Orc").dblclick();
    await master.page.locator(".tc-name").fill("Orc king");
    await master.page.locator(".tc-name").press("Tab");
    await expect(token(gm.page, "Orc king")).toBeVisible();
    await gm.page.mouse.move(x + 140, y, { steps: 4 });
    await gm.page.mouse.up();
    expect(await at(gm.page, "Orc king")).toEqual({ x: start.x + 140, y: start.y });
    await expect.poll(() => at(master.page, "Orc king")).toEqual({ x: start.x + 140, y: start.y });
  });
});

test.describe("the ruler", () => {
  test("shows how far, with the turns you mark, to everyone; then it goes away", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await putToken(gm.page, "Orc");
    const b = (await token(gm.page, "Orc").boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await gm.page.mouse.move(x, y);
    await gm.page.mouse.down();
    await gm.page.mouse.move(x + 140, y, { steps: 5 });
    await expect(label(gm.page)).toHaveText("10 ft2 cells");
    await gm.page.keyboard.press("Space");
    await gm.page.mouse.move(x + 140, y + 70, { steps: 5 });
    await expect(label(gm.page)).toHaveText("15 ft3 cells");                          // 2 across, then 1 down
    await expect(gm.page.locator(".ruler:visible .ruler-turn")).toHaveCount(1);
    await expect(label(ann.page)).toHaveText(`15 ft3 cells · ${gm.name}`);
    await expect(ann.page.locator(".ruler:visible")).toHaveClass(/ruler-other/);
    await gm.page.mouse.up();
    for (const p of [gm, ann]) await expect(label(p.page)).toHaveCount(0, { timeout: 6000 });
  });

  test("adds up the arrow keys; a step back shortens it; deselecting hides it", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await putToken(gm.page, "Orc");
    await token(gm.page, "Orc").click();
    for (const k of ["ArrowRight", "ArrowRight", "ArrowDown"]) await gm.page.keyboard.press(k);
    await expect(label(gm.page)).toHaveText("15 ft3 cells");
    await gm.page.keyboard.press("ArrowUp");
    await expect(label(gm.page)).toHaveText("10 ft2 cells");
    await expect(label(ann.page)).toContainText("10 ft2 cells");
    await gm.page.mouse.click(250, 800);
    for (const p of [gm, ann]) await expect(label(p.page)).toHaveCount(0);
  });

  test("on diamonds and hexagons a token stands in a cell's middle, and the arrows go from cell to cell", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await putMap(page);
    const face = () => token(page, "Orc").locator(".token-face").evaluate(e => (e as HTMLElement).offsetWidth);
    await mapTools(page);
    await page.locator(".gp-type").selectOption("isometric");
    await expect(page.locator(".gp-height")).toHaveValue("35");                     // 70 × 35 diamonds
    await closePanel(page);
    await putToken(page, "Orc");
    expect(await face()).toBe(53);                                                   // between the diamond's 70 and 35
    const middle = async () => { const p = await at(page, "Orc"); return [(p.x + 35) / 70 + (p.y + 17.5) / 35, (p.y + 17.5) / 35 - (p.x + 35) / 70]; };
    const half = (v: number) => Math.abs(v - Math.floor(v) - 0.5) < 0.01;
    expect((await middle()).every(half)).toBe(true);
    const start = await at(page, "Orc");
    await token(page, "Orc").click();
    await page.keyboard.press("ArrowRight");                                        // along a side: down and to the right
    expect(await at(page, "Orc")).toEqual({ x: start.x + 35, y: start.y + 17.5 });
    await page.keyboard.press("ArrowUp");                                           // up and to the right
    expect(await at(page, "Orc")).toEqual({ x: start.x + 70, y: start.y });
    await expect(label(page)).toHaveText("10 ft2 cells");
    await page.mouse.click(250, 800);
    await mapTools(page);
    await page.locator(".gp-type").selectOption("hex");
    await closePanel(page);
    await token(page, "Orc").click();
    await page.keyboard.press("ArrowDown");
    await expect(label(page)).toHaveText("5 ft1 cell");
    expect(Math.abs((await face()) - 35 * Math.sqrt(3))).toBeLessThan(1);           // to the hexagon's sides
    const p = await at(page, "Orc"), col = p.x / 52.5, row = p.y / (35 * Math.sqrt(3)) - (Math.round(col) % 2 ? 0.5 : 0);
    expect([col, row].every(v => Math.abs(v - Math.round(v)) < 0.01)).toBe(true);    // in the middle of a hexagon
  });

  test("follows the table's units and diagonals", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await putMap(gm.page, 1400, 900);
    await mapTools(gm.page);
    await systemTab(gm.page);
    await gm.page.getByLabel("Unit").selectOption("m");
    await gm.page.getByLabel("A diagonal counts as").selectOption("alternate");
    await expect.poll(async () => (await sql("SELECT g.diagonals FROM grid_settings g JOIN session_maps m USING (map_id) WHERE m.session_id = ?", [table]))[0]?.diagonals).toBe("alternate");
    await putToken(gm.page, "Orc");
    const b = (await token(gm.page, "Orc").boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await gm.page.mouse.move(x, y);
    await gm.page.mouse.down();
    await gm.page.mouse.move(x + 210, y + 210, { steps: 6 });
    await expect(label(gm.page)).toHaveText("6 m4 cells");                            // 3 diagonals: 1 + 2 + 1
    await gm.page.mouse.up();
  });
});

test.describe("files between players", () => {
  test("the map and tokens reach the others, and those who come later", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await putMap(gm.page);
    await putToken(gm.page, "Orc");
    const has = async (page: Page) => {
      await expect.poll(() => page.locator("#mapImage").evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBe(700);
      await expect.poll(() => token(page, "Orc").locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBe(40);
    };
    await has(ann.page);
    const bob = await seated(browser, table, "player", "Bob");
    await has(bob.page);
    await ann.page.reload();                                                          // now from its own copy
    await has(ann.page);
  });

  test("a file nobody here has is said so, and its token still works", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await putMap(gm.page);
    await putToken(gm.page, "Orc");
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.length).toBe(1);
    await gm.page.context().close();
    const late = await seated(browser, table, "master");
    await expect(late.page.locator(".toast")).toContainText("Could not load the map from the other players.");
    await expect(token(late.page, "Orc").locator(".token-missing")).toBeAttached();
    await token(late.page, "Orc").click();
    await late.page.keyboard.press("ArrowRight");
    await expect(label(late.page)).toContainText("5 ft");
  });

  test("a file that can't be shown leaves the map as it was, and says so", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await putMap(gm.page);
    await mapTools(gm.page);
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await expect(gm.page.getByText("That file can't be opened as a map.")).toBeVisible();
    expect(await gm.page.locator("#mapImage").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(700);
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "x.uvtt", mimeType: "", buffer: Buffer.from('{"image":"@@@"}') });
    await expect(gm.page.locator(".toast", { hasText: "The image inside this map file is damaged." })).toBeVisible();
    await expect.poll(async () => (await sql("SELECT background FROM session_maps WHERE session_id = ?", [table]))[0]?.background?.asset?.name).toBe("map.png");
  });

  test("the newest map wins, also when an older one arrives late", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    // the first map is slow to arrive at Ann's: 12 MB of noise, the second tiny
    await mapTools(gm.page);
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.concat([png(900, 900), Buffer.alloc(12_000_000, 7)]) });
    await expect(gm.page.locator("#mapImage")).toBeVisible();
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "small.png", mimeType: "image/png", buffer: png(300, 200) });
    await expect.poll(() => ann.page.locator("#mapImage").evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBe(300);
    await ann.page.waitForTimeout(4000);
    expect(await ann.page.locator("#mapImage").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  });
});
