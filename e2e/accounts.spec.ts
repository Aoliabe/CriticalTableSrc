// The pages before you're in: logging in, signing up, choosing a new password.
import crypto from "crypto";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { connectToRunning } from "../apps/server/test/support/mysql";

const PASSWORD = "correct horse 1";
let n = 0;
const someone = () => {
  const id = `${Date.now().toString(36)}${n++}`;
  return { email: `p-${id}@example.test`, password: PASSWORD, displayName: `Person ${id}` };
};
type Someone = ReturnType<typeof someone>;

async function account(request: APIRequestContext): Promise<Someone> {
  const p = someone();
  expect((await request.post("/api/register", { data: p })).status()).toBe(200);
  await request.post("/api/logout");
  return p;
}

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

const enter = async (page: Page, email: string, password: string) => {
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Enter" }).click();
};
const session = "123e4567-e89b-12d3-a456-426614174000";

test.describe("logging in", () => {
  test("keeps you signed in for 30 days only when you ask", async ({ page, request, context }) => {
    const p = await account(request);
    const days = async () => {
      const c = (await context.cookies()).find(c => c.name === "vtt_auth")!;
      return c.expires < 0 ? 0 : Math.round((c.expires - Date.now() / 1000) / 86400);
    };
    await page.goto("/login.html");
    await enter(page, p.email, PASSWORD);
    await expect(page).toHaveURL(/profile\.html$/);
    expect(await days()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("ownerId"))).toMatch(/^\d+$/);

    await page.goto("/login.html");
    await page.getByLabel("Keep me signed in").check();
    await enter(page, p.email, PASSWORD);
    await expect(page).toHaveURL(/profile\.html$/);
    expect(await days()).toBe(30);
  });

  test("goes back to the table you came from, also through an invite", async ({ page, request }) => {
    const p = await account(request);
    for (const next of [`/session.html?id=${session}`, `/session.html?id=${session}&invite=${"a".repeat(24)}`]) {
      await page.goto(`/login.html?next=${encodeURIComponent(next)}`);
      await enter(page, p.email, PASSWORD);
      await expect(page).toHaveURL(u => u.pathname + u.search === next);
    }
  });

  test("never goes anywhere else", async ({ page, request }) => {
    const p = await account(request);
    for (const next of ["https://evil.test/", "//evil.test", "javascript:alert(1)", "/session.html?id=x", `/session.html?id=${session}&next=//evil.test`]) {
      await page.goto(`/login.html?next=${encodeURIComponent(next)}`);
      await enter(page, p.email, PASSWORD);
      await expect(page).toHaveURL(/localhost:\d+\/profile\.html$/);
    }
  });

  test("says why it didn't work, and can be tried again", async ({ page, request }) => {
    const p = await account(request);
    await page.goto("/login.html");
    await enter(page, p.email, "wrong password");
    await expect(page.getByRole("alert")).toHaveText("Could not log in: Invalid email or password");
    await page.route("**/api/login", r => r.abort());
    await page.getByRole("button", { name: "Enter" }).click();
    await expect(page.getByRole("alert")).toHaveText("Network error trying to log in");
    await page.unroute("**/api/login");
    await enter(page, p.email, PASSWORD);
    await expect(page).toHaveURL(/profile\.html$/);
    problems.length = 0;                             // the refused request is logged, as it should be
  });

  test("sends once, however often you press the button", async ({ page }) => {
    let sent = 0;
    await page.route("**/api/login", async r => { sent++; await new Promise(ok => setTimeout(ok, 400)); await r.continue(); });
    await page.goto("/login.html");
    await page.locator("#email").fill("nobody@example.test");
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#loginForm").evaluate((f: HTMLFormElement) => { f.requestSubmit(); f.requestSubmit(); });
    await expect(page.getByRole("button", { name: "Enter" })).toBeDisabled();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enter" })).toBeEnabled();
    expect(sent).toBe(1);
  });

  test("asks for a reset link, without telling whether the account exists", async ({ page, request }) => {
    const p = await account(request);
    for (const email of [p.email, "nobody@example.test"]) {
      await page.goto("/login.html");
      await page.getByRole("button", { name: "Forgot your password?" }).click();
      await page.locator("#resetEmail").fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await expect(page.getByRole("status")).toHaveText("If that email is registered, a reset link is on its way.");
    }
  });

  test("leads to signing up", async ({ page }) => {
    await page.goto("/login.html");
    await page.getByRole("link", { name: /Register/ }).click();
    await expect(page).toHaveURL(/register\.html$/);
    await page.getByRole("link", { name: /Log in/ }).click();
    await expect(page).toHaveURL(/login\.html$/);
  });
});

