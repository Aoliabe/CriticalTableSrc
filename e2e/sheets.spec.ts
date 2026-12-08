// Fillable PDF sheets: what can be rolled on them is found, rolled with a click, and corrected for all sheets of the same model.
import { test, expect, type Page } from "@playwright/test";
import { sheetPdf } from "./sheetPdf";
import { closePanel, leaveAll, ownTable, png, post, problems, seated, tokenForm, type Someone, systemTab } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

/** A character with that sheet, on the table, and its sheet open. */
async function withSheet(p: Someone, name: string, pdf = sheetPdf(), publicSheet = false) {
  await p.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "application/pdf", body: pdf }));
  const { asset_id } = await post(p, "/api/media/add", { provider: "link", link: `https://example.test/${name}.pdf`, file_type: "pdf", share_rule: "private", title: "Sheet", file_extension: "pdf" });
  const { character } = await post(p, "/api/characters", { name, publicSheet });
  await post(p, `/api/characters/${character.id}/files`, { asset: asset_id });
  await p.page.reload();
  await tokenForm(p.page);
  await p.page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png(20, 20) });
  await p.page.locator(".td-character").selectOption({ label: name });
  await p.page.locator(".td-place").click();
  await expect(p.page.locator(".token")).toHaveCount(1);
  await closePanel(p.page);
}
const open = async (page: Page) => { await page.locator(".token").dblclick(); await page.locator(".tc-sheet").click(); await expect(page.locator(".pdf-page canvas")).toBeVisible(); };
const spot = (page: Page, start: string) => page.locator(start ? `.pdf-spot[title^="${start}"]` : ".pdf-spot");
const rolls = (page: Page) => page.locator(".chat-msg .chat-roll-top");

test("skills, initiative and attacks are rolled with a click, as the page shows them", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), bob = await seated(browser, table, "player", "bob");
  await withSheet(ann, "Aria", undefined, true);
  await open(ann.page);
  await expect(spot(ann.page, "")).toHaveCount(5);
  await expect(spot(ann.page, "Luta: 1d20+10")).toBeVisible();                // 10 is shown, though 2 is saved in the file
  if (process.env.SHOTS) { await ann.page.waitForTimeout(1500); await ann.page.screenshot({ path: `${process.env.SHOTS}/sheet.png` }); }
  await spot(ann.page, "Luta").click();
  await expect(ann.page.locator(".toast", { hasText: "Aria: Luta: " })).toBeVisible();      // the chat is closed
  await gm.page.locator(".chat-open-button").click();
  await expect(rolls(gm.page)).toHaveText(["1d20+10Aria: Luta"]);
  await spot(ann.page, "Iniciativa").click();
  await expect(rolls(gm.page).last()).toHaveText("1d20+3Initiative: Aria");
  await gm.page.locator(".adventure-open-button").click();
  await expect(gm.page.locator(".turn-row", { hasText: "Aria" })).toBeVisible();
  await spot(ann.page, "Espada: 1d20+7").first().click();
  await expect(rolls(gm.page).nth(2)).toContainText("1d20+7Aria: Espada");
  await spot(ann.page, "Espada damage").click();                              // apart from it
  await expect(rolls(gm.page).nth(3)).toHaveText(/^(3d8\+4Aria: Espada damage \(critical ×3\)|1d8\+4Aria: Espada damage)$/);
  await expect(rolls(gm.page)).toHaveCount(4);

  // who may look may not roll
  await bob.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "application/pdf", body: sheetPdf() }));
  await open(bob.page);
  await bob.page.waitForTimeout(800);
  await expect(spot(bob.page, "")).toHaveCount(0);
  await expect(bob.page.getByRole("button", { name: "Correct what can be rolled" })).toHaveCount(0);
});

