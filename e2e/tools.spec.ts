// The tools of the Adventure panel: measuring, pointing, areas, drawing and erasing, as everyone sees them.
import { test, expect, type Page } from "@playwright/test";
import { closePanel, leaveAll, ownTable, png, problems, seated, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
async function tools(page: Page) {
  await page.getByRole("button", { name: "Adventure", exact: true }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
}
const pick = (page: Page, name: RegExp) => page.locator(".tool-row").getByRole("button", { name }).click();
async function drag(page: Page, [x1, y1]: [number, number], [x2, y2]: [number, number], during?: () => Promise<void>) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
  await page.mouse.move(x2, y2, { steps: 4 });
  await during?.();
  await page.mouse.up();
}
const view = (page: Page) => page.locator("#tabletop").evaluate(e => (e as HTMLElement).style.transform);
const drawings = (page: Page) => page.locator("#drawUnder > g, #drawOver > g");

/** A map of 14 x 12 cells, and a player there. */
async function party(browser: Parameters<typeof ownTable>[0]) {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann");
  await gm.page.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.page.getByRole("tab", { name: "Maps" }).click();
  await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "cave.png", mimeType: "image/png", buffer: png(980, 840, [90, 110, 70]) });
  await expect(gm.page.locator(".grid-panel")).toBeVisible();
  await closePanel(gm.page);
  await expect(ann.page.locator("#mapImage")).toBeVisible();
  return { gm: gm.page, ann: ann.page, annName: ann.name, gmName: gm.name, table };
}

test("the ruler, with corners, and pings; a tool stays on until it's stopped", async ({ browser }) => {
  const { gm, ann, annName, gmName } = await party(browser);
  await tools(ann);
  await pick(ann, /^Ruler/);
  const before = await view(ann);
  await drag(ann, [105, 105], [315, 105], async () => {                  // three cells
    await expect(ann.locator(".ruler-label:visible strong")).toHaveText("15 ft");
    await ann.keyboard.press(" ");
    await ann.mouse.move(315, 245, { steps: 4 });                        // and two down
    await expect(ann.locator(".ruler-label:visible strong")).toHaveText("25 ft");
    await expect(gm.locator(".ruler-label:visible strong")).toHaveText("25 ft");
    await expect(gm.locator(".ruler-label:visible span")).toContainText(annName);
    await shot(gm, "tools-ruler");
  });
  expect(await view(ann)).toBe(before);                                  // the table didn't move
  await expect(gm.locator(".ruler-label:visible")).toHaveCount(0);

  // the panel closes, and it's still on
  await closePanel(ann);
  await expect(ann.locator(".tool-on")).toBeVisible();
  await ann.keyboard.press("Escape");
  await expect(ann.locator(".tool-on")).toHaveCount(0);
  await drag(ann, [400, 400], [450, 420]);
  expect(await view(ann)).not.toBe(before);                              // the table again

  // holding the button is a ping
  await ann.mouse.move(400, 500);
  await ann.mouse.down();
  await expect(gm.locator(".ping span")).toHaveText(annName);
  await ann.mouse.up();
  await shot(gm, "tools-ping");
  await expect(gm.locator(".ping")).toHaveCount(0);

  // the master's: everyone looks there; and out of sight, at the edge
  await tools(gm);
  await pick(gm, /^Ping/);
  await gm.keyboard.down("Shift");
  await gm.mouse.click(350, 350);
  await gm.keyboard.up("Shift");
  await expect(ann.locator(".ping span")).toHaveText(gmName);
  const box = (await ann.locator(".ping").boundingBox())!, size = ann.viewportSize()!;
  expect(Math.abs(box.x - size.width / 2)).toBeLessThan(5);
  await drag(ann, [700, 700], [700, 100]);
  await drag(ann, [700, 700], [700, 100]);
  await gm.mouse.click(350, 350);
  await expect(ann.locator(".ping-edge:visible")).toHaveCount(1);
  await ann.locator(".ping-edge:visible").click();
  await expect(ann.locator(".ping-edge:visible")).toHaveCount(0);
});

