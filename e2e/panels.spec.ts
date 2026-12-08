// The panels around the table: the chat, and the session panel with its tabs.
import { test, expect, type Page } from "@playwright/test";
import { asset, befriend, join, newTable, open, ownTable, person, png, leaveAll, problems, seated, sql, tokenForm, mapTools, social, systemTab } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const menu = async (page: Page, tab?: string) => {
  if (await page.locator(".session-drawer").isHidden()) await page.locator(".menu-open-button").click();
  if (tab && await page.locator(".session-drawer").getByRole("tab").count()) await page.getByRole("tab", { name: tab }).click();
};
const row = (page: Page, text: string) => page.locator(".drawer-row", { hasText: text });
const map = { name: "map.png", mimeType: "image/png", buffer: png(700, 490) };
const dropMap = (page: Page) => page.locator(".map-change ~ input[type=file]").setInputFiles(map);

test.describe("the chat", () => {
  const openChat = (page: Page) => page.locator(".chat-open-button").click();
  const say = async (page: Page, text: string) => { await page.locator(".chat-input").fill(text); await page.locator(".chat-send").click(); };

  test("opens, closes, and counts what you missed", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await openChat(ann.page);
    await expect(ann.page.locator(".chat-input")).toBeFocused();
    await expect(ann.page.locator(".chat-empty")).toContainText("No messages yet.");
    await say(ann.page, "one");
    await say(ann.page, "two");
    await expect(gm.page.locator(".chat-open-button .tab-badge")).toHaveText("2");
    await openChat(gm.page);
    await expect(gm.page.locator(".chat-open-button .tab-badge")).toBeHidden();
    await expect(gm.page.locator(".chat-msg")).toHaveCount(2);
    await expect(gm.page.locator(".chat-msg").first()).toContainText(ann.name);
    await expect(gm.page.locator(".chat-msg.mine")).toHaveCount(0);
    await expect(ann.page.locator(".chat-msg.mine")).toHaveCount(2);
    await gm.page.locator(".chat-input").press("Escape");
    await expect(gm.page.locator(".chat-panel")).toBeHidden();
    await expect(gm.page.locator(".chat-open-button")).toBeFocused();
    await openChat(gm.page);
    await gm.page.locator(".chat-panel").getByRole("button", { name: "Close the chat" }).click();
    await expect(gm.page.locator(".chat-panel")).toBeHidden();
  });

  test("Enter sends, Shift+Enter makes a line; text is only text", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await openChat(page);
    await page.locator(".chat-input").fill("<b>first</b>");
    await page.locator(".chat-input").press("Shift+Enter");
    await page.locator(".chat-input").pressSequentially("second");
    await page.locator(".chat-input").press("Enter");
    await expect(page.locator(".chat-text")).toHaveText("<b>first</b>\nsecond", { useInnerText: true });
    await expect(page.locator(".chat-input")).toHaveValue("");
    await page.locator(".chat-input").press("Enter");
    await expect(page.locator(".chat-status")).toHaveText("Write something first.");
  });

  test("rolls dice", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await openChat(page);
    await page.getByRole("button", { name: "Roll dice" }).click();
    await expect(page.locator(".chat-input")).toHaveValue("/r ");
    await page.locator(".chat-input").fill("2d20kl1+3 sneak");
    await page.getByRole("button", { name: "Roll dice" }).click();
    await expect(page.locator(".chat-roll-expr")).toHaveText("2d20kl1+3");
    await say(page, "just words");
    const entries = page.locator(".chat-msg");
    await expect(entries).toHaveCount(2);
    await page.getByRole("tab", { name: "Messages" }).click();
    await expect(entries).toHaveText([/just words/]);
    await page.getByRole("tab", { name: "Rolls" }).click();
    await expect(entries).toHaveText([/sneak/]);
    await say(page, "more words");                                          // not a roll: it's in the other tabs
    await expect(page.locator(".chat-input")).toHaveValue("");
    await expect(entries).toHaveCount(1);
    await page.getByRole("tab", { name: "Everything" }).click();
    await expect(entries).toHaveCount(3);
    await expect(page.locator(".chat-roll-label")).toHaveText("sneak");
    await expect(page.locator(".chat-die")).toHaveCount(2);
    await expect(page.locator(".chat-die.dropped")).toHaveCount(1);
    await expect(page.locator(".chat-total")).toHaveText(/^\d+$/);
    await say(page, "/r nonsense");
    await expect(page.locator(".chat-status")).toContainText(/no dice|Write what to roll/i);
    await expect(page.locator(".chat-input")).toHaveValue("/r nonsense");    // to correct it
  });

  test("calls out a 20 and a 1 on a single d20", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    for (const v of [20, 1, 7])
      await sql("INSERT INTO session_messages (session_id, author_key, author_name, kind, body, result) VALUES (?, 'u:1', 'Old', 'roll', '1d20', ?)",
        [table, JSON.stringify({ expression: "1d20", label: "", total: v, parts: [{ kind: "dice", sign: 1, count: 1, sides: 20, rolls: [{ value: v, kept: true }] }] })]);
    await gm.page.reload();
    await openChat(gm.page);
    await expect(gm.page.locator(".chat-total")).toHaveText(["20", "1", "7"]);
    await expect(gm.page.locator(".chat-total.crit")).toHaveText(["20"]);
    await expect(gm.page.locator(".chat-total.fumble")).toHaveText(["1"]);
  });
});