test("whoever may roll on a sheet writes in it: the rolls follow, everyone sees it, and it stays", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), bob = await seated(browser, table, "player", "bob");
  for (const p of [gm, bob]) await p.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "application/pdf", body: sheetPdf() }));
  await withSheet(ann, "Aria", undefined, true);
  await open(ann.page);
  await ann.page.getByRole("button", { name: "Write in the sheet" }).click();
  await expect(spot(ann.page, "")).toHaveCount(0);
  const field = ann.page.locator('.pdf-input[aria-label="tAtak1"]');
  await expect(field).toHaveValue("7");
  await field.fill("9");
  await field.press("Enter");
  await expect(ann.page.locator('.pdf-input[aria-label="Nome"]')).toHaveValue("Zed the Bold");
  if (process.env.SHOTS) { await ann.page.waitForTimeout(1000); await ann.page.screenshot({ path: `${process.env.SHOTS}/sheet-writing.png` }); }
  await ann.page.getByRole("button", { name: "Write in the sheet" }).click();
  await expect(spot(ann.page, "Espada: 1d20+9").first()).toBeVisible();

  await open(gm.page);                                                       // the table's master sees it, and may write too
  await expect(spot(gm.page, "Espada: 1d20+9").first()).toBeVisible();
  await gm.page.getByRole("button", { name: "Write in the sheet" }).click();
  await gm.page.locator('.pdf-input[aria-label="tAtak1"]').fill("11");
  await gm.page.locator('.pdf-input[aria-label="tAtak1"]').blur();
  await expect(spot(ann.page, "Espada: 1d20+11").first()).toBeVisible();      // as it's written

  await open(bob.page);                                                      // who may only look
  await expect(bob.page.locator(".pdf-page canvas").first()).toBeVisible();
  await expect(bob.page.getByRole("button", { name: "Write in the sheet" })).toHaveCount(0);

  await ann.page.reload();
  await open(ann.page);
  await expect(spot(ann.page, "Espada: 1d20+11").first()).toBeVisible();
});

test("the sheet's HP and the like fill in on its token; new resources too, and what's changed there stays", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann");
  await gm.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "application/pdf", body: sheetPdf() }));
  await withSheet(ann, "Aria");
  const card = async (p: Page) => { if (await p.locator(".token-card").count()) await p.locator(".token-card .drawer-close").click(); await p.locator(".token").dblclick(); return p.locator(".token-card"); };
  await open(ann.page);                                                  // the table calls them HP, the sheet "PVs"
  await ann.page.locator(".fw-btn[title='Close'], .float-window [aria-label='Close']").first().click();
  let c = await card(ann.page);
  await expect(c.getByLabel("HP now")).toHaveValue("20");
  await expect(c.getByLabel("HP maximum")).toHaveValue("24");
  await c.getByLabel("HP now").fill("11");
  await c.getByLabel("HP now").press("Enter");

  // a new resource of the master's
  await systemTab(gm.page);
  await gm.page.getByRole("button", { name: "＋ Add resource" }).click();
  await gm.page.getByLabel("Resource name").last().fill("Energia");
  await gm.page.locator(".res-kind").last().selectOption("value");
  await gm.page.locator(".drawer-section:has(.res-editor)").getByRole("button", { name: "Save for everyone" }).click();
  await expect(gm.page.getByText("One token got values from the sheet.")).toBeVisible();
  c = await card(ann.page);
  await expect(c.getByLabel("Energia")).toHaveValue("6");
  await expect(c.getByLabel("HP now")).toHaveValue("11");                // as she left it

  // until it's asked for
  await c.getByRole("button", { name: "More…" }).click();
  await ann.page.getByRole("button", { name: "From the sheet" }).click();
  await expect(ann.page.getByText("HP, Energia: as on the sheet.")).toBeVisible();
  await expect(ann.page.locator(".drawer-view").getByLabel("HP now")).toHaveValue("20");
  if (process.env.SHOTS) await ann.page.screenshot({ path: `${process.env.SHOTS}/from-sheet.png` });
});

test("a sheet that's dropped fills in the new token's resources", async ({ browser }) => {
  const { gm: { page } } = await ownTable(browser);
  await page.context().unroute(/\/api\/(media\/(asset\/\d+\/)?preview|user\/\d+\/token-image)/);
  await page.context().route(/\/api\/media\/asset\/\d+\/preview/, r => r.fulfill({ contentType: "application/pdf", body: sheetPdf() }));
  const id = (await (await page.request.post("/api/media/add", { data: { provider: "link", link: "https://example.test/zed.pdf", file_type: "pdf", share_rule: "private", title: "Zed", file_extension: "pdf" } })).json()).asset_id;
  expect(id).toBeGreaterThan(0);
  await page.reload();
  await tokenForm(page);
  await page.locator(".td-sheet select").selectOption({ label: "Zed" });
  await expect(page.locator(".td-name")).toHaveValue("Zed the Bold");
  await expect(page.locator(".td-res").getByLabel("HP now")).toHaveValue("20");
  await expect(page.locator(".td-res").getByLabel("HP maximum")).toHaveValue("24");
});

