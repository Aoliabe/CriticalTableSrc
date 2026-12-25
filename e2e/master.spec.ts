// The Game master panel, and what players see of monsters.
import { test, expect, type Page } from "@playwright/test";
import { asset, leaveAll, ownTable, png, problems, seated, closePanel, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
async function putToken(page: Page, name: string) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await page.locator(".td-place").click();
  await expect(token(page, name).last()).toBeVisible();
  await closePanel(page);
}

test("monsters' HP: quickly changed by the master, and shown to players as chosen", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page;
  await expect(ann.getByRole("button", { name: "Game master" })).toHaveCount(0);
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Tokens" }).click();
  await expect(gm.getByText("No tokens yet.")).toBeVisible();
  await putToken(gm, "Goblin");
  await putToken(ann, "Nortella");
  await expect(token(gm, "Nortella")).toBeVisible();
  await gm.getByRole("button", { name: "Game master", exact: true }).click();
  await gm.getByRole("tab", { name: "Tokens" }).click();
  const list = gm.getByRole("region", { name: "Monsters" }).locator(".turn-what strong");
  await expect(list).toHaveText(["Goblin"]);                                  // Nortella is ann's

  const hp = gm.getByLabel("HP of Goblin", { exact: true });
  await gm.getByLabel("HP maximum of Goblin").fill("40");
  await gm.getByLabel("HP maximum of Goblin").press("Enter");
  await expect(hp).toHaveValue("40");
  const hit = async (text: string, now: string) => { await hp.fill(text); await hp.press("Enter"); await expect(hp).toHaveValue(now); };
  const chip = token(ann, "Goblin").locator(".token-chip");
  await expect(chip).toHaveText("Unhurt");
  await hit("-15", "25");
  await expect(chip).toHaveText("Wounded");
  await expect(token(ann, "Goblin")).toHaveAttribute("title", "Goblin\nWounded");
  if (process.env.SHOTS) { await gm.screenshot({ path: `${process.env.SHOTS}/gm.png` }); await ann.screenshot({ path: `${process.env.SHOTS}/ann.png` }); }

  const see = (v: string) => gm.getByLabel("What players see of monsters' HP").selectOption(v);
  await see("bars");
  await expect(token(ann, "Goblin").locator(".token-bar-fill")).toHaveAttribute("style", /width: 70%/);
  await expect(token(ann, "Goblin").locator(".token-bar-text, .token-chip")).toHaveCount(0);
  await see("nothing");
  await expect(token(ann, "Goblin").locator(".token-bars > *")).toHaveCount(0);
  await see("numbers");
  await expect(token(ann, "Goblin").locator(".token-bar-text")).toHaveText("25/40");
  await see("words");
  await hit("-99", "0");
  await expect(chip).toHaveText("Down");
  await expect(gm.locator(".turn-row.down strong")).toHaveText("Goblin");

  // this one alone, from its details; and the card players open
  await token(gm, "Goblin").dispatchEvent("dblclick");
  await gm.getByRole("button", { name: "More…" }).click();
  await gm.locator(".tv-hp-view").selectOption("numbers");
  await expect(token(ann, "Goblin").locator(".token-bar-text")).toHaveText("0/40");
  await gm.locator(".tv-hp-view").selectOption("");
  await token(ann, "Goblin").dispatchEvent("dblclick");
  await expect(ann.locator(".token-card .tc-condition")).toHaveText("Down");
  await expect(ann.locator(".token-card textarea, .token-card .res-v")).toHaveCount(0);
});

test("a token is a character, an NPC or a monster; a character may be given to a player", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), bob = await seated(browser, table, "player", "bob");
  const group = (name: string) => gm.getByRole("region", { name, exact: true }).locator(".turn-what strong");
  const put = async (name: string, kind: string, who?: string) => {
    await tokenForm(gm);
    await gm.locator(".token-new").getByRole("radio", { name: kind }).click();
    if (who) await gm.locator(".token-new").getByLabel("Controlled by").selectOption({ label: who });
    await gm.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
    await gm.locator(".td-place").click();
    await expect(token(gm, name)).toBeVisible();
  };
  await tokenForm(gm);
  await expect(gm.locator(".token-new").getByRole("radio", { name: "Monster" })).toBeChecked();
  await expect(gm.locator(".token-new").getByLabel("Controlled by")).toHaveCount(0);       // only of characters
  await put("Goblin", "Monster");
  await put("Keeper", "NPC");
  await put("Aria", "Player character", ann.name);
  await expect(group("Monsters")).toHaveText(["Goblin"]);
  await expect(group("NPCs")).toHaveText(["Keeper"]);
  await expect(group("Player characters")).toHaveText(["Aria"]);
  await expect(gm.getByRole("region", { name: "Player characters" }).locator(".token-whose")).toHaveText(ann.name);
  if (process.env.SHOTS) { await gm.locator(".token-new").getByRole("radio", { name: "Player character" }).click(); await gm.screenshot({ path: `${process.env.SHOTS}/kinds.png` }); }

  // hers: she has its card, and bob only looks
  await closePanel(gm);
  await token(ann.page, "Aria").dblclick();
  await expect(ann.page.locator(".token-card").getByLabel("HP now")).toBeEnabled();
  await token(bob.page, "Aria").dblclick();
  await expect(bob.page.locator(".token-card").getByLabel("HP now")).toBeDisabled();

  // the keeper joins the party: bob's now; and the master's again
  const details = async (name: string) => { await token(gm, name).dispatchEvent("dblclick"); await gm.getByRole("button", { name: "More…" }).click(); };
  await details("Keeper");
  const view = gm.locator(".drawer-view");
  await expect(view.getByRole("radio", { name: "NPC" })).toBeChecked();
  await view.getByRole("radio", { name: "Player character" }).click();
  await view.getByLabel("Controlled by").selectOption({ label: bob.name });
  await token(bob.page, "Keeper").dispatchEvent("dblclick");
  await expect(bob.page.locator(".token-card").getByLabel("HP now")).toBeEnabled();
  await view.getByRole("radio", { name: "Monster" }).click();
  await expect(bob.page.locator(".token-card").getByLabel("HP now")).toHaveCount(0);       // a word at most
  await gm.locator(".drawer-back").filter({ visible: true }).click();
  await expect(group("Monsters")).toHaveText(["Goblin", "Keeper"]);
  await expect(ann.page.locator(".token-new").getByRole("radio")).toHaveCount(0);          // players don't choose
});

