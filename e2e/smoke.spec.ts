// The main path through the app, in a real browser: sign up, log in, make a table, play on it with a guest.
// If this passes after a refactor, the pages still work together.
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { connectToRunning } from "../apps/server/test/support/mysql";
import { social, tokenForm } from "./support";

const id = Date.now().toString(36);
const gm = { name: `GM ${id}`, email: `gm-${id}@example.test`, password: "correct horse 1" };

// a small red square, so nothing needs the network
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8Dwn4GBgYFh1EDqGQgAnUUEBfSRzcsAAAAASUVORK5CYII=", "base64");

const problems: string[] = [];
const contexts: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(contexts.splice(0).map(c => c.close())); });

/** A fresh browser profile; records script errors and never leaves this machine. */
async function open(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext();
  contexts.push(context);
  await context.route(url => url.hostname !== "localhost", r => r.abort());   // Google / OneDrive scripts
  const page = await context.newPage();
  page.on("pageerror", e => problems.push(`${who}: ${e.message}`));
  return page;
}

async function login(page: Page) {
  await page.goto("/login.html");
  await page.locator("#email").fill(gm.email);
  await page.locator("#password").fill(gm.password);
  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page).toHaveURL(/profile\.html/);
  await expect(page.locator("#user")).toContainText(gm.name);      // the page's scripts are running
}

async function say(page: Page, text: string) {
  if (await page.locator(".chat-panel").isHidden()) await page.locator(".chat-open-button").click();
  await page.locator(".chat-input").fill(text);
  await page.locator(".chat-send").click();
}

test("from signing up to playing with a guest", async ({ browser }) => {
  const page = await open(browser, "GM");
  let inviteUrl = "";

  await test.step("sign up", async () => {
    await page.goto("/register.html");
    await page.locator("#email").fill(gm.email);
    await page.locator("#password").fill(gm.password);
    await page.locator("#displayName").fill(gm.name);
    const answer = page.waitForResponse("**/api/register");
    await page.getByRole("button", { name: "Register" }).click();
    expect((await answer).status()).toBe(200);
  });

  await test.step("a wrong password is refused", async () => {
    await page.goto("/login.html");
    await page.locator("#email").fill(gm.email);
    await page.locator("#password").fill("wrong password");
    await page.getByRole("button", { name: "Enter" }).click();
    await expect(page.getByText(/Invalid email or password/)).toBeVisible();
  });

  await test.step("log in", () => login(page));

  await test.step("make a character", async () => {
    await page.locator('[data-tab="characters"]').click();
    await page.getByPlaceholder("New character's name").fill("Aria the Bard");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/#characters\/\d+/);
    await page.getByText("All characters").click();
    await page.reload();
    await expect(page.locator(".char-tile")).toContainText("Aria the Bard");
  });

  await test.step("make a table and enter it", async () => {
    await page.locator('[data-tab="sessions"]').click();
    await page.locator("#sessionName").fill("Smoke table");
    await page.locator("#createSessionBtn").click();
    await page.locator("#sessions li", { hasText: "Smoke table" }).getByRole("button", { name: "Enter" }).click();
    await expect(page).toHaveURL(/session\.html\?id=/);
    await expect(page.locator(".menu-open-button")).toBeVisible();
  });

  await test.step("chat and roll dice", async () => {
    await say(page, "Welcome, adventurers");
    await expect(page.locator(".chat-msg", { hasText: "Welcome, adventurers" })).toBeVisible();
    await say(page, "/r 1d20+5 attack");
    await expect(page.locator(".chat-total")).toHaveText(/^\d+$/);
    await page.getByRole("button", { name: "Close the chat" }).first().click();
  });

  await test.step("make an invite link", async () => {
    await social(page);
    await page.getByRole("button", { name: "Create link" }).click();
    const url = page.locator(".link-url");
    await expect(url).toHaveValue(/invite=/);
    inviteUrl = await url.inputValue();
  });

  const guest = await open(browser, "guest");
  await test.step("a guest joins with it and reads the chat", async () => {
    await guest.goto(inviteUrl);
    await guest.getByPlaceholder("Your name").fill("Gina");
    await guest.getByRole("button", { name: "Join as guest" }).click();
    await expect(guest.locator(".chat-open-button")).toBeVisible();
    await guest.locator(".chat-open-button").click();
    await expect(guest.locator(".chat-msg", { hasText: "Welcome, adventurers" })).toBeVisible();
    await expect(page.locator(".drawer-row", { hasText: "Gina (guest)" })).toBeVisible();
  });

  await test.step("the guest talks, the GM hears", async () => {
    await say(guest, "Hello from Gina");
    await page.locator(".chat-open-button").click();
    await expect(page.locator(".chat-msg", { hasText: "Hello from Gina" })).toBeVisible();
    await page.getByRole("button", { name: "Close the chat" }).first().click();
  });

  await test.step("the GM places a token, the guest sees it", async () => {
    await tokenForm(page);
    await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "orc.png", mimeType: "image/png", buffer: PNG });
    await page.locator(".td-name").fill("Orc chief");
    await page.locator(".td-place").click();
    for (const p of [page, guest]) await expect(p.locator(".token")).toHaveAttribute("aria-label", /^Orc chief/);
  });

  await test.step("moving it shows on the guest's table", async () => {
    await page.locator(".drawer-close").filter({ visible: true }).first().click();
    const token = page.locator(".token");
    const left = (p: Page) => p.locator(".token").evaluate(e => parseFloat((e as HTMLElement).style.left));
    const before = await left(guest);
    const box = (await token.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 80, y, { steps: 5 });
    await page.mouse.move(x + 150, y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => left(page)).toBeGreaterThan(before);
    await expect.poll(() => left(guest)).toBe(await left(page));
  });

  await test.step("the guest can't move the GM's token", async () => {
    await expect(guest.locator(".token")).toHaveClass(/token-locked/);
  });

  await test.step("everything is still there after a reload", async () => {
    await page.reload();
    await expect(page.locator(".token")).toHaveAttribute("aria-label", /^Orc chief/);
    await page.locator(".chat-open-button").click();
    await expect(page.locator(".chat-msg", { hasText: "Hello from Gina" })).toBeVisible();
  });

  expect(problems).toEqual([]);
});

