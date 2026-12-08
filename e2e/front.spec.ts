// The front page: what it shows, and where it leads; and the pages before you're in, also on a phone.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, open, problems } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
/** Nothing sticks out to the side. */
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("its sections, the dots that lead to them, and the ways in", async ({ browser }) => {
  const page = await open(browser, "stranger");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Discord" })).toHaveAttribute("href", "/api/discord/start");
  const dots = page.locator(".dots a");
  expect(await dots.count()).toBe(await page.locator(".scene").count());
  await expect(dots.first()).toHaveAttribute("aria-current", "true");
  await page.waitForTimeout(800);
  await shot(page, "front-1");

  await dots.nth(2).click();
  await expect(page).toHaveURL(/#sheet$/);
  await expect(page.getByRole("heading", { name: "Your sheet is ready to roll" })).toBeInViewport();
  await expect(dots.nth(2)).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#sheet")).toHaveClass(/seen/);
  await page.waitForTimeout(1200);
  await shot(page, "front-2");
  await page.locator(".dots a", { hasText: "And more" }).click();
  await page.waitForTimeout(1500);
  await shot(page, "front-3");
  await expect(page.locator(".top-bar").getByRole("link", { name: "Log in" })).toBeInViewport();       // always there
  await page.locator(".top-bar").getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/register\.html$/);
  await shot(page, "register");
  await page.getByRole("link", { name: "CriticalTable" }).click();
  await expect(page).toHaveURL(/5273\/$/);
});

test("on a phone", async ({ browser }) => {
  const page = await open(browser, "phone");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(800);
  await shot(page, "phone-front");
  expect(await fits(page)).toBe(true);
  for (const at of ["login", "register", "reset"]) {
    await page.goto(`/${at}.html`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(300);
    await shot(page, `phone-${at}`);
    expect(await fits(page), at).toBe(true);
  }
});

test("the login page has the drawing, and forgetting the password comes back", async ({ browser }) => {
  const page = await open(browser, "stranger");
  await page.goto("/login.html");
  await expect(page.locator(".entrance-art img.now")).toBeVisible();
  await expect.poll(() => page.locator(".entrance-art img.now").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await page.waitForTimeout(1800);
  await shot(page, "login");
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await shot(page, "forgot");
  await page.getByRole("button", { name: "Back to login" }).click();
  await expect(page.getByRole("button", { name: "Enter" })).toBeVisible();
});
