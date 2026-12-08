// Hidden tokens, as the master and a player see them.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, png, problems, seated, closePanel, tokenForm, social } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);
const face = (page: Page, name: string) => page.locator(".turn-strip").getByRole("button", { name, exact: true });
async function putToken(page: Page, name: string, hidden?: boolean) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: png(40, 40, [200, 40, 40]) });
  if (hidden !== undefined) await page.getByLabel("Hidden from the players").setChecked(hidden);
  await page.locator(".td-place").click();
  await expect(token(page, name)).toBeVisible();
  await closePanel(page);
}

test("a monster lurks, fights, and is revealed", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page;
  const master = await seated(browser, table, "master");
  await putToken(ann, "Nortella");
  await expect(ann.getByLabel("Hidden from the players")).toHaveCount(0);
  await putToken(gm, "Ogre", true);
  await expect(token(gm, "Ogre")).toHaveClass(/unseen/);
  await expect(token(master.page, "Ogre")).toHaveClass(/unseen/);

  // it fights
  await gm.locator(".chat-open-button").click();
  for (const text of ["/r initiative:@Ogre:20", "/r effect:@Ogre:hasted:3", "/r initiative:@Nortella:10"]) {
    await gm.locator(".chat-input").fill(text);
    await gm.locator(".chat-send").click();
    await expect(gm.locator(".chat-input")).toHaveValue("");
  }
  await expect(gm.locator(".chat-event.private")).toHaveText(["Ogre: initiative 20", "Ogre: hasted (3)"]);
  await ann.locator(".chat-open-button").click();
  await expect(ann.locator(".chat-event")).toHaveText(["Nortella: initiative 10"]);
  await gm.locator(".turn-strip .turn-next").click();
  await expect(face(gm, "Ogre")).toHaveAttribute("aria-current", "true");
  await expect(ann.locator(".turn-strip .turn-face")).toHaveCount(1);
  await expect(ann.locator(".turn-strip .turn-face.now")).toHaveCount(0);                 // nobody lit
  await expect(token(ann, "Ogre")).toHaveCount(0);
  await ann.locator(".chat-input").fill("/r effect:@");
  await expect(ann.getByRole("option")).toHaveText(["Nortella"]);

  // revealed, hidden again from its card, and revealed in the turn order
  await token(gm, "Ogre").dblclick();
  await gm.locator(".token-card .tc-hide").click();
  await expect(token(ann, "Ogre")).toBeVisible();
  await expect(face(ann, "Ogre")).toHaveAttribute("aria-current", "true");
  await expect(token(gm, "Ogre")).not.toHaveClass(/unseen/);
  await gm.locator(".token-card .tc-hide").click();
  await expect(token(ann, "Ogre")).toHaveCount(0);
  await gm.locator(".token-card .drawer-close").click();
  await gm.locator(".adventure-open-button").click();
  await gm.getByRole("button", { name: "Reveal to the players: Ogre" }).click();
  await expect(token(ann, "Ogre")).toBeVisible();
  await expect(gm.getByRole("button", { name: /players: Nortella/ })).toHaveCount(0);      // a player's isn't hidden
  await gm.getByRole("button", { name: "Hide from the players: Ogre" }).click();

  // a master who becomes a player loses sight of it
  await social(gm);
  await gm.locator(".drawer-row", { hasText: master.name }).locator("select").selectOption("player");
  await expect(token(master.page, "Ogre")).toHaveCount(0);
  await expect(token(master.page, "Nortella")).toBeVisible();
  if (process.env.SHOTS) {
    await gm.locator(".adventure-open-button").click();
    await gm.waitForTimeout(400);
    await gm.screenshot({ path: `${process.env.SHOTS}/gm.png` });
    await ann.screenshot({ path: `${process.env.SHOTS}/ann.png` });
  }
});

test("the master rolls in secret, with the eye or /gm", async ({ browser }) => {
  const { gm: { page: gm }, table } = await ownTable(browser);
  const ann = (await seated(browser, table, "player", "ann")).page;
  for (const p of [gm, ann]) await p.locator(".chat-open-button").click();
  await expect(ann.getByRole("button", { name: "Roll in secret" })).toHaveCount(0);
  const send = async (text: string) => {
    await gm.locator(".chat-input").fill(text);
    await gm.locator(".chat-send").click();
    await expect(gm.locator(".chat-input")).toHaveValue("");
  };
  await send("/gm 1d20 trap");
  await gm.getByRole("button", { name: "Roll in secret" }).click();
  await send("/r 1d20 stealth");
  await send("nothing to see here");                                     // words aren't secret
  if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/gm.png`, clip: { x: 0, y: 0, width: 330, height: 900 } });
  await gm.getByRole("button", { name: "Roll in secret" }).click();
  await send("/r 1d20 attack");
  await expect(gm.locator(".chat-msg.private .chat-roll-label")).toHaveText(["trap", "stealth"]);
  await expect(ann.locator(".chat-roll-label")).toHaveText(["attack"]);
  await expect(ann.locator(".chat-msg")).toHaveCount(2);
});
