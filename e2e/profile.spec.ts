// The profile page: sessions, social (friends and requests), assets, characters, the picture and the settings.
import { test, expect, type Page } from "@playwright/test";
import { PASSWORD, PNG, asset, befriend, open, person, post, leaveAll, problems, sql } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const tab = (page: Page, name: string) => page.locator(`[data-tab="${name}"]`).click();
const row = (page: Page, list: string, text: string) => page.locator(`#${list} li`, { hasText: text });
const button = (page: Page, list: string, text: string, name: string) =>
  row(page, list, text).getByRole("button", { name, exact: true });

test.describe("getting around", () => {
  test("the address remembers the tab, and back works", async ({ browser }) => {
    const { page } = await person(browser);
    await expect(page.locator("#sessionName")).toBeVisible();
    await tab(page, "social");
    await expect(page).toHaveURL(/#social$/);
    await expect(page.locator("#friendIdInput")).toBeVisible();
    await expect(page.locator("#sessionName")).toBeHidden();
    await expect(page.locator('[data-tab="social"]')).toHaveAttribute("aria-selected", "true");
    await page.reload();
    await expect(page.locator("#friendIdInput")).toBeVisible();
    await tab(page, "assets");
    await page.goBack();
    await expect(page.locator("#friendIdInput")).toBeVisible();
    await page.goto("/profile.html#requests");                              // the old tabs open Social
    await expect(page.locator('[data-tab="social"]')).toHaveAttribute("aria-selected", "true");
    await page.goto("/profile.html#nonsense");
    await expect(page.locator("#sessionName")).toBeVisible();
  });

  test("without a login you're sent to log in", async ({ browser }) => {
    const page = await open(browser, "stranger");
    await page.goto("/profile.html");
    await expect(page).toHaveURL(/login\.html/);
  });

  test("logging off", async ({ browser }) => {
    const { page } = await person(browser);
    await page.getByRole("button", { name: "Log off" }).click();
    await expect(page).toHaveURL(/index\.html$/);
    expect((await page.request.get("/api/me")).status()).toBe(401);
    expect(await page.evaluate(() => localStorage.getItem("ownerId"))).toBeNull();
  });
});

test.describe("sessions", () => {
  const create = async (page: Page, name: string) => {
    await page.locator("#sessionName").fill(name);
    await page.locator("#createSessionBtn").click();
    await expect(row(page, "sessions", name)).toBeVisible();
  };
  const manage = async (page: Page, name: string) => {
    await button(page, "sessions", name, "Manage").click();
    await expect(page.locator("#memberList li").first()).toBeVisible();
  };
  const inviteTo = async (page: Page, who: string, role = "player") => {
    await page.locator("#newMemberName").fill(who);
    await page.locator("#invitePlayerRole").selectOption(role);
    await page.locator("#addMemberBtn").click();
    await expect(page.getByText(`Invite sent to ${who}.`)).toBeVisible();
  };

  test("are made, entered and deleted", async ({ browser }) => {
    const { page } = await person(browser);
    await page.locator("#createSessionBtn").click();
    await expect(page.getByText("Give the session a name first.")).toBeVisible();
    await create(page, "My &amp; table");
    await expect(page.getByText(/created\./)).toBeVisible();
    await expect(page.locator("#sessionName")).toHaveValue("");
    await expect(page.locator("#sessions li")).toContainText(["owner"]);
    await expect(page.locator("#sessions .new-tag")).toBeVisible();

    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sessions.png` });
    await page.locator("#sessions li").getByRole("button", { name: "Manage" }).click();
    await page.getByRole("button", { name: "Delete session" }).click();
    await page.getByRole("button", { name: "No", exact: true }).click();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/manage.png` });
    await expect(page.locator("#sessions li[data-id]")).toHaveCount(1);
    await page.getByRole("button", { name: "Delete session" }).click();
    await page.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("#manageSessionModal")).toHaveCount(0);
    await expect(page.locator("#sessions li[data-id]")).toHaveCount(0);
  });

  test("an invitation is seen, accepted, and left again", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Player");
    await create(gm.page, "Castle");
    await manage(gm.page, "Castle");
    await inviteTo(gm.page, p.name, "master");
    await expect(row(gm.page, "memberList", p.name)).toContainText("pending");

    await p.page.reload();
    await expect(p.page.locator("#sessionsBadge")).toHaveText("1");
    await button(p.page, "sessions", "Castle", "Accept").click();
    await expect(button(p.page, "sessions", "Castle", "Enter")).toBeVisible();
    await expect(row(p.page, "sessions", "Castle")).toContainText("master");
    await expect(p.page.locator("#sessionsBadge")).toBeHidden();
    await expect(button(p.page, "sessions", "Castle", "Manage")).toHaveCount(0);

    await button(p.page, "sessions", "Castle", "Leave").click();
    await p.page.locator(".inline-confirm").getByRole("button", { name: "Leave" }).click();
    await expect(row(p.page, "sessions", "Castle")).toHaveCount(0);
  });

  test("an invitation can be rejected, and wrong names are refused", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Player");
    await create(gm.page, "Tower");
    await manage(gm.page, "Tower");
    await gm.page.locator("#newMemberName").fill("nobody like this");
    await gm.page.locator("#addMemberBtn").click();
    await expect(gm.page.getByText("User name not found")).toBeVisible();
    await inviteTo(gm.page, p.name);
    await p.page.reload();
    await button(p.page, "sessions", "Tower", "Reject").click();
    await expect(row(p.page, "sessions", "Tower")).toHaveCount(0);
  });

  test("friends are suggested while you type a name", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Zelda");
    await befriend(gm, p);
    await create(gm.page, "Cave");
    await manage(gm.page, "Cave");
    await gm.page.locator("#newMemberName").fill("Zel");
    await expect(gm.page.locator("#friendSuggestions option")).toHaveAttribute("value", p.name);
  });

  test("roles are changed and members removed", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Player");
    await create(gm.page, "Forest");
    await manage(gm.page, "Forest");
    await inviteTo(gm.page, p.name);
    await p.page.reload();
    await button(p.page, "sessions", "Forest", "Accept").click();
    await expect(button(p.page, "sessions", "Forest", "Enter")).toBeVisible();
    await gm.page.reload();
    await manage(gm.page, "Forest");
    await row(gm.page, "memberList", p.name).locator("select").selectOption("admin");
    await expect.poll(async () => (await sql("SELECT role FROM session_invites WHERE user_id = ?", [p.id]))[0].role).toBe("admin");
    await button(gm.page, "memberList", p.name, "Remove").click();
    await expect(row(gm.page, "memberList", p.name)).toHaveCount(0);
  });

  test("the date is saved and shown", async ({ browser }) => {
    const gm = await person(browser, "Gm");
    await create(gm.page, "Harbor");
    await create(gm.page, "Lake");
    await manage(gm.page, "Harbor");
    await gm.page.locator("#editSessionDate").fill("2031-05-06T19:30");
    await expect.poll(async () => (await sql("SELECT scheduled_at FROM sessions WHERE name = 'Harbor' AND user_id = ?", [gm.id]))[0].scheduled_at).not.toBeNull();
    await gm.page.getByRole("button", { name: "Close" }).click();
    await expect(row(gm.page, "sessions", "Harbor")).toContainText("2031");
    await manage(gm.page, "Lake");
    await expect(gm.page.locator("#editSessionDate")).toHaveValue("");       // not the other one's
    await gm.page.getByRole("button", { name: "Close" }).click();
    await gm.page.reload();
    await manage(gm.page, "Harbor");
    await expect(gm.page.locator("#editSessionDate")).toHaveValue("2031-05-06T19:30");
  });

  test("an admin manages and leaves, but doesn't delete", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Admin");
    await create(gm.page, "Keep");
    const [{ session_id }] = await sql("SELECT session_id FROM sessions WHERE name = 'Keep' AND user_id = ?", [gm.id]);
    await sql("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'admin', 'accepted')", [p.id, session_id]);
    await p.page.reload();
    await expect(button(p.page, "sessions", "Keep", "Manage")).toBeVisible();
    await expect(button(p.page, "sessions", "Keep", "Leave")).toBeVisible();
    await manage(p.page, "Keep");
    await expect(p.page.getByRole("button", { name: "Delete session" })).toHaveCount(0);
    await expect(row(p.page, "memberList", gm.name).locator("select")).toHaveCount(0);     // nobody changes the owner
    await expect(button(p.page, "memberList", gm.name, "Remove")).toHaveCount(0);
  });

  test("handing a session over asks first", async ({ browser }) => {
    const gm = await person(browser, "Gm"), p = await person(browser, "Heir");
    await create(gm.page, "Throne");
    const [{ session_id }] = await sql("SELECT session_id FROM sessions WHERE name = 'Throne' AND user_id = ?", [gm.id]);
    await sql("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'player', 'accepted')", [p.id, session_id]);
    const ownerNow = async () => (await sql("SELECT user_id FROM sessions WHERE session_id = ?", [session_id]))[0].user_id;
    await manage(gm.page, "Throne");
    const select = row(gm.page, "memberList", p.name).locator("select");
    await select.selectOption("owner");
    await gm.page.waitForTimeout(300);
    expect(await ownerNow()).toBe(gm.id);
    await gm.page.getByRole("button", { name: "No", exact: true }).click();
    await expect(select).toHaveValue("player");
    await select.selectOption("owner");
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Hand over" }).click();
    await expect.poll(ownerNow).toBe(p.id);
    await gm.page.getByRole("button", { name: "Close" }).click();
    await expect(row(gm.page, "sessions", "Throne")).toContainText("admin");
  });

  test("every member of a big table can be reached", async ({ browser }) => {
    const gm = await person(browser, "Gm");
    await create(gm.page, "Crowd");
    const [{ session_id }] = await sql("SELECT session_id FROM sessions WHERE name = 'Crowd' AND user_id = ?", [gm.id]);
    for (let i = 0; i < 9; i++) {
      const { insertId } = await sql("INSERT INTO users (email, password, display_name) VALUES (?, 'x', ?)", [`crowd-${gm.id}-${i}@example.test`, `Crowd ${gm.id} ${i}`]);
      await sql("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'player', 'accepted')", [insertId, session_id]);
    }
    await manage(gm.page, "Crowd");
    await expect(gm.page.locator("#memberList li")).toHaveCount(8);
    await gm.page.locator("#memberListPagination").getByRole("button", { name: "Next" }).click();
    await expect(gm.page.locator("#memberList li")).toHaveCount(2);
    await expect(gm.page.locator("#memberList select").first()).toBeVisible();
  });

  test("come in pages of ten", async ({ browser }) => {
    const gm = await person(browser, "Gm");
    for (let i = 0; i < 11; i++)
      await sql("INSERT INTO sessions (session_id, name, user_id, created_at) VALUES (UUID(), ?, ?, NOW() - INTERVAL ? DAY)", [`Page ${i}`, gm.id, i + 2]);
    await gm.page.reload();
    await expect(gm.page.locator("#sessions li")).toHaveCount(10);
    await gm.page.locator("#sessionsPagination").getByRole("button", { name: "Next" }).click();
    await expect(gm.page.locator("#sessions li")).toHaveCount(1);
    await gm.page.locator("#sessions li").getByRole("button", { name: "Manage" }).click();
    await gm.page.getByRole("button", { name: "Delete session" }).click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
    await expect(gm.page.locator("#sessions li")).toHaveCount(10);           // back to a page that exists
  });
});