test("areas and drawings: seen by all, kept, erased by whoever may", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await tools(ann);
  await pick(ann, /^Areas/);
  await ann.getByRole("button", { name: "#ef5350" }).click();
  await drag(ann, [352, 351], [480, 351]);                               // a circle of two cells
  for (const p of [ann, gm]) {
    await expect(drawings(p)).toHaveCount(1);
    await expect(p.locator("#drawOver text")).toHaveText("10 ft");
    await expect(p.locator("#drawOver .area-outline")).toHaveAttribute("stroke", "#ef5350");
  }
  await ann.getByRole("button", { name: "Cone" }).click();
  await ann.getByRole("button", { name: "90°" }).click();
  await drag(ann, [560, 210], [770, 210]);
  await ann.getByRole("button", { name: "Line" }).click();
  await drag(ann, [70, 595], [420, 595]);
  await ann.getByRole("button", { name: "Square" }).click();
  await drag(ann, [560, 420], [750, 600]);
  await expect(drawings(gm)).toHaveCount(4);
  await pick(ann, /^Draw/);
  await ann.getByLabel("Size", { exact: true }).fill("12");
  await drag(ann, [100, 100], [260, 180]);
  await expect(gm.locator("#drawOver .by-hand")).toHaveAttribute("stroke-width", "12");
  await expect(gm.locator("#toolOverlay > *")).toHaveCount(0);
  await ann.mouse.move(900, 760);
  await shot(ann, "tools-drawn");
  await ann.reload();
  await expect(drawings(ann)).toHaveCount(5);

  // undone, and the master's secret one
  await tools(ann);
  await pick(ann, /^Draw/);
  await ann.keyboard.press("Control+z");
  await expect(drawings(gm)).toHaveCount(4);
  await tools(gm);
  await pick(gm, /^Draw/);
  await gm.getByRole("button", { name: "Only those who run the table see it" }).click();
  await drag(gm, [300, 700], [500, 720]);
  await expect(gm.locator("#drawUnder .drawing.secret")).toHaveCount(1);
  await expect(drawings(ann)).toHaveCount(4);
  await shot(gm, "tools-gm");

  // the eraser: one's own; the master's takes any
  await pick(gm, /^Draw/);
  await pick(gm, /^Areas/);
  await gm.getByRole("button", { name: "Players see it" }).click();
  await gm.getByRole("button", { name: "Circle" }).click();
  await drag(gm, [140, 280], [215, 280]);
  await expect(drawings(ann)).toHaveCount(5);
  await pick(ann, /^Eraser/);
  await ann.mouse.click(140, 280);                                       // the master's stays
  await ann.mouse.click(352, 351);
  await expect(drawings(gm)).toHaveCount(5);                             // four shown, one secret
  await expect(drawings(ann)).toHaveCount(4);
  await pick(gm, /^Eraser/);
  await gm.mouse.click(650, 500);
  await expect(drawings(ann)).toHaveCount(3);
  await gm.getByRole("button", { name: "Clear all" }).click();
  await gm.locator(".inline-confirm").getByRole("button", { name: "Clear" }).click();
  for (const p of [ann, gm]) await expect(drawings(p)).toHaveCount(0);
});