test.describe("the session panel", () => {
  const tabs = async (page: Page) => { await menu(page); return page.locator(".session-drawer").getByRole("tab").evaluateAll(t => t.map(x => x.getAttribute("aria-label"))); };

  test("has the tabs your role may use", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    expect(await tabs(gm.page)).toEqual([]);                            // only the assets
    const master = await seated(browser, table, "master");
    expect(await tabs(master.page)).toEqual([]);
    expect(await tabs((await seated(browser, table, "player")).page)).toEqual(["Members", "Assets"]);
    const watcher = await seated(browser, table, "spectator");
    expect(await tabs(watcher.page)).toEqual([]);
    await expect(watcher.page.locator(".session-drawer .drawer-section-head")).toHaveText(["Members"]);
    await expect(gm.page.locator(".session-drawer .drawer-pane-title")).toHaveText("Assets");
    await social(gm.page); await social(master.page);
    await expect(gm.page.locator(".drawer-section-head:visible")).toHaveText(["Members", "Invite", "Schedule", "Discord"]);
    await expect(master.page.locator(".drawer-section-head:visible")).toHaveText(["Members"]);      // and changes nothing there
    await expect(master.page.locator(".master-panel .drawer-row button, .master-panel .drawer-row select").filter({ visible: true })).toHaveCount(0);
    expect(await gm.page.locator(".master-panel").getByRole("tab").evaluateAll(t => t.map(x => x.getAttribute("aria-label")))).toEqual(["Social", "Maps", "Tokens", "Handouts", "Music", "System"]);
  });

  test("has a way out: to the profile, or to the home page for a guest; both may come back", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await menu(gm.page);
    await gm.page.getByRole("link", { name: "Exit to your profile" }).click();
    await expect(gm.page.locator("#user")).toContainText(gm.name);

    const watcher = await seated(browser, table, "spectator");          // and when there are no tabs
    await menu(watcher.page);
    await expect(watcher.page.getByRole("link", { name: "Exit to your profile" })).toBeVisible();

    const token = `leavetokenleavetoken${gm.id}`;
    await sql("INSERT INTO session_invite_links (token, session_id, role) VALUES (?, ?, 'player')", [token, table]);
    const guest = await open(browser, "guest");
    await guest.goto(`/session.html?id=${table}&invite=${token}`);
    await guest.getByPlaceholder("Your name").fill("Gus");
    await guest.getByRole("button", { name: "Join as guest" }).click();
    await menu(guest);
    await guest.getByRole("link", { name: "Exit to the home page" }).click();
    await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
    await guest.goBack();
    await expect(guest.locator(".menu-open-button")).toBeVisible();
  });

  test("opens, closes, and remembers folded sections", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await menu(page);
    await expect(page.locator(".session-drawer h3")).toHaveText("The Table");
    await expect(page.locator(".menu-open-button")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator(".session-drawer")).toBeHidden();
    await social(page);
    await page.locator(".drawer-section-head", { hasText: "Schedule" }).click();
    await expect(page.getByLabel("Next session date and time")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.locator(".master-panel")).toBeHidden();
    await page.reload();
    await social(page);
    await expect(page.locator(".drawer-row").first()).toBeVisible();
    await expect(page.getByLabel("Next session date and time")).toBeHidden();
    await page.getByRole("button", { name: "Close the game master panel" }).first().click();
    await expect(page.locator(".master-panel")).toBeHidden();
  });

  test("members: roles change live, guests are kicked, people banned", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    const bob = await seated(browser, table, "player", "Bob");
    await social(gm.page);
    await expect(row(gm.page, gm.name)).toContainText("(you)");
    await expect(row(gm.page, gm.name)).toContainText("Owner");
    await expect(row(gm.page, gm.name).locator("select")).toHaveCount(0);
    await row(gm.page, ann.name).locator("select").selectOption("spectator");
    await expect(ann.page.locator("body")).toHaveClass(/read-only/);
    await row(gm.page, ann.name).locator("select").selectOption("player");
    await expect(ann.page.locator("body")).not.toHaveClass(/read-only/);
    await menu(ann.page);
    await expect(row(ann.page, bob.name)).toContainText("Player");
    await expect(row(ann.page, bob.name).locator("button")).toHaveCount(0);

    await row(gm.page, bob.name).getByRole("button", { name: "Ban" }).click();
    await gm.page.getByRole("button", { name: "No", exact: true }).click();
    await row(gm.page, bob.name).getByRole("button", { name: "Ban" }).click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Ban" }).click();
    await expect(row(gm.page, bob.name)).toHaveCount(0);
    await expect(bob.page.getByText("You can't join this session.")).toBeVisible();

    // becoming an admin gives the manager's tools, at once
    await row(gm.page, ann.name).locator("select").selectOption("admin");
    await expect.poll(async () => { await social(ann.page); return ann.page.locator(".drawer-section-head:visible").allTextContents(); })
      .toContain("Invite");
  });

  test("someone at the door is announced, let in or sent away", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const guest = await open(browser, "guest");
    await guest.goto(`/session.html?id=${table}`);
    await guest.getByPlaceholder("Your name").fill("Gina");
    await guest.getByRole("button", { name: "Ask to join as guest" }).click();
    await expect(guest.getByText("Waiting for the session manager")).toBeVisible();
    await expect(gm.page.locator(".toast")).toContainText("Gina wants to join");
    await expect(gm.page.locator(".master-open-button .tab-badge")).toHaveText("1");
    await social(gm.page);
    const ask = gm.page.locator(".request-row", { hasText: "Gina (guest)" });
    expect(await ask.locator("option").allTextContents()).toEqual(["Player", "Master", "Spectator"]);
    await ask.locator("select").selectOption("spectator");
    await ask.getByRole("button", { name: "Allow" }).click();
    await expect(ask).toHaveCount(0);
    await expect(gm.page.locator(".master-open-button .tab-badge")).toBeHidden();
    await expect(guest.locator(".menu-open-button")).toBeVisible();
    await expect(guest.locator("body")).toHaveClass(/read-only/);
    await expect(row(gm.page, "Gina (guest)")).toContainText("Kick");
    await row(gm.page, "Gina (guest)").getByRole("button", { name: "Kick" }).click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Kick" }).click();
    await expect(guest.getByText("The session manager declined your request.")).toBeVisible();

    const stranger = await person(browser, "Stranger");
    await stranger.page.goto(`/session.html?id=${table}`);
    await expect(stranger.page.getByText(`Signed in as ${stranger.name}`)).toBeVisible();
    await stranger.page.getByRole("button", { name: "Ask to join" }).click();
    await gm.page.locator(".request-row", { hasText: stranger.name }).getByRole("button", { name: "Deny" }).click();
    await expect(stranger.page.getByText("The session manager declined your request.")).toBeVisible();
    await stranger.page.getByRole("button", { name: "Ask again" }).click();
    await expect(gm.page.locator(".request-row", { hasText: stranger.name })).toBeVisible();
    await gm.page.reload();                                                  // requests are there after a reload
    await expect(gm.page.locator(".master-open-button .tab-badge")).toHaveText("1");
  });

  test("friends are invited by name", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    const zoe = await person(browser, "Zoe");
    await befriend(gm, zoe);
    await social(gm.page);
    const name = gm.page.getByLabel("Friend's display name");
    await gm.page.locator(".drawer-section", { hasText: "Invite" }).getByRole("button", { name: "Invite", exact: true }).click();
    await expect(gm.page.getByText("Type a friend's name first.")).toBeVisible();
    await name.fill("Zo");
    await expect(gm.page.locator("#drawerFriendSuggestions option")).toHaveAttribute("value", zoe.name);
    await name.fill(zoe.name);
    await gm.page.getByLabel("Role for the invited friend").selectOption("master");
    await name.press("Enter");
    await expect(gm.page.getByText(`Invite sent to ${zoe.name}.`)).toBeVisible();
    await expect(name).toHaveValue("");
    expect((await sql("SELECT role, status FROM session_invites WHERE user_id = ?", [zoe.id]))[0]).toEqual({ role: "master", status: "pending" });
    await name.fill(zoe.name);
    await name.press("Enter");
    await expect(gm.page.getByText("Already invited")).toBeVisible();
  });

  test("invite links are made, copied and turned off", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    await gm.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await social(gm.page);
    await expect(gm.page.getByText("No active links.")).toBeVisible();
    await gm.page.getByLabel("Joins as").selectOption("spectator");
    await gm.page.getByLabel("Works for").selectOption("0");
    await gm.page.getByRole("button", { name: "Create link" }).click();
    await expect(gm.page.getByText("Copied!")).toBeVisible();
    const url = await gm.page.locator(".link-url").inputValue();
    expect(url).toMatch(/\/session\.html\?id=[0-9a-f-]{36}&invite=[\w-]{24}$/);
    expect(await gm.page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await expect(gm.page.locator(".link-row")).toContainText("Spectator · no expiry · used 0×");
    await gm.page.locator(".link-row").getByRole("button", { name: "Turn off" }).click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Turn off" }).click();
    await expect(gm.page.getByText("No active links.")).toBeVisible();
    const late = await open(browser, "late");
    await late.goto(url);
    await late.getByPlaceholder("Your name").fill("Late");
    await late.getByRole("button", { name: "Join as guest" }).click();
    await expect(late.getByText("This invite link has expired or was turned off")).toBeVisible();
  });

  test("the date is saved, cleared, and everyone sees it", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await social(gm.page); await menu(ann.page);
    await expect(ann.page.locator(".drawer-next")).toHaveText("Next session: Not scheduled");
    const section = gm.page.locator(".drawer-section", { hasText: "Schedule" });
    await section.getByRole("button", { name: "Save" }).click();
    await expect(gm.page.getByText("Pick a date first.")).toBeVisible();
    await gm.page.getByLabel("Next session date and time").fill("2031-05-06T19:30");
    await section.getByRole("button", { name: "Save" }).click();
    await expect(section.getByText("Saved.")).toBeVisible();
    for (const p of [gm, ann]) await expect(p.page.locator(".drawer-next")).toContainText("2031");
    await section.getByRole("button", { name: "Clear" }).click();
    for (const p of [gm, ann]) await expect(p.page.locator(".drawer-next")).toHaveText("Next session: Not scheduled");
  });
});