test("corrections stay with the model", async ({ browser }) => {
  const { gm } = await ownTable(browser), page = gm.page;
  await withSheet(gm, "Aria");
  await open(page);
  await expect(spot(page, "Luta")).toBeVisible();
  await page.getByRole("button", { name: "Correct what can be rolled" }).click();
  await spot(page, "sorte").click();
  await page.getByLabel("What this field is").selectOption("A check with its number");
  await page.getByLabel("Its name").fill("Sorte");
  await page.getByLabel("Its name").press("Enter");
  await expect(spot(page, "Sorte: 1d20+5")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/correct.png` });
  await spot(page, "Luta").click();
  await page.getByLabel("What this field is").selectOption("Not for rolling");
  await expect(spot(page, "Luta")).toHaveCount(0);
  await page.getByRole("button", { name: "Correct what can be rolled" }).click();
  await expect(spot(page, "")).toHaveCount(5);
  await page.reload();
  await open(page);
  await expect(spot(page, "Sorte: 1d20+5")).toBeVisible();
  await expect(spot(page, "Luta")).toHaveCount(0);
  await page.getByRole("button", { name: "Correct what can be rolled" }).click();
  await page.locator(".pdf-spot.marked").first().click();
  await page.getByLabel("What this field is").selectOption({ index: 0 });
  await expect(page.locator(".pdf-spot.marked")).toHaveCount(1);
});

test("a sheet with nothing to fill in is clickable too", async ({ browser }) => {
  const { gm } = await ownTable(browser), page = gm.page;
  await withSheet(gm, "Pat", sheetPdf(true));
  await open(page);
  await expect(spot(page, "STEALTH: 1d20+5")).toBeVisible();
  for (const s of ["INITIATIVE: 1d20+3", "longsword: 1d20+7", "longsword (+2): 1d20+2", "longsword (-3): 1d20-3", "longsword damage: 1d8+4", "fire damage: 2d6", "Arcana: 1d20+4", "History: 1d20+2", "Sleight of Hand: 1d20-1", "Bow: 1d20+6", "Bow damage: 1d8+3"]) await expect(spot(page, s)).toBeVisible();
  await expect(page.locator(".pdf-spot")).toHaveCount(12);
  if (process.env.SHOTS) { await page.waitForTimeout(1000); await page.screenshot({ path: `${process.env.SHOTS}/printed.png` }); }
  await page.locator(".chat-open-button").click();
  await spot(page, "STEALTH").click();
  await expect(rolls(page)).toHaveText(["1d20+5Pat: STEALTH"]);
  await spot(page, "longsword (+2)").click();
  await expect(rolls(page).nth(1)).toContainText("1d20+2Pat: longsword (+2)");
  await page.getByRole("button", { name: "Correct what can be rolled" }).click();
  await spot(page, "STEALTH").click();
  await page.getByLabel("What this field is").selectOption("Not for rolling");
  await expect(spot(page, "STEALTH")).toHaveCount(0);
  await page.reload();
  await open(page);
  await expect(page.locator(".pdf-spot")).toHaveCount(11);
});

test("a sheet comes along with a new token, and makes its character", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), page = ann.page;
  const add = (name: string, type = "pdf") => post(ann, "/api/media/add", { provider: "link", link: `https://example.test/${name}`, file_type: type, share_rule: "private", title: name, file_extension: "pdf" });
  await add("Zed.pdf"); await add("face.png", "image"); await add("Other.pdf");
  await page.context().route(/\/api\/(media\/asset\/\d+\/preview|session-character\/.*\/file\/)/, r => r.fulfill({ contentType: "application/pdf", body: sheetPdf() }));
  await page.reload();
  await tokenForm(page);
  const sheet = page.locator(".adventure-panel .td-sheet");
  await expect(sheet.locator("option")).toHaveText(["From your library…", "Other.pdf", "Zed.pdf"]);      // only PDFs
  await expect(sheet.locator(".icon-button")).toHaveCount(3);
  await sheet.locator("select").selectOption({ label: "Zed.pdf" });
  await expect(page.locator(".td-name")).toHaveValue("Zed the Bold");         // it's written on it
  await expect(sheet).toContainText("Zed.pdf");
  if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/newsheet.png` }); }
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png(20, 20) });
  await expect(page.locator(".td-name")).toHaveValue("Zed the Bold");
  await page.locator(".td-place").click();
  await expect(page.locator(".token")).toHaveAttribute("aria-label", /^Zed the Bold/);
  await expect(sheet.locator("select")).toBeVisible();                        // the form starts over
  const { characters } = await (await page.request.get("/api/characters")).json();
  expect(characters).toMatchObject([{ name: "Zed the Bold", files: [{ title: "Zed.pdf", type: "pdf" }] }]);
  // the character has it from now on; another one may be added
  await page.locator(".td-character").selectOption({ label: "Zed the Bold" });
  await expect(sheet).toContainText("Zed.pdf");
  await expect(sheet.locator("select")).toHaveCount(0);
  await sheet.getByRole("button", { name: "+ Another sheet" }).click();
  await sheet.locator("select").selectOption({ label: "Other.pdf" });
  await sheet.getByRole("button", { name: "Without this sheet" }).click();
  await closePanel(page);
  await open(page);
  await expect(spot(page, "Luta: 1d20+10")).toBeVisible();

  // the master has it too; a guest has no library
  await tokenForm(gm.page);
  await expect(gm.page.locator(".master-panel .td-sheet")).toBeVisible();
});

test("a file pdf.js can't read goes to the browser's viewer", async ({ browser }) => {
  const { gm } = await ownTable(browser);
  await withSheet(gm, "Aria", Buffer.from("this is no PDF"));
  await gm.page.locator(".token").dblclick();
  await gm.page.locator(".tc-sheet").click();
  await expect(gm.page.locator(".fw iframe")).toBeAttached();
});

test("a sheet goes out to a window of its own, is rolled there, and comes back", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), { page } = ann;
  await withSheet(ann, "Aria");
  await open(page);
  const pop = async () => {
    const [w] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "In a window of its own" }).click()]);
    await expect(w.locator(".pdf-page canvas").first()).toBeVisible();
    return w;
  };
  let out = await pop();
  await expect(page.locator(".fw")).toHaveCount(0);
  await expect(out).toHaveTitle(/Aria/);
  await expect(out.locator(".fw")).toHaveCSS("position", "fixed");
  expect(await out.locator(".fw").boundingBox()).toMatchObject({ x: 0, y: 0 });
  const wide = async () => [await out.locator(".pdf-sheet").evaluate(e => e.clientWidth), Math.round((await out.locator(".pdf-page").first().boundingBox())!.width)];
  await out.setViewportSize({ width: 500, height: 600 });                     // as wide as its window
  await expect.poll(async () => { const [frame, p] = await wide(); return frame! <= 500 && p! <= frame! && p! > frame! - 60; }).toBe(true);
  if (process.env.SHOTS) { await out.waitForTimeout(1000); await out.screenshot({ path: `${process.env.SHOTS}/popout.png` }); }
  await spot(out, "Luta").click();
  await gm.page.locator(".chat-open-button").click();
  await expect(rolls(gm.page)).toHaveText(["1d20+10Aria: Luta"]);
  // back by its button, by closing it, and gone with the page
  await Promise.all([out.waitForEvent("close"), out.getByRole("button", { name: "Back to the table" }).click()]);
  await expect(page.locator(".fw .pdf-page canvas").first()).toBeVisible();
  out = await pop();
  await out.close({ runBeforeUnload: true });
  await expect(page.locator(".fw .pdf-page canvas").first()).toBeVisible();
  out = await pop();
  await Promise.all([out.waitForEvent("close"), page.reload()]);
});