test.describe("friends", () => {
  test("are asked, accepted and removed", async ({ browser }) => {
    const a = await person(browser, "Ann", "#social"), b = await person(browser, "Bob", "#social");
    await a.page.locator("#addFriendBtn").click();
    await expect(a.page.getByText("Type your friend's display name first.")).toBeVisible();
    await a.page.locator("#friendIdInput").fill("nobody like this");
    await a.page.locator("#addFriendBtn").click();
    await expect(a.page.getByText("User not found")).toBeVisible();
    await a.page.locator("#friendIdInput").fill(b.name);
    await a.page.locator("#addFriendBtn").click();
    await expect(a.page.getByText(/Friend request sent/)).toBeVisible();
    await expect(a.page.locator("#socialBadge")).toBeHidden();               // only what waits for you
    await expect(row(a.page, "outgoingRequests", b.name)).toBeVisible();

    await b.page.reload();
    await expect(b.page.locator("#socialBadge")).toHaveText("1");
    await button(b.page, "incomingRequests", a.name, "Accept").click();
    await expect(b.page.locator("#incomingRequests")).toBeHidden();         // no requests, no list
    await expect(b.page.locator("#socialBadge")).toBeHidden();
    await b.page.locator("#friendSearch").fill("nobody like this");
    await expect(b.page.getByText("No friend with that name.")).toBeVisible();
    await b.page.locator("#friendSearch").fill(a.name.slice(1));
    await button(b.page, "friendsList", a.name, "Unfriend").click();
    await b.page.locator(".inline-confirm").getByRole("button", { name: "Remove" }).click();
    await expect(b.page.getByText("No friend with that name.")).toBeVisible();
    await b.page.locator("#friendSearch").fill("");
    await expect(b.page.getByText(/You haven't added friends yet/)).toBeVisible();
  });

  test("requests can be denied, or taken back", async ({ browser }) => {
    const a = await person(browser, "Ann", "#social"), b = await person(browser, "Bob", "#social");
    await post(a, "/api/friends/request-by-name", { friendName: b.name });
    await b.page.reload();
    await button(b.page, "incomingRequests", a.name, "Deny").click();
    await expect(b.page.locator("#incomingRequests")).toBeHidden();
    await post(a, "/api/friends/request-by-name", { friendName: b.name });
    await a.page.reload();
    await button(a.page, "outgoingRequests", b.name, "Cancel").click();
    await expect(a.page.locator("#outgoingRequests")).toBeHidden();
  });
});

test.describe("assets", () => {
  test("are imported from a link, shared and deleted", async ({ browser }) => {
    const p = await person(browser, "Artist", "#assets");
    await p.page.getByRole("button", { name: "Import from a link" }).click();
    await p.page.locator("#importLinkBtn").click();
    await expect(p.page.getByText("Paste a link first.")).toBeVisible();
    await p.page.locator("#linkInput").fill("https://example.test/not-a-picture");
    await p.page.locator("#importLinkBtn").click();
    await expect(p.page.getByText("That link doesn't look like an image or video.")).toBeVisible();
    await p.page.locator("#linkInput").fill("https://example.test/dragon.png");
    await p.page.locator("#importLinkBtn").click();
    await expect(p.page.locator(".toast")).toHaveText("Asset imported.");
    const dragon = row(p.page, "assets", "dragon.png");
    await expect(dragon).toContainText("[image]");                           // shown without reloading

    await dragon.locator("select").selectOption("friends");
    await expect.poll(async () => (await sql("SELECT share_rule FROM user_assets WHERE user_id = ?", [p.id]))[0].share_rule).toBe("friends");
    await dragon.getByRole("button", { name: "Preview" }).click();
    await expect(p.page.locator(".modal-content img[src*='/preview']")).toBeVisible();
    await p.page.locator(".modal-content").getByRole("button", { name: "Close" }).click();
    await dragon.getByRole("button", { name: "Remove" }).click();
    await p.page.locator(".inline-confirm").getByRole("button", { name: "Remove" }).click();
    await expect(dragon).toHaveCount(0);
  });

  test("of friends can be seen and copied", async ({ browser }) => {
    const a = await person(browser, "Ann", "#assets"), b = await person(browser, "Bob");
    await befriend(a, b);
    await asset(b, "Shared map", { share_rule: "friends" });
    await asset(b, "Secret map");
    await a.page.reload();
    await expect(row(a.page, "friendsAssets", "Shared map")).toContainText(b.name);
    await expect(row(a.page, "friendsAssets", "Secret map")).toHaveCount(0);
    await button(a.page, "friendsAssets", "Shared map", "Clone").click();
    await expect(a.page.getByText("Copied to your assets.")).toBeVisible();
    await expect(row(a.page, "assets", "Shared map")).toBeVisible();
  });

  test("come in pages of ten", async ({ browser }) => {
    const p = await person(browser, "Artist");
    for (let i = 0; i < 11; i++) await asset(p, `File ${i}`);
    await p.page.goto("/profile.html#assets");
    await p.page.reload();
    await expect(p.page.locator("#assets li")).toHaveCount(10);
    await p.page.locator("#assetPagination").getByRole("button", { name: "Next" }).click();
    await expect(p.page.locator("#assets li")).toHaveCount(1);
    await expect(p.page.locator("#assetPagination")).toContainText("Page 2 of 2");
  });

  test("a PDF opens as a page, not as a broken picture", async ({ browser }) => {
    const p = await person(browser, "Artist", "#assets");
    await asset(p, "Rules", { file_type: "pdf" });
    await p.page.reload();
    const opened = p.page.context().waitForEvent("page");
    await row(p.page, "assets", "Rules").getByText("Preview").click();
    expect((await opened).url()).toMatch(/\/api\/media\/asset\/\d+\/preview$/);
  });

  test("a cloud account is linked and unlinked", async ({ browser }) => {
    const p = await person(browser, "Artist", "#assets");
    await expect(p.page.locator("#authorizeOneDriveBtn")).toHaveText("Authorize OneDrive Access");
    await sql("INSERT INTO user_authorizations (user_id, provider, access_token, refresh_token, expires_at) VALUES (?, 'google', 'a', 'r', NOW() + INTERVAL 1 HOUR)", [p.id]);
    await p.page.reload();
    const google = p.page.locator("#authorizeGoogleDriveBtn");
    await expect(google).toHaveText("Google Drive Linked");
    await google.hover();
    await expect(google).toHaveText("Cancel Authorization?");
    await google.click();
    await expect.poll(async () => (await sql("SELECT COUNT(*) AS n FROM user_authorizations WHERE user_id = ?", [p.id]))[0].n).toBe(0);
    await p.page.mouse.move(0, 0);
    await expect(google).toHaveText("Authorize Google Drive Access");
  });

  test("coming back from linking a cloud says how it went", async ({ browser }) => {
    const p = await person(browser, "Artist");
    await p.page.goto("/profile.html?linked=google");
    await expect(p.page.locator(".toast")).toHaveText("Google Drive is linked.");
    await expect(p.page.locator("#authorizeGoogleDriveBtn")).toBeVisible();
    await expect(p.page).toHaveURL(/profile\.html#assets$/);
    await p.page.goto("/profile.html?linkError=onedrive");
    await expect(p.page.locator(".toast")).toContainText("Couldn't link OneDrive");
  });

  test("importing from a cloud that isn't linked says so", async ({ browser }) => {
    const p = await person(browser, "Artist", "#assets");
    for (const [button, name] of [["Import from OneDrive", "OneDrive"], ["Import from Google Drive", "Google Drive"]] as const) {
      await p.page.getByRole("button", { name: button }).click();
      await expect(p.page.locator(".toast", { hasText: name })).toContainText(`Connect ${name}`);
    }
    await expect(p.page.locator("#onedrive-modal")).toBeHidden();
  });

  test("files are picked from OneDrive", async ({ browser }) => {
    const p = await person(browser, "Artist", "#assets");
    await sql("INSERT INTO user_authorizations (user_id, provider, access_token, refresh_token, expires_at) VALUES (?, 'onedrive', 'a', 'r', NOW() + INTERVAL 1 HOUR)", [p.id]);
    const file = { id: "f1", name: "castle.png", file: { mimeType: "image/png" } };
    await p.page.route("https://graph.microsoft.com/**", r => r.fulfill({
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      json: r.request().url().includes("/items/d1/") ? { value: [file] } : { value: [{ id: "d1", name: "Maps", folder: {} }] },
    }));
    // the backend would ask Microsoft too; it answers as if the file were there
    let added: any;
    await p.page.route("**/api/media/add", async r => { added = r.request().postDataJSON(); await r.fulfill({ json: { success: true, asset_id: 1 } }); });
    await p.page.getByRole("button", { name: "Import from OneDrive" }).click();
    await p.page.locator(".folder-item", { hasText: "Maps" }).click();
    await p.page.locator("#onedrive-token-confirm").click();
    await expect(p.page.getByText("Pick a file first.")).toBeVisible();
    await p.page.locator(".file-item", { hasText: "castle.png" }).click();
    await p.page.locator("#onedrive-token-confirm").click();
    await expect(p.page.locator(".toast")).toHaveText("Asset imported.");
    expect(added).toMatchObject({ provider: "onedrive", link: "f1", file_type: "image", title: "castle.png", file_extension: "png", share_rule: "private" });
    await expect(p.page.locator("#onedrive-modal")).toBeHidden();
  });
});

test.describe("characters", () => {
  const create = async (page: Page, name: string) => {
    await page.getByPlaceholder("New character's name").fill(name);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/#characters\/\d+/);
  };

  test("are made, renamed, shown and deleted", async ({ browser }) => {
    const { page } = await person(browser, "Bard", "#characters");
    await expect(page.getByText("No characters yet.")).toBeVisible();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("Give the character a name.")).toBeVisible();
    await create(page, "Aria");
    await page.getByLabel("Character name").fill("Aria the Bard");
    await page.getByLabel("Character name").blur();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.getByRole("checkbox", { name: /everyone at a table can open the sheet/ }).check();
    await page.reload();                                                     // still on its own page
    await expect(page.getByLabel("Character name")).toHaveValue("Aria the Bard");
    await expect(page.getByRole("checkbox", { name: /everyone at a table/ })).toBeChecked();
    await page.getByText("All characters").click();
    await expect(page.locator(".char-tile")).toContainText("No sheet yet");
    await page.locator(".char-tile").click();
    await page.getByRole("button", { name: "Delete character" }).click();
    await page.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No characters yet.")).toBeVisible();
  });

  test("a name can't be emptied", async ({ browser }) => {
    const { page } = await person(browser, "Bard", "#characters");
    await create(page, "Boris");
    await page.getByLabel("Character name").fill("  ");
    await page.getByLabel("Character name").blur();
    await expect(page.getByText("Give the character a name")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Character name")).toHaveValue("Boris");
  });

  test("get sheet files from the library; they can be replaced and removed", async ({ browser }) => {
    const p = await person(browser, "Bard", "#characters");
    await asset(p, "Sheet one", { file_type: "pdf" });
    await asset(p, "Sheet two", { file_type: "pdf" });
    await create(p.page, "Cora");
    await p.page.getByLabel("Choose from your library").selectOption({ label: "Sheet one" });
    await p.page.getByRole("button", { name: "Use", exact: true }).click();
    await expect(p.page.locator(".char-files li")).toContainText(["Sheet one"]);

    await p.page.getByRole("button", { name: "Replace" }).click();
    await p.page.getByRole("button", { name: "Choose from your library" }).click();
    await p.page.locator(".pick-lib-item", { hasText: "Sheet two" }).click();
    await p.page.getByRole("button", { name: "Use", exact: true }).click();
    await p.page.getByRole("button", { name: "Save changes" }).click();
    await expect(p.page.locator(".char-files li")).toHaveCount(1);
    await expect(p.page.locator(".char-files li")).toContainText(["Sheet two"]);
    await p.page.getByRole("button", { name: "Remove", exact: true }).click();
    await p.page.locator(".inline-confirm").getByRole("button", { name: "Remove" }).click();
    await expect(p.page.getByText("No sheet yet")).toBeVisible();
  });

  test("get a picture, framed, and lose it again", async ({ browser }) => {
    const p = await person(browser, "Bard", "#characters");
    const id = await asset(p, "Face");
    await create(p.page, "Dora");
    await p.page.getByRole("button", { name: "Change the picture" }).click();
    await p.page.getByRole("button", { name: "Choose from your library" }).click();
    await p.page.locator(".pick-lib-item", { hasText: "Face" }).dblclick();
    await p.page.locator(".token-editor-controls input[type=range]").fill("2");
    await p.page.getByRole("button", { name: "Save changes" }).click();
    await expect(p.page.locator(".pick-modal")).toHaveCount(0);
    await expect(p.page.locator(".char-portrait .token-media")).toBeVisible();
    expect((await sql("SELECT portrait_asset, portrait_scale FROM user_characters WHERE user_id = ?", [p.id]))[0]).toEqual({ portrait_asset: id, portrait_scale: 2 });
    await p.page.getByRole("button", { name: "Change the picture" }).click();
    await p.page.getByRole("button", { name: "Remove the picture" }).click();
    await p.page.getByRole("button", { name: "Save changes" }).click();
    await expect(p.page.locator(".char-portrait .token-media")).toHaveCount(0);
    await expect(p.page.locator(".char-portrait")).toContainText("D");
  });

  test("show the tables they're on", async ({ browser }) => {
    const p = await person(browser, "Bard", "#characters");
    await create(p.page, "Egon");
    const [{ character_id }] = await sql("SELECT character_id FROM user_characters WHERE user_id = ?", [p.id]);
    await sql("INSERT INTO sessions (session_id, name, user_id) VALUES (UUID(), 'The Inn', ?)", [p.id]);
    await sql("INSERT INTO session_maps (map_id, session_id, name, tokens) SELECT UUID(), session_id, 'Old', ? FROM sessions WHERE user_id = ?",
      [JSON.stringify([{ id: "t", character: character_id }]), p.id]);
    await p.page.reload();
    await expect(p.page.locator(".char-tables a")).toHaveText("The Inn");
    await expect(p.page.locator(".char-tables a")).toHaveAttribute("href", /\/session\.html\?id=[0-9a-f-]{36}/);
    await p.page.getByText("All characters").click();
    await expect(p.page.locator(".char-tile")).toContainText("At The Inn");
  });
});

test.describe("your picture", () => {
  test("is the chicken until you choose one from your library", async ({ browser }) => {
    const p = await person(browser, "Face");
    await asset(p, "Me");
    await expect(p.page.locator("#user-token-container img")).toHaveAttribute("src", /chicken/);
    await p.page.locator("#user-token-container").click();
    await p.page.getByRole("button", { name: "Choose from your library" }).click();
    await p.page.getByPlaceholder("Search your library").fill("me");
    await p.page.locator(".pick-lib-item", { hasText: "Me" }).click();
    await p.page.getByRole("button", { name: "Use", exact: true }).click();
    await p.page.locator(".token-editor-controls input[type=range]").fill("3");
    await p.page.getByRole("button", { name: "Save changes" }).click();
    await expect(p.page.locator("#user-token-container img")).toHaveAttribute("src", /token-image/);
    expect((await sql("SELECT is_user_token, token_scale FROM user_assets WHERE user_id = ?", [p.id]))[0]).toEqual({ is_user_token: 1, token_scale: 3 });

    await p.page.reload();
    await p.page.locator("#user-token-container").click();
    await p.page.getByRole("button", { name: "Remove the picture" }).click();
    await p.page.getByRole("button", { name: "Save changes" }).click();
    await expect(p.page.locator("#user-token-container img")).toHaveAttribute("src", /chicken/);
  });

  test("a file from the computer needs a cloud to live in", async ({ browser }) => {
    const p = await person(browser, "Face");
    await p.page.locator("#user-token-container").click();
    await p.page.locator(".pick-stage input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
    await expect(p.page.getByText(/Connect Google Drive or OneDrive/)).toBeVisible();
    await p.page.keyboard.press("Escape");
    await expect(p.page.locator(".pick-modal")).toHaveCount(0);
  });
});

test("what's new: told once, and there to read again", async ({ browser }) => {
  const { page } = await person(browser);
  const button = page.getByRole("button", { name: "What's new" }), panel = page.getByRole("complementary", { name: "What's new" });
  await expect(button.locator(".tab-badge")).toHaveText("1");
  await button.click();
  await expect(panel.getByText("Goblin balloons feature coming soon!")).toBeVisible();
  await expect(panel.locator(".news-item.unread")).toHaveCount(1);
  if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/news.png` }); }
  await panel.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(button.locator(".tab-badge")).toHaveCount(0);
  await button.click();
  await expect(panel.locator(".news-item")).toHaveCount(1);
  await expect(panel.locator(".news-item.unread")).toHaveCount(0);
});

test.describe("account", () => {
  const account = (page: Page) => page.getByRole("tab", { name: "Account" }).click();

  test("the name is changed, and shown at once", async ({ browser }) => {
    const p = await person(browser, "Old"), save = p.page.getByRole("button", { name: "Save changes" });
    await account(p.page);
    await expect(p.page.locator("#newDisplayName")).toHaveValue(p.name);
    await expect(save).toBeDisabled();
    await p.page.locator("#newDisplayName").fill("A");
    await save.click();
    await expect(p.page.getByText(/2 to 30/)).toBeVisible();
    await p.page.locator("#newDisplayName").fill(`New ${p.id}`);
    await save.click();
    await expect(p.page.locator("#user")).toHaveText(`New ${p.id}`);
    await expect(save).toBeDisabled();
  });

  test("the email is changed with the current password", async ({ browser }) => {
    const p = await person(browser, "Mail"), save = p.page.getByRole("button", { name: "Save changes" });
    await account(p.page);
    await expect(p.page.locator("#emailPassword")).toBeHidden();             // only asked when it's needed
    await p.page.locator("#newEmail").fill(`new-${p.email}`);
    await p.page.locator("#emailPassword").fill("wrong");
    await save.click();
    await expect(p.page.getByText("Current password is incorrect")).toBeVisible();
    await p.page.locator("#emailPassword").fill(PASSWORD);
    await save.click();
    await expect(p.page.locator("#emailPassword")).toBeHidden();
    await expect(p.page.locator("#newEmail")).toHaveValue(`new-${p.email}`);
    await expect(p.page.locator("#user")).toHaveText(p.name);                // the name stays
  });

  test("the password is changed: the old one, the new one twice, and everyone logs in again", async ({ browser }) => {
    const p = await person(browser, "Pass"), tablet = await open(browser, "tablet"), button = p.page.getByRole("button", { name: "Change password" });
    expect((await tablet.request.post("/api/login", { data: { email: p.email, password: PASSWORD } })).status()).toBe(200);
    await tablet.goto("/profile.html");
    await expect(tablet.locator("#user")).toContainText(p.name);

    await account(p.page);
    if (process.env.SHOTS) await p.page.screenshot({ path: `${process.env.SHOTS}/account.png`, fullPage: true });
    await p.page.locator("#currentPassword").fill("wrong one 1");
    await p.page.locator("#newPassword").fill("brand new 3");
    await p.page.locator("#newPasswordAgain").fill("brand new 4");
    await expect(p.page.getByText("Passwords don't match")).toBeVisible();
    await button.click();
    await p.page.locator("#newPasswordAgain").fill("brand new 3");
    await button.click();
    await expect(p.page.getByText("Current password is incorrect")).toBeVisible();
    await p.page.locator("#currentPassword").fill(PASSWORD);
    await button.click();
    for (const page of [p.page, tablet]) {
      await expect(page).toHaveURL(/login\.html/);
      await expect(page.getByText("Your password was changed. Please log in again.")).toBeVisible();
    }
    await p.page.locator("#email").fill(p.email);
    await p.page.locator("#password").fill("brand new 3");
    await p.page.getByRole("button", { name: "Enter" }).click();
    await expect(p.page.locator("#user")).toContainText(p.name);
  });
});
