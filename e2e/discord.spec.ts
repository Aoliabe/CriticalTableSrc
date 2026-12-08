// Discord (a stand-in): logging in with it, and a table's channel that brings people in.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, open, ownTable, problems, social } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

let n = 0;
const unique = (p: string) => `${p}${Date.now().toString(36)}${n++}`;
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

/** What Discord answers on that browser, from now on; null: they refuse. */
async function discordSays(page: Page, code: string | null) {
  await page.context().route("https://discord.test/**", r => {
    const url = new URL(r.request().url()), answer: Record<string, string> = code === null ? { error: "access_denied" } : { code };
    const back = url.pathname === "/channel" ? "discord-channel" : "discord";
    return r.fulfill({ status: 302, headers: { location: `http://localhost:5273/api/${back}/callback?${new URLSearchParams({ state: url.searchParams.get("state")!, ...answer })}` } });
  });
}
const who = (id: string, name?: string) => Buffer.from(JSON.stringify({ id, email: `${id}@example.test`, name })).toString("base64url");

test("a channel is chosen, and its link brings in whoever has Discord with a few clicks", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), page = gm.page, channel = String(Date.now());
  await social(page);
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.locator(".link-row")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Post to Discord" })).toHaveCount(0);

  // changed their mind, then not
  await discordSays(page, null);
  let [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Choose a channel" }).click()]);
  if (!popup.isClosed()) await popup.waitForEvent("close");
  await expect(page.getByRole("button", { name: "Choose a channel" })).toBeVisible();
  await discordSays(page, channel);
  [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Choose a channel" }).click()]);
  await expect(page.getByRole("link", { name: "Open the channel" })).toHaveAttribute("href", `https://discord.com/channels/77/${channel}`);
  if (!popup.isClosed()) await popup.waitForEvent("close");
  await expect(page.getByLabel("The next session")).toBeChecked();
  const rolls = page.getByRole("checkbox", { name: "Rolls" });
  await expect(rolls).not.toBeChecked();
  await rolls.check();
  await page.getByRole("link", { name: "Open the channel" }).scrollIntoViewIfNeeded();
  await shot(page, "discord-social");
  await page.reload();
  await social(page);
  await expect(rolls).toBeChecked();

  await page.getByRole("button", { name: "Post to Discord" }).click();
  await expect(page.getByText("Posted.")).toBeVisible();
  await shot(page, "discord-posted");
  const posts = async () => ((await (await page.request.get("/api/test/discord")).json()) as any[]).filter(p => p.channel === channel);
  const [post] = await posts(), url = /\((\S+)\)/.exec(post.post.embeds[0].description)![1]!;
  expect(url).toContain(`/session.html?id=${table}&invite=`);

  // someone in the channel: Discord, a name, and they're at the table
  const p = await open(browser, "player"), name = unique("Dora "), id = unique("d");
  await discordSays(p, who(id, name));
  await p.goto(url);
  await shot(p, "discord-door");
  await p.getByRole("button", { name: "Continue with Discord" }).click();
  await expect(p.getByLabel("Display name")).toHaveValue(name);
  await p.getByRole("button", { name: "Enter" }).click();
  await expect(p.locator(".menu-open-button")).toBeVisible();
  // a guest still only needs a name
  const g = await open(browser, "guest");
  await g.goto(url);
  await g.getByPlaceholder("Your name").fill("Gus");
  await g.getByRole("button", { name: "Join as guest" }).click();
  await expect(g.locator(".menu-open-button")).toBeVisible();

  // their rolls are posted
  await p.locator(".chat-open-button").click();
  await p.locator(".chat-panel textarea").fill("/r 1d20+3 Stealth");
  await p.locator(".chat-panel textarea").press("Enter");
  await expect.poll(async () => (await posts()).length).toBe(2);
  expect((await posts())[1].post.embeds[0]).toMatchObject({ author: { name }, description: expect.stringContaining("Stealth") });

  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.locator(".inline-confirm").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Choose a channel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Post to Discord" })).toHaveCount(0);
});

test("logging in and connecting; an account made with Google is told so", async ({ browser }) => {
  const page = await open(browser, "new"), id = unique("d"), name = unique("Dan ");
  await discordSays(page, null);
  await page.goto("/login.html");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.getByRole("button", { name: "Continue with Discord" }).click();
  await expect(page.getByText("You didn't let Discord log you in.")).toBeVisible();
  await shot(page, "discord-login");
  await discordSays(page, who(id, name));
  await page.goto("/register.html");
  await page.getByRole("button", { name: "Continue with Discord" }).click();
  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page.locator("#user")).toContainText(name);
  await page.getByRole("tab", { name: "Account" }).click();
  await expect(page.getByText("Connected with Discord")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a link to set one" })).toBeVisible();
  await shot(page, "discord-settings");

  // Google, with the same email: that account has no password
  const other = await open(browser, "other");
  await other.context().route("https://accounts.google.test/**", r => r.fulfill({ status: 302, headers: {
    location: `http://localhost:5273/api/google/callback?${new URLSearchParams({ state: new URL(r.request().url()).searchParams.get("state")!, code: Buffer.from(JSON.stringify({ id: unique("g"), email: `${id}@example.test` })).toString("base64url") })}` } }));
  await discordSays(other, who(id));
  await other.goto("/login.html");
  await other.getByRole("button", { name: "Continue with Google" }).click();
  await expect(other.getByText("It was made with Discord.")).toBeVisible();
  await other.getByRole("button", { name: "Continue with Discord" }).click();
  await expect(other.locator("#user")).toContainText(name);
});