test.describe("signing up", () => {
  const fill = async (page: Page, p: Someone) => {
    await page.locator("#email").fill(p.email);
    await page.locator("#password").fill(p.password);
    await page.locator("#displayName").fill(p.displayName);
    await page.getByRole("button", { name: "Register" }).click();
  };

  test("says what's wrong, and keeps what you typed", async ({ page, request }) => {
    const taken = await account(request), p = someone();
    await page.goto("/register.html");
    await fill(page, { ...p, displayName: taken.displayName });
    await expect(page.getByRole("alert")).toHaveText("Could not register: Display name already in use");
    await expect(page.locator("#email")).toHaveValue(p.email);
    await fill(page, p);
    await expect(page).toHaveURL(/profile\.html$/);
    await expect(page.locator("#user")).toContainText(p.displayName);
  });

  test("sends nothing until everything is filled in", async ({ page }) => {
    let sent = 0;
    await page.route("**/api/register", r => { sent++; return r.abort(); });
    await page.goto("/register.html");
    await page.getByRole("button", { name: "Register" }).click();
    await page.locator("#email").fill("not an email");
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#displayName").fill("Someone");
    await page.getByRole("button", { name: "Register" }).click();
    await page.waitForTimeout(200);
    expect(sent).toBe(0);
  });
});

test.describe("choosing a new password", () => {
  /** As if they had clicked the link in the email. */
  async function link(p: Someone) {
    const token = crypto.randomBytes(32).toString("hex");
    const db = await connectToRunning("e2e");
    await db.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       SELECT user_id, ?, NOW() + INTERVAL 30 MINUTE FROM users WHERE email = ?`,
      [crypto.createHash("sha256").update(token).digest("hex"), p.email]);
    await db.end();
    return `/reset.html#token=${token}`;
  }
  const choose = async (page: Page, a: string, b: string) => {
    await page.locator("#newPassword").fill(a);
    await page.locator("#confirmPassword").fill(b);
  };
  const save = (page: Page) => page.getByRole("button", { name: "Save password" }).click();

  test("works once, and takes you to the login page", async ({ page, request }) => {
    const p = await account(request);
    const url = await link(p);
    await page.goto(url);
    await expect(page).toHaveURL(/reset\.html$/);            // the token isn't left in the address bar
    await choose(page, "brand new 3", "brand new 3");
    await save(page);
    await expect(page.getByRole("status")).toContainText("Password updated");
    await expect(page).toHaveURL(/login\.html$/);
    await enter(page, p.email, "brand new 3");
    await expect(page).toHaveURL(/profile\.html$/);

    await page.goto(url);
    await choose(page, "brand new 4", "brand new 4");
    await save(page);
    await expect(page.getByRole("alert")).toHaveText("This link is invalid or has expired");
  });

  test("points out when the two don't match", async ({ page, request }) => {
    let sent = 0;
    await page.route("**/api/reset-password", r => { sent++; return r.continue(); });
    await page.goto(await link(await account(request)));
    await page.locator("#newPassword").fill("brand new 3");
    await expect(page.getByText("Passwords don't match")).toHaveCount(0);
    await page.locator("#confirmPassword").fill("brand new 4");
    await expect(page.locator("#matchMsg")).toHaveText("Passwords don't match");
    await save(page);
    await page.locator("#confirmPassword").fill("brand new 3");
    await expect(page.locator("#matchMsg")).toHaveText("");
    expect(sent).toBe(0);
  });

  test("needs a link", async ({ page }) => {
    await page.goto("/reset.html");
    await choose(page, "brand new 3", "brand new 3");
    await save(page);
    await expect(page.getByRole("alert")).toHaveText("This link is invalid. Request a new one.");
    await page.getByRole("link", { name: "Back to login" }).click();
    await expect(page).toHaveURL(/login\.html$/);
  });

  test("says so when the server can't be reached", async ({ page, request }) => {
    await page.route("**/api/reset-password", r => r.abort());
    await page.goto(await link(await account(request)));
    await choose(page, "brand new 3", "brand new 3");
    await save(page);
    await expect(page.getByRole("alert")).toContainText("Network error");
    problems.length = 0;
  });
});