test("an area follows its token, also when it's moved", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await tokenForm(ann);
  await ann.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "Nortella.png", mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await ann.locator(".td-place").click();
  const token = (p: Page) => p.locator('.token[aria-label^="Nortella"]');
  await expect(token(ann)).toBeVisible();
  await closePanel(ann);
  const middle = async () => { const b = (await token(ann).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as [number, number]; };
  const outline = async (p: Page) => { const b = (await p.locator(".drawing .area-outline").boundingBox())!; return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2), Math.round(b.width)]; };
  const at = await middle();

  await tools(ann);
  await pick(ann, /^Areas/);
  await ann.getByRole("button", { name: "Follow the token" }).click();
  await drag(ann, at, [at[0] + 170, at[1]]);                              // ten feet from its edge
  await expect(ann.locator(".drawing text")).toHaveText("10 ft");
  const [x, y, wide] = await outline(gm);
  expect([x, y]).toEqual(at.map(Math.round));
  expect(Math.abs(wide! - 5 * 70)).toBeLessThan(8);                       // five cells: two, its own, and two
  await shot(ann, "tools-aura");

  // it goes where the token goes
  await ann.keyboard.press("Escape");
  await drag(ann, at, [at[0] - 210, at[1] - 140]);
  for (const p of [ann, gm]) await expect.poll(async () => (await outline(p)).slice(0, 2)).toEqual([Math.round(at[0] - 210), Math.round(at[1] - 140)]);

  // moved off it: it still follows, from there, and is as wide
  await pick(ann, /^Move/);
  const now = await middle();
  await drag(ann, [now[0] + 60, now[1]], [now[0] + 60 + 280, now[1] + 140]);
  for (const p of [ann, gm]) await expect.poll(async () => (await outline(p))[0]).toBeGreaterThan(now[0] + 200);
  const off = await outline(gm);
  expect(Math.abs(off[2]! - wide!)).toBeLessThan(3);
  await ann.keyboard.press("Escape");
  await drag(ann, now, [now[0] + 70, now[1]]);
  await expect.poll(async () => Math.round((await middle())[0])).toBe(Math.round(now[0] + 70));
  for (const p of [ann, gm]) await expect.poll(async () => (await outline(p)).slice(0, 2)).toEqual([off[0]! + 70, off[1]]);

  // and back onto it
  await pick(ann, /^Move/);
  await drag(ann, [off[0]! + 130, off[1]!], [now[0] + 70 + 5, now[1] + 5]);
  await expect.poll(async () => (await outline(gm)).slice(0, 2)).toEqual([Math.round(now[0] + 70), Math.round(now[1])]);
  await gm.reload();
  await expect.poll(async () => (await outline(gm)).slice(0, 2)).toEqual([Math.round(now[0] + 70), Math.round(now[1])]);

  // the token leaves, and it too
  await ann.keyboard.press("Escape");
  await token(ann).dblclick();
  await ann.locator(".tc-remove").click();
  await ann.locator(".token-card .inline-confirm").getByRole("button", { name: "Remove" }).click();
  for (const p of [ann, gm]) await expect(drawings(p)).toHaveCount(0);
});

test("without a tool, drawings are selected, dragged, and deleted with Delete", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await tools(ann);
  await pick(ann, /^Areas/);
  await drag(ann, [352, 351], [480, 351]);                                // a circle of two cells
  await pick(ann, /^Areas/);
  await pick(ann, /^Draw/);
  await drag(ann, [100, 100], [260, 180]);
  await expect(drawings(gm)).toHaveCount(2);
  await ann.keyboard.press("Escape");
  await closePanel(ann);
  const outline = async (p: Page) => Math.round((await p.locator(".drawing .area-outline").boundingBox())?.x ?? NaN), was = await outline(gm), still = await view(ann);
  const selected = ann.locator(".drawing.selected");

  // clicked, then dragged: the table stays
  await ann.mouse.click(400, 380);
  await expect(selected.locator(".area-outline")).toHaveCount(1);
  await expect(ann.locator("#viewport")).toHaveClass(/on-drawing/);
  await shot(ann, "tools-selected");
  await drag(ann, [400, 380], [540, 380]);
  for (const p of [ann, gm]) await expect.poll(() => outline(p)).toBe(was + 140);
  expect(await view(ann)).toBe(still);
  await expect(selected).toHaveCount(1);                                  // it's still the one

  // the other; and neither, on the empty table
  await ann.mouse.click(180, 140);
  await expect(selected.locator(".by-hand")).toHaveCount(1);
  await ann.mouse.click(150, 600);
  await expect(selected).toHaveCount(0);
  await ann.keyboard.press("Delete");
  await expect(drawings(ann)).toHaveCount(2);

  // deleted, but not while writing
  await ann.mouse.click(180, 140);
  await ann.locator(".chat-open-button").click();
  await ann.locator(".chat-panel textarea").press("Delete");
  await expect(selected).toHaveCount(1);
  await ann.locator(".chat-panel textarea").blur();
  await ann.keyboard.press("Delete");
  for (const p of [ann, gm]) await expect(p.locator(".drawing .by-hand")).toHaveCount(0);
  await ann.locator(".chat-open-button").click();

  // not someone else's; the master's may be any
  await tools(gm);
  await pick(gm, /^Areas/);
  await drag(gm, [140, 600], [215, 600]);
  await gm.keyboard.press("Escape");
  await expect(drawings(ann)).toHaveCount(2);
  await ann.mouse.click(140, 600);
  await expect(selected).toHaveCount(0);
  await gm.mouse.click(540, 380);
  await gm.keyboard.press("Delete");
  for (const p of [ann, gm]) await expect(drawings(p)).toHaveCount(1);
});

