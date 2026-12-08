// Playing: the Adventure panel, the turn strip, effects, and the commands and names in the chat.
import { test, expect, type Browser, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated, closePanel, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

async function putToken(page: Page, name: string) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  await page.locator(".td-place").click();
  await expect(page.locator(".token-label", { hasText: name }).first()).toBeVisible();
  await closePanel(page);
}
const adventure = async (page: Page) => { if (await page.locator(".adventure-panel").isHidden()) await page.locator(".adventure-open-button").click(); const turns = page.getByRole("tab", { name: "Turn order" }); if (await turns.count()) await turns.click(); };
const chat = async (page: Page) => { if (await page.locator(".chat-panel").isHidden()) await page.locator(".chat-open-button").click(); };
const say = async (page: Page, text: string) => { await chat(page); await page.locator(".chat-input").fill(text); await page.locator(".chat-send").click(); await expect(page.locator(".chat-input")).toHaveValue(""); };
const rows = (page: Page) => page.locator(".turn-list:not(.turn-others) .turn-row .turn-what strong");
const row = (page: Page, name: string) => page.locator(".turn-row", { hasText: name });
const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
const strip = (page: Page) => page.locator(".turn-strip");
const face = (page: Page, name: string) => strip(page).getByRole("button", { name, exact: true });

/** The gm with a Goblin, ann with Nortella. */
async function party(browser: Browser) {
  const { gm, table } = await ownTable(browser);
  const ann = await seated(browser, table, "player", "ann");
  await putToken(gm.page, "Goblin");
  await putToken(ann.page, "Nortella");
  await expect(token(gm.page, "Nortella")).toBeVisible();
  return { gm: gm.page, ann: ann.page, annName: ann.name, table };
}

test("the gear and the swords open one panel at a time", async ({ browser }) => {
  const { gm: { page } } = await ownTable(browser);
  await page.getByRole("button", { name: "Adventure", exact: true }).click();
  await expect(page.locator(".adventure-panel")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".adventure-panel")).toBeHidden();
  await expect(page.locator(".session-drawer")).toBeVisible();
  await page.getByRole("button", { name: "Adventure", exact: true }).click();
  await expect(page.locator(".session-drawer")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".adventure-panel")).toBeHidden();
  await expect(strip(page)).toHaveCount(0);                              // nobody fights
});

test("initiative: rolled in the panel or the chat, and the turns go round", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await adventure(gm);
  await row(gm, "Goblin").getByLabel("Initiative modifier of Goblin").fill("30");
  await row(gm, "Goblin").getByRole("button", { name: "Roll initiative for Goblin" }).click();
  await expect(rows(gm)).toHaveText(["Goblin"]);
  await say(ann, "/r initiative:@Nortella+8");
  await expect(ann.locator(".chat-roll-label")).toHaveText(["Initiative: Goblin", "Initiative: Nortella"]);
  await expect(rows(gm)).toHaveText(["Goblin", "Nortella"]);

  await expect(strip(ann).locator(".turn-face")).toHaveCount(2);
  await expect(strip(ann).getByRole("button", { name: "Begin" })).toHaveCount(0);      // not the player's
  await strip(gm).getByRole("button", { name: "Begin" }).click();
  await expect(face(ann, "Goblin")).toHaveAttribute("aria-current", "true");
  await expect(strip(ann).locator(".turn-round")).toHaveText("1");
  await expect(token(ann, "Goblin")).toHaveClass(/acting/);

  await strip(gm).getByRole("button", { name: "Next" }).click();
  await expect(token(ann, "Nortella")).toHaveClass(/acting/);
  await expect(token(ann, "Goblin")).not.toHaveClass(/acting/);
  await expect(ann.locator(".chat-event.for-me")).toHaveText("@Nortella, it's your turn!");
  await strip(ann).getByRole("button", { name: "End turn" }).click();
  await expect(strip(gm).locator(".turn-round")).toHaveText("2");
  await expect(strip(ann).getByRole("button", { name: "End turn" })).toHaveCount(0);

  // typed in, dragged, taken out, ended
  await row(gm, "Nortella").getByLabel("Initiative of Nortella").fill("99");
  await row(gm, "Nortella").getByLabel("Initiative of Nortella").press("Enter");
  await expect(rows(gm)).toHaveText(["Nortella", "Goblin"]);
  await row(gm, "Goblin").dragTo(row(gm, "Nortella"), { targetPosition: { x: 150, y: 4 } });
  await expect(rows(gm)).toHaveText(["Goblin", "Nortella"]);
  await gm.getByRole("button", { name: "Move Nortella" }).focus();
  await gm.keyboard.press("ArrowUp");
  await expect(rows(gm)).toHaveText(["Nortella", "Goblin"]);
  await gm.reload();
  await adventure(gm);
  await expect(rows(gm)).toHaveText(["Nortella", "Goblin"]);              // kept
  await gm.getByRole("button", { name: "Take Nortella out of the order" }).click();
  await expect(rows(gm)).toHaveText(["Goblin"]);
  await gm.locator(".turn-end-all").click();
  await gm.locator(".inline-confirm").getByRole("button", { name: "End" }).click();
  await expect(strip(ann)).toHaveCount(0);
  await expect(row(gm, "Nortella").getByLabel("Initiative modifier of Nortella")).toHaveValue("+8");      // remembered
});

test("someone whose chat is closed still sees that it's their turn", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await say(gm, "/r initiative:@Nortella:5");
  await strip(gm).getByRole("button", { name: "Begin" }).click();
  await expect(ann.locator(".toast", { hasText: "@Nortella, it's your turn!" })).toBeVisible();
  await expect(ann.locator(".chat-open-button .tab-badge")).toHaveText("1");
  await expect(gm.locator(".chat-event.for-me")).toHaveCount(0);
});