test("a private table stays closed to someone who wasn't invited", async ({ browser }) => {
  const page = await open(browser, "GM");
  await login(page);
  await page.locator("#sessionName").fill("Secret table");
  await page.locator("#createSessionBtn").click();
  await page.locator("#sessions li", { hasText: "Secret table" }).getByRole("button", { name: "Enter" }).click();
  await expect(page.locator(".menu-open-button")).toBeVisible();

  const stranger = await open(browser, "stranger");
  await stranger.goto(page.url());
  await expect(stranger.getByText("This session is private")).toBeVisible();
  await expect(stranger.locator(".menu-open-button")).toHaveCount(0);
});

test("signing up takes you to your profile, already logged in", async ({ browser }) => {
  const page = await open(browser, "newcomer");
  problems.length = 0;
  await page.goto("/register.html");
  await page.locator("#email").fill(`new-${id}@example.test`);
  await page.locator("#password").fill(gm.password);
  await page.locator("#displayName").fill(`Newcomer ${id}`);
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page).toHaveURL(/profile\.html/);
  await expect(page.locator("#user")).toContainText(`Newcomer ${id}`);
  await page.locator("#sessionName").fill("My first table");
  await page.locator("#createSessionBtn").click();
  await expect(page.locator("#sessions li", { hasText: "My first table" })).toBeVisible();
  expect(problems).toEqual([]);
});

// The server refuses such names now; older rows could still hold one, so the pages must not run it either.
test("HTML in a member's name is shown as text, never run", async ({ browser }) => {
  const evil = `<img src=x onerror="window.hacked=1"> ${id}`;
  const page = await open(browser, "GM");
  await login(page);
  await page.locator("#sessionName").fill("Careful table");
  await page.locator("#createSessionBtn").click();
  const row = page.locator("#sessions li", { hasText: "Careful table" });
  await expect(row).toBeVisible();
  const sessionId = await row.getAttribute("data-id");

  const db = await connectToRunning("e2e");
  const [made] = await db.query("INSERT INTO users (email, password, display_name) VALUES (?, 'x', ?)", [`evil-${id}@example.test`, evil]);
  await db.query("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'player', 'accepted')",
    [(made as { insertId: number }).insertId, sessionId]);
  await db.end();

  await row.getByRole("button", { name: "Manage" }).click();
  await expect(page.locator("#memberList li")).toHaveCount(2);
  await page.waitForTimeout(500);                    // time for a broken image to fire onerror
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
  await expect(page.locator("#memberList")).toContainText(evil);

  // and at the table, in the panel's member list
  await page.goto(`/session.html?id=${sessionId}`);
  await social(page);
  await expect(page.locator(".drawer-row", { hasText: evil })).toBeVisible();
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
});