test("areas are resized by their handle, by whoever drew them or runs the table", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await tools(ann);
  await pick(ann, /^Areas/);
  await drag(ann, [350, 350], [490, 350]);                                // a circle of two cells
  await ann.keyboard.press("Escape");
  await closePanel(ann);
  const handle = (p: Page) => p.locator(".area-handle"), label = (p: Page) => p.locator("#drawOver text");
  const middle = async (p: Page) => { const b = (await handle(p).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as [number, number]; };
  const outline = async (p: Page) => { const b = (await p.locator("#drawOver .area-outline").boundingBox())!; return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
  await expect(handle(ann)).toHaveCount(0);
  await ann.mouse.click(350, 370);
  await expect(handle(ann)).toHaveCount(1);
  const at = await middle(ann), was = await outline(gm), before = await view(ann);

  // a click does nothing; dragged, it grows where it is, and the table stays
  await ann.mouse.click(...at);
  await drag(ann, at, [at[0] + 140, at[1]], () => shot(ann, "tools-resize"));
  for (const p of [ann, gm]) { await expect(label(p)).toHaveText("20 ft"); expect(await outline(p)).toEqual(was); }
  expect(await view(ann)).toBe(before);
  await expect.poll(async () => Math.round((await middle(ann))[0])).toBe(Math.round(at[0] + 140));

  // zoomed, the handle is as big, and Escape leaves it as it was
  const big = (await handle(ann).boundingBox())!.width;
  await ann.mouse.move(350, 350);
  await ann.mouse.wheel(0, 300);
  await expect.poll(() => view(ann)).not.toBe(before);
  await expect.poll(async () => Math.abs((await handle(ann).boundingBox())!.width - big)).toBeLessThan(2);
  const now = await middle(ann);
  await drag(ann, now, [now[0] - 60, now[1]], () => ann.keyboard.press("Escape"));
  await expect(label(gm)).toHaveText("20 ft");

  // the master's may be anyone's, also with the Move tool; a player's, only their own
  await tools(gm);
  await pick(gm, /^Move/);
  await gm.mouse.click(350, 370);
  const his = await middle(gm);
  await drag(gm, his, [his[0] - 210, his[1]]);
  for (const p of [ann, gm]) await expect(label(p)).toHaveText("5 ft");
  await pick(gm, /^Areas/);
  await drag(gm, [350, 630], [490, 630]);
  await expect(drawings(ann)).toHaveCount(2);
  const theirs = (await ann.locator("#drawUnder .area-outline").boundingBox())!;
  await ann.mouse.click(theirs.x + theirs.width / 2, theirs.y + theirs.height / 2);
  await expect(handle(ann)).toHaveCount(0);
});

test("an area around a token is resized, and still follows it", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await tokenForm(ann);
  await ann.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "Nortella.png", mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await ann.locator(".td-place").click();
  const token = ann.locator('.token[aria-label^="Nortella"]');
  await expect(token).toBeVisible();
  await closePanel(ann);
  const of = async (l: ReturnType<Page["locator"]>) => { const b = (await l.boundingBox())!; return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] as [number, number]; };
  const at = await of(token), handle = ann.locator(".area-handle"), outline = gm.locator(".drawing .area-outline");
  await tools(ann);
  await pick(ann, /^Areas/);
  await ann.getByRole("button", { name: "Follow the token" }).click();
  await drag(ann, at, [at[0] + 170, at[1]]);
  await expect(gm.locator(".drawing text")).toHaveText("10 ft");
  await ann.keyboard.press("Escape");
  await ann.mouse.click(at[0] + 80, at[1]);
  const end = await of(handle);
  await drag(ann, end, [end[0] + 70, end[1]]);
  await expect(gm.locator(".drawing text")).toHaveText("15 ft");
  expect(await of(outline)).toEqual(at);
  await drag(ann, at, [at[0] - 70, at[1]]);
  await expect.poll(() => of(outline)).toEqual([at[0] - 70, at[1]]);
});

test("spectators have no tools; the fog's tools and these take turns", async ({ browser }) => {
  const { gm, table } = await party(browser);
  const watcher = (await seated(browser, table, "spectator", "wim")).page;
  await watcher.getByRole("button", { name: "Adventure", exact: true }).click();
  await expect(watcher.getByRole("tab", { name: "Tools" })).toHaveCount(0);
  await tools(gm);
  await pick(gm, /^Ruler/);
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("button", { name: "Brush: adds fog" }).click();
  await expect(gm.locator(".tool-on")).toHaveCount(0);
  await expect(gm.locator("body")).not.toHaveClass(/table-tool/);
});