test.describe("the assets tab", () => {
  test("library files become the map or a token; others open", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    const mapId = await asset(gm, "Cavern");
    await asset(gm, "Rules", { file_type: "pdf" });
    await menu(gm.page, "Assets");
    await expect(row(gm.page, "Rules").getByRole("link", { name: "Open" })).toHaveAttribute("href", /\/api\/media\/asset\/\d+\/preview/);
    await expect(row(gm.page, "Rules").getByRole("button")).toHaveCount(0);
    await row(gm.page, "Cavern").getByRole("button", { name: "Map" }).click();
    await expect(gm.page.locator("#mapImage")).toBeVisible();
    await expect(gm.page.locator(".grid-panel")).toBeVisible();         // to line it up
    await expect.poll(async () => JSON.parse(JSON.stringify((await sql("SELECT background FROM session_maps WHERE session_id = ?", [table]))[0]?.background ?? null))?.asset?.lib)
      .toBe(mapId);

    await menu(gm.page, "Assets");
    await row(gm.page, "Cavern").getByRole("button", { name: "Token" }).click();
    await expect(gm.page.getByRole("tab", { name: "Tokens" })).toHaveAttribute("aria-selected", "true");
    await expect(gm.page.locator(".td-name")).toHaveValue("Cavern");
    await gm.page.locator(".td-place").click();
    await expect(ann.page.locator(".token")).toHaveAttribute("aria-label", "Cavern");
  });

  test("lists come in pages, with what friends share", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    const bob = await person(browser, "Bob");
    await befriend(gm, bob);
    await asset(bob, "Shared by Bob", { share_rule: "friends" });
    for (let i = 0; i < 9; i++) await asset(gm, `Mine ${i}`);
    await menu(gm.page, "Assets");
    await expect(row(gm.page, "Mine")).toHaveCount(8);
    await expect(row(gm.page, "Shared by Bob")).toContainText(bob.name);
    await gm.page.getByRole("button", { name: "Next page" }).click();
    await expect(row(gm.page, "Mine")).toHaveCount(1);
    await expect(gm.page.getByText("2 / 2")).toBeVisible();
  });

  test("a file from the computer: map or token", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    await menu(gm.page, "Assets");
    const pick = gm.page.locator('.drawer-pane:visible .drawer-form input[type="file"]');
    await pick.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(gm.page.getByText("Pick an image or a video.")).toBeVisible();
    await pick.setInputFiles(map);
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Cancel" }).click();
    await expect(gm.page.locator(".inline-confirm")).toHaveCount(0);
    await pick.setInputFiles(map);
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Token" }).click();
    await expect(gm.page.locator(".td-name")).toHaveValue("map");
    await menu(gm.page, "Assets");
    await pick.setInputFiles(map);
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Map" }).click();
    await expect(gm.page.locator("#mapImage")).toBeVisible();
  });

  test("importing shows the file at once; a guest has no library", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await menu(gm.page, "Assets");
    await gm.page.locator(".drawer-pane:visible").getByRole("button", { name: "Import from a link" }).click();
    await gm.page.locator("#linkInput").fill("https://example.test/tower.png");
    await gm.page.locator("#importLinkBtn").click();
    await expect(row(gm.page, "tower.png")).toBeVisible();
    await sql("INSERT INTO session_invite_links (token, session_id, role) VALUES (?, ?, 'player')", ["guestlinkguestlink" + gm.id, table]);
    const guest = await open(browser, "guest");
    await guest.goto(`/session.html?id=${table}&invite=guestlinkguestlink${gm.id}`);
    await guest.getByPlaceholder("Your name").fill("Gus");
    await guest.getByRole("button", { name: "Join as guest" }).click();
    await menu(guest, "Assets");
    await expect(guest.getByText("Log in to use your saved asset library here.")).toBeVisible();
  });
});