test("the table's own rules: no game to choose, the master sets them", async ({ browser }) => {
  const { gm: { page }, table } = await ownTable(browser), master = (await seated(browser, table, "master")).page;
  const system = async (p: Page) => { await p.getByRole("button", { name: "Game master", exact: true }).click(); await p.getByRole("tab", { name: "System" }).click(); };
  const part = (p: Page, name: string) => p.locator(".system-tabs").getByRole("tab", { name, exact: true }).click();
  await system(page);
  await expect(page.getByLabel("Game", { exact: true })).toHaveCount(0);
  await part(page, "Rolls");
  await page.getByLabel("Critical damage").selectOption("total");
  await part(page, "Basics");
  await page.getByLabel("A diagonal counts as").selectOption("alternate");
  await part(page, "Resources");
  await page.getByRole("button", { name: "＋ Add resource" }).click();
  await page.getByLabel("Resource name").last().fill("Hero Points");
  await page.getByRole("button", { name: "Save for everyone" }).click();
  await expect(page.locator(".td-res .res-name").first()).toBeAttached();
  await expect(page.locator(".td-res .res-name")).toHaveText(["HP", "Hero Points"]);
  await expect(page.locator(".system-example strong")).toHaveText(["1d20+5", "2d20kh1+5", "(1d8+4) × 2", "1d6 × 2"]);   // the extra damage too
  await part(page, "Rolls");
  await page.getByLabel("Critical damage").selectOption("most");
  await expect(page.locator(".system-example strong")).toHaveText(["1d20+5", "2d20kh1+5", "1d8+4+8", "1d6"]);
  await page.getByLabel("A critical from").fill("2");
  await page.getByLabel("A critical from").press("Tab");
  await page.getByLabel("A natural 1 always misses").check();
  await expect(page.getByLabel("A natural 1 always misses")).toBeChecked();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/system.png` });
  await system(master);
  await part(master, "Rolls");
  // another way of rolling
  const rolls = master.locator(".system-example strong");
  await expect(rolls.first()).toHaveText("1d20+5");
  await master.getByLabel("Advantage and disadvantage").uncheck();
  await expect(rolls).toHaveText(["1d20+5", "1d8+4+8", "1d6"]);
  await master.getByLabel("Advantage and disadvantage").check();
  await page.getByLabel("What counts").selectOption("pool");
  await page.getByLabel("Main die").selectOption("d10");
  await page.getByLabel("A die succeeds with").fill("8");
  await page.getByLabel("A die succeeds with").press("Tab");
  await expect(rolls).toHaveText(["6d10>=8", "7d10>=8"]);                                  // no criticals in a pool
  await page.getByLabel("Main die").selectOption("d100");
  await page.getByLabel("What counts").selectOption("under");
  await expect(rolls).toHaveText(["1d100<=45", "2d100kl1<=45", "1d8+4+8", "1d6"]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/system-under.png` });
  await page.getByLabel("What counts").selectOption("total");
  await page.getByLabel("Main die").selectOption("d20");
  await page.getByLabel("A critical from").fill("2");
  await page.getByLabel("A critical from").press("Tab");
  await expect(rolls.first()).toHaveText("1d20+5");
  await expect(master.getByLabel("A critical from")).toHaveValue("2");
  await page.reload();
  await system(page);
  await expect(page.locator(".system-example strong").nth(2)).toHaveText("1d8+4+8");
});

test("handouts, music and maps are taken from the library, as tokens are", async ({ browser }) => {
  const { gm } = await ownTable(browser), { page } = gm;
  await asset(gm, "Old map");
  await page.reload();
  await page.getByRole("button", { name: "Game master", exact: true }).click();
  for (const [tab, label] of [["Handouts", "From your library…"], ["Music", "None in your library"], ["Maps", "From your library…"]] as const) {
    await page.getByRole("tab", { name: tab }).click();
    const row = page.locator(".library-row").filter({ visible: true });
    await expect(row.locator("option").first()).toHaveText(label);
    await expect(row.getByRole("button")).toHaveCount(3);                  // Google Drive, OneDrive, a link
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lib-${tab}.png` });
  }
  await page.getByRole("tab", { name: "Handouts" }).click();
  await expect(page.getByRole("button", { name: "Only text" })).toHaveCount(0);
  await page.locator(".library-row select").filter({ visible: true }).selectOption({ label: "Old map" });
  await expect(page.locator(".handout-title")).toHaveText("Old map");
});
