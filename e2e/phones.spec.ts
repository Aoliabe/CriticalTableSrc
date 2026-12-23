// Phones: the profile, the session's door and the table fit, and can be used with a finger.
import { test, expect, type Page } from "@playwright/test";
import { asset, befriend, closePanel, join, leaveAll, newTable, open, ownTable, person, png, post, problems, seated, tokenForm } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const SIZES = [{ width: 320, height: 640 }, { width: 390, height: 844 }];
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-${name}.png` }); };

/** What's shown is within the screen, and nothing has to be scrolled sideways. */
async function fits(page: Page, where: string) {
  const out = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("body *")).filter(e => {
    const r = e.getBoundingClientRect();
    return e.checkVisibility({ visibilityProperty: true }) && r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1);
  }).map(e => `${e.tagName}.${e.className}#${e.id}: ${e.textContent?.slice(0, 30)}`));
  expect(out, where).toEqual([]);
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth), where).toBeLessThanOrEqual(0);
}

test("the profile", async ({ browser }) => {
  const me = await person(browser, "Me"), friend = await person(browser, "Friend"), asking = await person(browser, "Asking"), { page } = me;
  await befriend(me, friend);
  await post(asking, "/api/friends/request-by-name", { friendName: me.name });
  await asset(me, "A map with quite a long name, as files often have one");
  await asset(friend, "Something shared", { share_rule: "friends" });
  const mine = await newTable(me, "The long road to the mountains of the north"), theirs = await newTable(friend, "Short");
  await join(friend, mine, "player");
  await join(me, theirs, "player");
  await page.request.post("/api/characters", { data: { name: "Aria of the seven winds" } });
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const tab of ["sessions", "friends", "requests", "assets", "characters", "account"]) {
      await page.goto(`/profile.html#${tab}`);
      await page.reload();
      await expect(page.locator(`[data-panel="${tab}"]`)).toBeVisible();
      await page.waitForLoadState("networkidle");
      await fits(page, `${tab} at ${size.width}`);
      await shot(page, `${tab}-${size.width}`);
    }
    // nothing is under the news button
    await page.locator('[data-tab="sessions"]').click();
    const news = (await page.locator(".news-open-button").boundingBox())!, face = (await page.locator(".profile-avatar").boundingBox())!;
    expect(face.x).toBeGreaterThanOrEqual(news.x + news.width);
    await page.locator(".news-open-button").click();
    await fits(page, `news at ${size.width}`);
    await shot(page, `news-${size.width}`);
    await page.locator(".news-close").click();
    await page.locator("#sessions li", { hasText: "long road" }).getByRole("button", { name: "Manage" }).click();
    await expect(page.locator("#memberList li")).toHaveCount(2);
    await fits(page, `members at ${size.width}`);
    await shot(page, `manage-${size.width}`);
    await page.locator("#manageSessionModal").getByRole("button", { name: "Close", exact: true }).click();
    await page.locator("#sessions li", { hasText: "long road" }).getByRole("button", { name: "Notes" }).click();
    await fits(page, `notes at ${size.width}`);
    await shot(page, `notes-${size.width}`);
    await page.getByRole("button", { name: "Close the notes" }).click();
    await page.locator('[data-tab="characters"]').click();
    await page.locator(".char-tile").click();
    await expect(page.locator(".char-page")).toBeVisible();
    await fits(page, `a character at ${size.width}`);
    await shot(page, `character-${size.width}`);
  }
  await page.goto("/profile.html#sessions");
  await page.locator("#sessions li", { hasText: "long road" }).getByRole("button", { name: "Enter" }).click();
  await expect(page).toHaveURL(/session\.html/);
});

test("the door of a session", async ({ browser }) => {
  const gm = await person(browser, "Gm"), table = await newTable(gm, "The long road to the mountains of the north"), guest = await open(browser, "guest");
  for (const size of SIZES) {
    await guest.setViewportSize(size);
    await guest.goto(`/session.html?id=${table}`);
    await expect(guest.getByPlaceholder("Your name")).toBeVisible();
    await fits(guest, `the door at ${size.width}`);
    await shot(guest, `door-${size.width}`);
  }
  await guest.getByPlaceholder("Your name").fill("Visitor");
  await guest.getByRole("button", { name: "Ask to join as guest" }).click();
  await expect(guest.locator(".gate-spinner")).toBeVisible();
  await fits(guest, "waiting");
  await shot(guest, "waiting");
});

