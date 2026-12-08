// What the panels got wrong once, or easily could.
import { test, expect, type Page } from "@playwright/test";
import { asset, open, ownTable, png, leaveAll, problems, seated, sql, closePanel, tokenForm, mapTools, social } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const menu = async (page: Page, tab: string) => {
  if (await page.locator(".session-drawer").isHidden()) await page.locator(".menu-open-button").click();
  if (await page.locator(".session-drawer").getByRole("tab").count()) await page.getByRole("tab", { name: tab }).click();
};
const place = async (page: Page, name: string) => {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40) });
  await page.locator(".td-place").click();
  await expect(page.locator(`.token[aria-label^="${name}"]`)).toBeVisible();
  await closePanel(page);
};

test("a guest plays with their own token, and sees which messages are theirs", async ({ browser }) => {
  const { gm, table } = await ownTable(browser);
  const token = `guesttokenguesttoken${gm.id}`;
  await sql("INSERT INTO session_invite_links (token, session_id, role) VALUES (?, ?, 'player')", [token, table]);
  const guest = await open(browser, "guest");
  await guest.goto(`/session.html?id=${table}&invite=${token}`);
  await guest.getByPlaceholder("Your name").fill("Gus");
  await guest.getByRole("button", { name: "Join as guest" }).click();
  await place(guest, "Mouse");
  const mouse = guest.locator(".token");
  await expect(mouse).not.toHaveClass(/token-locked/);
  const left = () => mouse.evaluate(e => parseFloat((e as HTMLElement).style.left));
  const before = await left();
  await mouse.click();
  await guest.keyboard.press("ArrowRight");
  await expect.poll(left).toBe(before + 70);
  await expect.poll(() => gm.page.locator(".token").evaluate(e => parseFloat((e as HTMLElement).style.left))).toBe(before + 70);
  await guest.locator(".chat-open-button").click();
  await guest.locator(".chat-input").fill("squeak");
  await guest.locator(".chat-send").click();
  await expect(guest.locator(".chat-msg.mine")).toHaveCount(1);
});

test("becoming an admin doesn't reload the page under you", async ({ browser }) => {
  const { gm, table } = await ownTable(browser);
  const ann = await seated(browser, table, "player", "Ann");
  await ann.page.locator(".chat-open-button").click();
  await ann.page.locator(".chat-input").fill("half a sentence");
  await social(gm.page);
  await gm.page.locator(".drawer-row", { hasText: ann.name }).locator("select").selectOption("admin");
  await social(ann.page);
  await expect(ann.page.locator(".drawer-section-head", { hasText: "Invite" })).toBeVisible();
  await expect(ann.page.locator(".chat-input")).toHaveValue("half a sentence");
  // and they hear who's at the door
  const guest = await open(browser, "guest");
  await guest.goto(`/session.html?id=${table}`);
  await guest.getByPlaceholder("Your name").fill("Gina");
  await guest.getByRole("button", { name: "Ask to join as guest" }).click();
  await expect(ann.page.locator(".request-row", { hasText: "Gina" })).toBeVisible();
});

test("what you type while a message is on its way stays", async ({ browser }) => {
  const { gm: { page } } = await ownTable(browser);
  await page.locator(".chat-open-button").click();
  const line = await page.context().newCDPSession(page);
  await line.send("Network.enable");
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 800, downloadThroughput: -1, uploadThroughput: -1 });
  await page.locator(".chat-input").fill("first");
  await page.locator(".chat-input").press("Enter");
  await page.locator(".chat-input").fill("second");
  await expect(page.locator(".chat-msg")).toContainText(["first"]);
  await expect(page.locator(".chat-send")).toBeEnabled();
  await expect(page.locator(".chat-input")).toHaveValue("second");
});

test("Escape closes one thing at a time", async ({ browser }) => {
  const { gm: { page } } = await ownTable(browser);
  await menu(page, "Assets");
  await page.getByRole("button", { name: "Import from a link" }).click();
  await expect(page.locator("#linkInput")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#linkInput")).toBeHidden();
  await expect(page.locator(".session-drawer")).toBeVisible();
  await page.locator(".chat-open-button").click();
  await page.locator(".chat-input").press("Escape");
  await expect(page.locator(".session-drawer")).toBeVisible();
});

test("two quick changes to a token both arrive, also on a slow line", async ({ browser }) => {
  const { gm: { page }, table } = await ownTable(browser);
  await place(page, "Orc");
  const line = await page.context().newCDPSession(page);
  await line.send("Network.enable");
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: -1, uploadThroughput: -1 });
  await page.locator(".token").dblclick();
  await page.locator(".tc-name").fill("Ogre");
  await page.locator(".tc-name").press("Tab");
  await page.locator(".token-card").getByLabel("HP maximum").fill("9");
  await page.locator(".token-card").getByLabel("HP maximum").press("Enter");
  await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0], { timeout: 8000 })
    .toMatchObject({ name: "Ogre", res: { [(await sql("SELECT resource_id FROM session_resource_types WHERE session_id = ?", [table]))[0].resource_id]: { v: 9, m: 9 } } });
});

test("a map put on the table shows its grid settings without leaving the tab", async ({ browser }) => {
  const { gm, table } = await ownTable(browser);
  const master = await seated(browser, table, "master");
  await asset(gm, "Cavern");
  await mapTools(master.page);
  await expect(master.page.getByText("No map yet.").last()).toBeVisible();
  await master.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "m.png", mimeType: "image/png", buffer: png(700, 490) });
  await expect(master.page.locator(".grid-panel")).toBeVisible();
});