test("the strip goes to a token, and the one pointed at stands out", async ({ browser }) => {
  const { gm } = await party(browser);
  await say(gm, "/r initiative:@Nortella:5");
  await gm.locator(".chat-panel .drawer-close").click();
  await face(gm, "Nortella").hover();
  await expect(token(gm, "Nortella")).toHaveClass(/pointed/);
  await gm.mouse.move(700, 700);
  await expect(token(gm, "Nortella")).not.toHaveClass(/pointed/);
  await gm.mouse.move(300, 700); await gm.mouse.down(); await gm.mouse.move(600, 800); await gm.mouse.up();
  await face(gm, "Nortella").click();
  await expect(token(gm, "Nortella")).toHaveClass(/selected/);
  const box = (await token(gm, "Nortella").boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 700)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThan(2);
});

test("effects: from the chat, the panel and the token's card; they wear off", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await say(ann, "/r effect:@goblin:blind:1");
  await expect(token(gm, "Goblin").locator(".token-effect")).toHaveCount(1);
  await expect(token(gm, "Goblin").locator(".token-effect-turns")).toHaveText("1");
  await expect(ann.locator(".chat-event")).toHaveText("Goblin: blind (1)");

  await token(ann, "Nortella").dblclick();
  await ann.locator(".token-card").getByRole("button", { name: "Add an effect to Nortella" }).click();
  await ann.locator(".token-card").getByLabel("Effect", { exact: true }).fill("blessed");
  await ann.locator(".token-card").getByLabel("Effect", { exact: true }).press("Enter");
  await expect(ann.locator(".token-card .effect-chip")).toContainText("blessed");
  await expect(token(gm, "Nortella").locator(".token-effect")).toHaveText("B");

  await say(gm, "/r initiative:@Goblin:9");
  await adventure(gm);
  await expect(row(gm, "Goblin").locator(".effect-chip")).toContainText("blind");
  await row(gm, "Goblin").getByRole("button", { name: "Add an effect to Goblin" }).click();
  await row(gm, "Goblin").getByLabel("Effect", { exact: true }).fill("slow");
  await row(gm, "Goblin").getByRole("button", { name: "Don't add it" }).click();
  await expect(row(gm, "Goblin").locator(".effect-new")).toHaveCount(0);
  await expect(row(gm, "Goblin").locator(".effect-chip")).toHaveCount(1);
  await strip(gm).getByRole("button", { name: "Begin" }).click();
  await strip(gm).getByRole("button", { name: "Next" }).click();
  await expect(token(ann, "Goblin").locator(".token-effect")).toHaveCount(0);
  await expect(ann.locator(".chat-event").last()).toHaveText("Goblin: blind ended");
  await gm.getByRole("button", { name: "Back" }).click();
  await expect(token(ann, "Goblin").locator(".token-effect")).toHaveCount(1);       // taken back
  await row(gm, "Goblin").getByRole("button", { name: /Remove blind/ }).click();
  await expect(token(ann, "Goblin").locator(".token-effect")).toHaveCount(0);
  await ann.locator(".token-card .effect-chip button").click();
  await expect(token(gm, "Nortella").locator(".token-effect")).toHaveCount(0);
});

test("the chat completes commands and names with Tab", async ({ browser }) => {
  const { gm, ann } = await party(browser);
  await chat(ann);
  const box = ann.locator(".chat-input"), list = ann.getByRole("option");
  await ann.getByRole("button", { name: "Roll dice" }).click();
  await expect(list).toHaveCount(4);
  await box.pressSequentially("ini");
  await ann.keyboard.press("Tab");
  await expect(box).toHaveValue("/r initiative:@");
  await expect(list).toHaveText(["Nortella"]);                             // not the goblin: it isn't ann's
  await expect(token(ann, "Nortella")).toHaveClass(/pointed/);
  await ann.keyboard.press("Tab");
  await box.pressSequentially("+8");
  await expect(list).toHaveCount(0);
  await ann.keyboard.press("Enter");
  await expect(ann.locator(".chat-roll-label")).toHaveText("Initiative: Nortella");
  await expect(token(ann, "Nortella")).not.toHaveClass(/pointed/);

  await box.pressSequentially("/r effect:@");
  await expect(list).toHaveText(["Goblin", "Nortella"]);
  await ann.keyboard.press("ArrowDown");
  await ann.keyboard.press("Enter");                                       // chosen with the arrows
  await expect(box).toHaveValue("/r effect:@Nortella:");
  await box.pressSequentially("swift:3");
  await ann.keyboard.press("Enter");
  await expect(token(gm, "Nortella").locator(".token-effect-turns")).toHaveText("3");

  await expect(box).toHaveValue("");
  await box.pressSequentially("@Gob");
  await list.first().click();
  await expect(box).toHaveValue("@Goblin ");
  await box.fill("@");
  await ann.keyboard.press("Escape");                                      // only the suggestions close
  await expect(list).toHaveCount(0);
  await expect(ann.locator(".chat-panel")).toBeVisible();
});

test("a name after @ stands out, more for whoever it is", async ({ browser }) => {
  const { gm, ann, annName } = await party(browser);
  await chat(ann);
  await say(gm, `@Nortella and @${annName}: run`);
  await expect(ann.locator(".chat-msg.for-me .mention.me")).toHaveText(["@Nortella", `@${annName}`]);
  await expect(gm.locator(".chat-msg .mention")).toHaveCount(2);
  await expect(gm.locator(".for-me, .mention.me")).toHaveCount(0);
  await say(gm, "no names here");
  await expect(ann.locator(".chat-msg.for-me")).toHaveCount(1);
});