type At = [x: number, y: number];
/** Fingers on the screen. */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const send = (type: "touchStart" | "touchMove" | "touchEnd", ...at: At[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  return {
    send,
    tap: async (at: At) => { await send("touchStart", at); await send("touchEnd"); },
    drag: async ([x, y]: At, [a, b]: At) => {
      await send("touchStart", [x, y]);
      for (let i = 1; i <= 5; i++) await send("touchMove", [x + ((a - x) * i) / 5, y + ((b - y) * i) / 5]);
      await send("touchEnd");
    },
  };
}
const view = (page: Page) => page.locator("#tabletop").evaluate(e => { const m = new DOMMatrix(getComputedStyle(e).transform); return [m.e, m.f, m.a].map(n => Math.round(n * 100) / 100); });

/** A token of that player, put there from the phone. */
async function withToken(page: Page, character?: string) {
  await page.setViewportSize(SIZES[1]!);
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png(20, 20) });
  if (character) await page.locator(".td-character").selectOption({ label: character });
  await page.locator(".td-place").click();
  await expect(page.locator(".token")).toHaveCount(1);
  await closePanel(page);
}

test("the table, with fingers", async ({ browser }) => {
  const { gm, table } = await ownTable(browser), { page } = await seated(browser, table, "player", "ann");
  await withToken(page);
  const f = await fingers(page), token = page.locator(".token");
  const middle = async (): Promise<At> => { const b = (await token.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };

  // one moves the table
  const [x, y, scale] = await view(page) as [number, number, number];
  await f.drag([60, 600], [90, 640]);
  expect(await view(page)).toEqual([x + 30, y + 40, scale]);
  await f.drag([90, 640], [60, 600]);
  // two move and zoom it
  await f.send("touchStart", [100, 600]);
  await f.send("touchStart", [100, 600], [200, 600]);
  await f.send("touchMove", [80, 640], [230, 640]);
  await f.send("touchEnd");
  expect((await view(page))[2]).toBeCloseTo(scale * 1.5, 1);
  await f.send("touchStart", [80, 640]);
  await f.send("touchStart", [80, 640], [230, 640]);
  await f.send("touchMove", [100, 600], [200, 600]);
  await f.send("touchEnd");
  expect(await view(page)).toEqual([x, y, scale]);

  // a token is dragged
  const left = () => gm.page.locator(".token").evaluate(e => (e as HTMLElement).style.cssText);
  const from = await middle(), before = await left();
  await f.drag(from, [from[0] + 70, from[1] + 140]);
  await expect.poll(left).not.toBe(before);
  expect(await view(page)).toEqual([x, y, scale]);
  // a second finger puts it back
  await page.waitForTimeout(400);
  const held = await middle(), there = await left();
  await f.send("touchStart", held);
  await f.send("touchMove", [held[0] + 60, held[1] + 60]);
  await f.send("touchStart", [held[0] + 60, held[1] + 60], [50, 780]);
  await f.send("touchEnd");
  await expect.poll(left).toBe(there);
  await expect.poll(middle).toEqual(held);
  await expect(page.locator(".ruler-label:visible")).toHaveCount(0);
  // tapped, it opens
  await f.tap(held);
  const card = page.locator(".token-card");
  await expect(card).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await shot(page, `card-${size.width}`);
    const b = (await card.boundingBox())!;
    expect([b.x, b.x + b.width <= size.width, b.y + b.height <= size.height]).toEqual([8, true, true]);
  }
  await card.locator(".drawer-close").click();

  // drawn by one finger, dropped by a second; held, it points
  await page.getByRole("button", { name: "Adventure", exact: true }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.locator(".tool-row").getByRole("button", { name: /^Draw/ }).click();
  await expect(page.locator(".adventure-panel")).toBeHidden();                  // out of the way, and still on
  await expect(page.locator(".tool-on")).toBeVisible();
  const drawn = gm.page.locator("#drawUnder > g, #drawOver > g");
  await f.send("touchStart", [60, 600]);
  await f.send("touchMove", [120, 600]);
  await f.send("touchStart", [120, 600], [200, 700]);
  await f.send("touchEnd");
  await f.drag([60, 560], [160, 620]);
  await expect(drawn).toHaveCount(1);
  expect(await view(page)).toEqual([x, y, scale]);
  await shot(page, "drawn");
  await page.locator(".tool-on").click();
  await f.send("touchStart", [60, 660]);
  await expect(gm.page.locator(".ping")).toHaveCount(1);
  await f.send("touchEnd");
  await expect(drawn).toHaveCount(1);

  // an area: the panel waits for its shape; tapped, a finger resizes it by its handle
  await page.getByRole("button", { name: "Adventure", exact: true }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.locator(".tool-row").getByRole("button", { name: /^Area/ }).click();
  await expect(page.locator(".adventure-panel")).toBeVisible();
  await page.locator(".adventure-panel").getByRole("button", { name: /^Circle/ }).click();
  await expect(page.locator(".adventure-panel")).toBeHidden();
  await f.drag([200, 660], [250, 660]);
  await expect(drawn).toHaveCount(2);
  await page.locator(".tool-on").click();
  await f.tap([200, 660]);
  const handle = page.locator(".area-handle"), at = async (): Promise<At> => { const b = (await handle.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };
  await expect(handle).toHaveCount(1);
  const [hx, hy] = await at();
  await f.drag([hx + 14, hy], [hx + 94, hy]);                                   // beside it: a finger isn't exact
  await expect.poll(async () => (await at())[0]).toBeGreaterThan(hx + 40);
  expect(await view(page)).toEqual([x, y, scale]);
  await shot(page, "resized");
});

/** As wide as the screen, with nothing cut by its sides. */
async function holds(page: Page, panel: string, where: string) {
  const p = page.locator(panel);
  await expect.poll(async () => { const b = (await p.boundingBox())!; return [b.x, b.width]; }, { message: where }).toEqual([0, page.viewportSize()!.width]);
  const out = await p.evaluate(e => Array.from(e.querySelectorAll<HTMLElement>("*")).filter(c => { const r = c.getBoundingClientRect(); return c.checkVisibility({ visibilityProperty: true }) && r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).map(c => `${c.tagName}.${c.className} ${c.textContent?.slice(0, 30)}`));
  expect(out, where).toEqual([]);
}

test("the table's panels and windows", async ({ browser }) => {
  test.slow();
  const { table } = await ownTable(browser), ann = await seated(browser, table, "player", "ann"), { page } = ann;
  await post(ann, "/api/characters", { name: "Aria of the seven winds" });
  await page.reload();
  await withToken(page, "Aria of the seven winds");
  await page.locator(".chat-open-button").click();
  await page.locator(".chat-panel textarea, .chat-panel input[type=text]").last().fill("/r 4d6+3 Something long to be rolled here");
  await page.keyboard.press("Enter");
  await expect(page.locator(".chat-msg")).toHaveCount(1);
  await page.locator(".chat-panel .drawer-close").click();
  for (const size of SIZES) {
    const w = size.width;
    await page.setViewportSize(size);
    await shot(page, `table-${w}`);
    await page.locator(".chat-open-button").click();
    await holds(page, ".chat-panel", `chat at ${w}`);
    await shot(page, `chat-${w}`);
    await page.locator(".chat-panel .drawer-close").click();
    for (const [side, panel] of [["menu", ".session-drawer"], ["adventure", ".adventure-panel"], ["notes", ".notes-panel"]] as const) {
      await page.locator(`.${side}-open-button`).click();
      const tabs = page.locator(`${panel} .drawer-tabs [role=tab], ${panel} > [role=tablist] [role=tab]`), n = await tabs.count();
      for (let i = 0; i < Math.max(1, n); i++) {
        if (n) await tabs.nth(i).click();
        await holds(page, panel, `${side} ${i} at ${w}`);
        await shot(page, `${side}-${i}-${w}`);
      }
      await expect(page.locator(".chat-open-button")).toBeHidden();
      await closePanel(page);
    }
    await page.locator(".token").dblclick();
    await page.locator(".tc-sheet").click();
    const b = (await page.locator(".fw").boundingBox())!;
    expect([b.x, b.y, b.width, b.height]).toEqual([0, 0, w, size.height]);
    for (const hidden of [".menu-open-button", ".token-card", ".fw-out"]) await expect(page.locator(hidden)).toBeHidden();
    await shot(page, `sheet-${w}`);
    await page.locator(".fw-min").click();
    await expect(page.locator(".menu-open-button")).toBeVisible();
    await shot(page, `docked-${w}`);
    await page.locator(".fw-dock button").first().click();
    await page.locator(".fw").getByRole("button", { name: /^Close/ }).click();
  }
});