test.describe("the grid", () => {
  const start = async (page: Page) => {
    await mapTools(page);
    await expect(page.getByText("No map yet.").last()).toBeVisible();
    await dropMap(page);
    await expect(page.locator(".grid-panel")).toBeVisible();
  };
  const savedGrid = async (table: string) => {
    const [r] = await sql("SELECT g.* FROM grid_settings g JOIN session_maps m USING (map_id) WHERE m.session_id = ?", [table]);
    return r ? { type: r.grid_type, width: r.cell_width, height: r.cell_height, xOffset: r.x_offset, show: !!r.show_grid, perCell: r.per_cell, unit: r.unit, diagonals: r.diagonals } : null;
  };
  /** Whether lines are drawn on the map. */
  const drawn = (page: Page) => page.locator("#gridCanvas").evaluate((c: HTMLCanvasElement) => !!c.width && c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some(v => v > 0));

  test("changes show at once, and save themselves for everyone", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const master = await seated(browser, table, "master");
    await start(gm.page);
    await gm.page.locator(".gp-across").fill("14");
    await gm.page.locator(".gp-across").press("Tab");
    await expect(gm.page.locator(".gp-size")).toHaveValue("50");             // 700 / 14
    await expect(gm.page.locator(".gp-across-hint")).toHaveText("× 10 down");
    await systemTab(gm.page);
    await gm.page.getByLabel("Unit").selectOption("m");
    await gm.page.getByLabel("A diagonal counts as").selectOption("alternate");
    await mapTools(gm.page);
    await expect(gm.page.locator(".gp-unit")).toHaveText("meters");
    await expect(gm.page.locator(".gp-per")).toHaveValue("1.5");
    await gm.page.locator(".gp-x-off").fill("10");
    await expect(gm.page.locator(".gp-x-val")).toHaveText("10 px");
    await expect(gm.page.getByRole("status").filter({ hasText: "Saved for everyone" })).toBeVisible();
    await expect.poll(() => savedGrid(table)).toMatchObject({ width: 50, height: 50, unit: "m", perCell: 1.5, diagonals: "alternate", xOffset: 10, type: "orthogonal", show: true });
    await expect(master.page.locator("body")).toBeVisible();
    await master.page.reload();
    await gm.page.reload();
    await mapTools(gm.page);
    await expect(gm.page.locator(".gp-size")).toHaveValue("50");
  });

  test("isometric cells are as wide and as tall as one wants", async ({ browser }) => {
    const { gm: { page }, table } = await ownTable(browser);
    await start(page);
    await page.locator(".gp-across").fill("14");
    await page.locator(".gp-across").press("Tab");
    await expect(page.locator(".gp-height")).toHaveCount(0);
    await page.locator(".gp-type").selectOption("isometric");
    await expect(page.locator(".gp-size")).toHaveValue("50");
    await expect(page.locator(".gp-height")).toHaveValue("25");              // twice as wide as tall, to begin with
    await page.getByLabel("Cells down the map").fill("14");
    await page.getByLabel("Cells down the map").press("Tab");
    await expect(page.locator(".gp-height")).toHaveValue("35");              // 490 / 14
    await expect(page.locator(".gp-size")).toHaveValue("50");
    await expect.poll(() => savedGrid(table)).toMatchObject({ type: "isometric", width: 50, height: 35 });
    await page.locator(".gp-type").selectOption("hex");
    await expect(page.locator(".gp-height")).toHaveCount(0);
    await expect(page.locator(".gp-across-hint")).toHaveText("× 10 down");
  });

  test("is there again, shown or hidden, after leaving and coming back; also for players, and on each map", async ({ browser }) => {
    const { gm: { page }, table } = await ownTable(browser);
    const ann = (await seated(browser, table, "player", "ann")).page;
    await start(page);
    const show = page.locator(".gp-show");
    for (const on of [true, false, true]) {
      await show.setChecked(on);
      await page.locator(".drawer-close").filter({ visible: true }).first().click();        // at once
      await expect.poll(async () => (await savedGrid(table))?.show).toBe(on);
      for (const p of [page, ann]) {
        await expect.poll(() => drawn(p)).toBe(on);
        await p.reload();
        await expect(p.locator("#mapImage")).toBeVisible();
        await expect.poll(() => drawn(p), `after coming back: ${on}`).toBe(on);
      }
      await mapTools(page);
      await expect(show).toBeChecked({ checked: on });
    }
    // another map begins like this one
    await page.locator('.map-add ~ input[type="file"]').setInputFiles({ name: "cellar.png", mimeType: "image/png", buffer: png(420, 420, [90, 60, 60]) });
    await page.getByRole("button", { name: "Look at cellar" }).click();
    await expect.poll(() => page.locator("#mapImage").evaluate((m: HTMLImageElement) => m.naturalWidth)).toBe(420);
    await expect.poll(() => drawn(page)).toBe(true);
    await show.setChecked(false);
    await page.getByRole("button", { name: "Look at Map 1" }).click();
    await expect.poll(() => drawn(page)).toBe(true);
    await page.getByRole("button", { name: "Look at cellar" }).click();
    await expect(show).not.toBeChecked();
  });

  test("what's changed while the connection is down is sent afterwards", async ({ browser }) => {
    const { gm: { page }, table } = await ownTable(browser);
    await start(page);
    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.locator(".gp-show").check();
    await page.locator(".gp-across").fill("14");
    await page.locator(".gp-across").press("Tab");
    await expect(page.getByRole("status").filter({ hasText: "Saving" })).toBeVisible();
    await page.waitForTimeout(1500);
    await page.context().setOffline(false);
    await expect.poll(() => savedGrid(table), { timeout: 20_000 }).toMatchObject({ width: 50, show: true });
    await expect(page.getByRole("status").filter({ hasText: "Saved for everyone" })).toBeVisible();
  });

  test("changes can be undone while the panel is open", async ({ browser }) => {
    const { gm: { page }, table } = await ownTable(browser);
    await start(page);
    const size = page.locator(".gp-size"), before = await size.inputValue();
    await size.fill("35");
    await size.press("Tab");
    await expect.poll(async () => (await savedGrid(table))?.width).toBe(35);
    await page.getByRole("button", { name: "Undo changes" }).click();
    await expect(size).toHaveValue(before);
    await expect.poll(async () => (await savedGrid(table))?.width).toBe(Number(before));
  });

  test("a .uvtt map brings its grid", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await mapTools(gm.page);
    const uvtt = { resolution: { pixels_per_grid: 70 }, image: png(700, 490).toString("base64") };
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "cave.dd2vtt", mimeType: "", buffer: Buffer.from(JSON.stringify(uvtt)) });
    await expect(gm.page.locator(".toast", { hasText: "Map imported with a 70px grid." })).toBeVisible();
    await expect.poll(() => savedGrid(table)).toMatchObject({ width: 70, show: true });
    await gm.page.locator('.map-change ~ input[type="file"]').setInputFiles({ name: "bad.uvtt", mimeType: "", buffer: Buffer.from("nope") });
    await expect(gm.page.locator(".toast", { hasText: "isn't a valid" })).toBeVisible();
  });
});

