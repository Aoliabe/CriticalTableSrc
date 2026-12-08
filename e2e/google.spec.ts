// Logging in with Google (a stand-in: the code it sends people back with says who they are).
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, open, person, problems, PASSWORD } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

let n = 0;
const unique = (p: string) => `${p}${Date.now().toString(36)}${n++}`;
/** Whoever Google says is there, from now on; null: they refuse. */
async function googleIs(page: Page, who: { id: string; email: string; name?: string } | null) {
  await page.context().route("https://accounts.google.test/**", r => {
    const state = new URL(r.request().url()).searchParams.get("state")!;
    const answer: Record<string, string> = who ? { code: Buffer.from(JSON.stringify(who)).toString("base64url") } : { error: "access_denied" };
    return r.fulfill({ status: 302, headers: { location: `http://localhost:5273/api/google/callback?${new URLSearchParams({ state, ...answer })}` } });
  });
}
const button = (page: Page) => page.getByRole("button", { name: "Continue with Google" });

test("someone new chooses a name and is in; the next time, at once", async ({ browser }) => {
  const page = await open(browser, "new"), id = unique("g"), name = unique("Gina ");
  await googleIs(page, null);
  await page.goto("/login.html");
  await button(page).click();
  await expect(page.getByText("You didn't let Google log you in.")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/g1.png` });
  await googleIs(page, { id, email: `${id}@example.test`, name: "Gina Gold" });
  await button(page).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Gina Gold");
  await page.getByLabel("Display name").fill("x");
  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page.getByText("2 to 30 characters")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/g2.png` });
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page.locator("#user")).toContainText(name);

  const again = await open(browser, "again");
  await googleIs(again, { id, email: `${id}@example.test` });
  await again.goto("/register.html");
  await button(again).click();
  await expect(again.locator("#user")).toContainText(name);
});

test("an account with that email is connected with its password; from the settings too, and back", async ({ browser }) => {
  const ann = await person(browser, "Ann"), id = unique("g");
  const page = await open(browser, "ann's other browser");
  await googleIs(page, { id, email: ann.email });
  await page.goto("/login.html");
  await button(page).click();
  await expect(page.getByText(ann.email)).toBeVisible();
  await page.getByLabel("Its password").fill("not this one 1");
  await page.getByRole("button", { name: "Connect with Google" }).click();
  await expect(page.getByText("That's not the password")).toBeVisible();
  await page.getByLabel("Its password").fill(PASSWORD);
  await page.getByRole("button", { name: "Connect with Google" }).click();
  await expect(page.locator("#user")).toContainText(ann.name);

  await page.getByRole("tab", { name: "Account" }).click();
  await expect(page.getByText("Connected with Google")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/g3.png` });
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.locator(".inline-confirm").getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("button", { name: "Connect with Google" }).click();
  await expect(page.getByText("Your account is connected with Google.")).toBeVisible();
});

test("takes you back to the table you came from", async ({ browser }) => {
  const page = await open(browser, "player"), id = unique("g"), table = "00000000-0000-4000-8000-000000000000";
  await googleIs(page, { id, email: `${id}@example.test`, name: unique("Pat") });
  await page.goto(`/login.html?next=${encodeURIComponent(`/session.html?id=${table}`)}`);
  await button(page).click();
  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page).toHaveURL(new RegExp(`session\\.html\\?id=${table}`));
});