test.describe("the resources", () => {
  test("are added, reordered, renamed, removed, and saved for everyone", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await tokenForm(gm.page); await tokenForm(ann.page);
    await expect(ann.page.locator(".res-editor")).toHaveCount(0);
    await expect(ann.page.locator(".td-res .res-name")).toHaveText(["HP"]);
    await systemTab(gm.page);
    const names = gm.page.getByLabel("Resource name");
    await gm.page.getByRole("button", { name: "Add resource" }).click();
    await expect(names.nth(1)).toBeFocused();
    const save = gm.page.locator(".drawer-section:has(.res-editor)").getByRole("button", { name: "Save for everyone" });
    await save.click();
    await expect(gm.page.getByText("Give every resource a name.")).toBeVisible();
    await names.nth(1).fill("Defense");
    await gm.page.locator(".res-editor select").nth(1).selectOption("value");
    await gm.page.getByRole("button", { name: "Move up" }).nth(1).click();
    await expect(names.first()).toHaveValue("Defense");
    await names.nth(1).fill("Life");
    await save.click();
    await expect(gm.page.getByText(/^Saved for everyone\./)).toBeVisible();
    for (const p of [gm, ann]) await expect(p.page.locator(".td-res .res-name")).toHaveText(["Defense", "Life"]);
    await expect(ann.page.locator(".td-res .res-single .res-name")).toHaveText(["Defense"]);
    await gm.page.getByRole("button", { name: "Remove Defense" }).click();
    await save.click();
    await expect(ann.page.locator(".td-res .res-name")).toHaveText(["Life"]);
  });

  test("what you're typing isn't overwritten by someone else's save", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const master = await seated(browser, table, "master");
    for (const p of [gm, master]) await systemTab(p.page);
    await gm.page.getByLabel("Resource name").fill("My draft");
    await mapTools(gm.page);                                                 // a look elsewhere doesn't lose it
    await master.page.getByLabel("Resource name").fill("Theirs");
    await master.page.locator(".drawer-section:has(.res-editor)").getByRole("button", { name: "Save for everyone" }).click();
    await expect(gm.page.locator(".td-res .res-name")).toHaveText(["Theirs"]);
    await expect(gm.page.getByLabel("Resource name")).toHaveValue("My draft");
  });
});

test.describe("the door", () => {
  test("a session that doesn't exist, a ban, an invitation, an address without a session", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Player");
    const table = await newTable(gm, "Closed");
    await p.page.goto("/session.html?id=123e4567-e89b-12d3-a456-426614174000");
    await expect(p.page.getByText("This session doesn't exist (anymore).")).toBeVisible();
    await join(p, table, "player");
    await sql("UPDATE session_invites SET status = 'banned' WHERE user_id = ?", [p.id]);
    await p.page.goto(`/session.html?id=${table}`);
    await expect(p.page.getByText("You can't join this session.")).toBeVisible();
    await sql("UPDATE session_invites SET status = 'pending' WHERE user_id = ?", [p.id]);
    await p.page.reload();
    await expect(p.page.getByText("You have a pending invitation.")).toBeVisible();
    await p.page.getByRole("link", { name: "Go to my profile" }).click();
    await expect(p.page).toHaveURL(/profile\.html#sessions$/);
    await p.page.goto("/session.html");
    await expect(p.page).toHaveURL(/profile\.html/);
    problems.length = 0;                                                     // "no session id" stops that page's script
  });

  test("someone logged in joins through a link, and the link disappears from the address", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const token = `tablelinktablelink${gm.id}`;
    await sql("INSERT INTO session_invite_links (token, session_id, role) VALUES (?, ?, 'master')", [token, table]);
    await social(gm.page);
    const p = await person(browser, "Player");
    await p.page.goto(`/session.html?id=${table}&invite=${token}`);
    await p.page.getByRole("button", { name: "Join session" }).click();
    await expect(p.page.locator(".menu-open-button")).toBeVisible();
    await expect(p.page).toHaveURL(new RegExp(`id=${table}$`));
    await expect(row(gm.page, p.name)).toBeVisible();
  });

  test("a guest may log in instead, and comes back", async ({ browser }) => {
    const gm = await person(browser, "Gm");
    const table = await newTable(gm, "Inn");
    const guest = await open(browser, "guest");
    await guest.goto(`/session.html?id=${table}`);
    await guest.getByRole("button", { name: "Ask to join as guest" }).click();
    await expect(guest.getByText("Please type a name")).toBeVisible();
    await guest.getByRole("button", { name: "Log in" }).click();
    await expect(guest).toHaveURL(/login\.html\?next=/);
    await guest.locator("#email").fill(gm.email);
    await guest.locator("#password").fill("correct horse 1");
    await guest.getByRole("button", { name: "Enter" }).click();
    await expect(guest).toHaveURL(new RegExp(`session\\.html\\?id=${table}`));
    await expect(guest.locator(".menu-open-button")).toBeVisible();
  });
});
