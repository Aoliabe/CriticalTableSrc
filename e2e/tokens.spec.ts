// Tokens: putting them on the table, their card and details, and the character sheets behind them.
import { test, expect, type Page } from "@playwright/test";
import { PNG, asset, ownTable, png, post, leaveAll, problems, seated, sql, type Someone, closePanel, tokenForm, social, systemTab } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const menu = async (page: Page, tab?: string) => {
  if (await page.locator(".session-drawer").isHidden()) await page.locator(".menu-open-button").click();
  if (tab) await page.getByRole("tab", { name: tab }).click();
};
const file = (name: string, color?: [number, number, number]) => ({ name, mimeType: "image/png", buffer: png(40, 40, color) });
const token = (page: Page, name: string) => page.locator(`.token[aria-label^="${name}"]`);

async function place(page: Page, name: string) {
  await tokenForm(page);
  await page.locator('.token-new .token-picture input[type="file"]').setInputFiles(file(`${name}.png`));
  await page.locator(".td-place").click();
  await expect(token(page, name)).toBeVisible();
}
/** Closes the panel (it may cover the token) and opens the token's card. */
async function card(page: Page, name: string) {
  await closePanel(page);
  await token(page, name).dblclick();
  await expect(page.locator(".token-card")).toBeVisible();
}
const label = (page: Page, name: string) => expect(token(page, name).first());

test.describe("adding a token", () => {
  test("with everything filled in; the form starts over afterwards", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await tokenForm(gm.page);
    await gm.page.locator(".td-place").click();
    await expect(gm.page.getByText("Choose an image first.")).toBeVisible();
    const input = gm.page.locator('.token-new .token-picture input[type="file"]');
    await input.setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(gm.page.getByText("Pick an image or a video file.")).toBeVisible();
    await input.setInputFiles(file("goblin_archer-2.png"));
    await expect(gm.page.locator(".td-name")).toHaveValue("goblin archer 2");
    await gm.page.locator(".token-new input[type=range]").fill("2");
    await gm.page.locator(".td-size").selectOption("2");
    await gm.page.locator(".td-res").getByLabel("HP maximum").fill("12");
    await gm.page.locator(".td-res").getByLabel("HP maximum").press("Tab");
    await expect(gm.page.locator(".td-res").getByLabel("HP now")).toHaveValue("12");      // starts full
    await gm.page.locator(".token-new textarea").fill("sneaky");
    await gm.page.locator(".td-place").click();
    await expect(gm.page.locator(".toast", { hasText: "goblin archer 2 is on the table." })).toBeVisible();
    await label(gm.page, "goblin archer 2").toHaveAttribute("aria-label", "goblin archer 2, HP 12/12");
    await label(gm.page, "goblin").toHaveAttribute("title", "goblin archer 2\nHP 12/12\nsneaky");
    await label(ann.page, "goblin").toHaveAttribute("title", "goblin archer 2\nUnhurt");            // a monster's
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0])
      .toMatchObject({ size: 2, notes: "sneaky", crop: { scale: 2 } });
    await expect(gm.page.locator(".td-name")).toHaveValue("");
    await expect(gm.page.locator(".td-size")).toHaveValue("1");
    await expect(gm.page.locator(".td-res").getByLabel("HP now")).toHaveValue("");
    await expect(gm.page.locator(".token-drop")).toBeVisible();
  });

  test("Clear empties the form", async ({ browser }) => {
    const { gm: { page } } = await ownTable(browser);
    await tokenForm(page);
    await page.locator('.token-new .token-picture input[type="file"]').setInputFiles(file("orc.png"));
    await expect(page.locator(".td-name")).toHaveValue("orc");
    await page.locator(".td-clear").click();
    await expect(page.locator(".td-name")).toHaveValue("");
    await expect(page.locator(".token-drop")).toBeVisible();
  });

  test("from a character: its picture, name and sheet come along", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const face = await asset(gm, "Face");
    const { character } = await post(gm, "/api/characters", { name: "Aria", portrait: face });
    await gm.page.reload();
    await tokenForm(gm.page);
    await gm.page.locator(".td-character").selectOption({ label: "Aria" });
    await expect(gm.page.locator(".td-name")).toHaveValue("Aria");
    await expect(gm.page.locator(".token-new .token-media")).toBeVisible();
    await gm.page.locator(".td-place").click();
    await expect(token(gm.page, "Aria")).toBeVisible();
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0])
      .toMatchObject({ character: character.id, asset: { lib: face } });
  });

  test("a file dropped on the table: the master is asked what it is, a player's is a token", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const drop = (page: Page, name: string, type = "image/png") => page.evaluate(([b64, n, t]) => {
      const bytes = Uint8Array.from(atob(b64!), c => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], n!, { type: t! }));
      document.getElementById("viewport")!.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 300, clientY: 200 }));
    }, [png(40, 40).toString("base64"), name, type]);
    await drop(gm.page, "notes.txt", "text/plain");
    await expect(gm.page.locator(".toast")).toContainText("Drop an image, a video, a PDF");
    await drop(gm.page, "wolf.png");
    await expect(gm.page.locator(".drop-choice")).toContainText("wolf.png");
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Cancel" }).click();
    await expect(gm.page.locator(".drop-choice")).toHaveCount(0);
    await drop(gm.page, "wolf.png");
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Token" }).click();
    await expect(gm.page.locator(".td-name")).toHaveValue("wolf");
    await drop(gm.page, "field.png");
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Map", exact: true }).click();
    await expect(gm.page.locator("#mapImage")).toBeVisible();
    // handouts, and PDFs
    await drop(gm.page, "letter.png");
    await expect(gm.page.locator(".drop-choice button")).toHaveText(["Map", "New map", "Token", "Handout", "×"]);
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Handout" }).click();
    await expect(gm.page.locator(".handout-title")).toHaveText(["letter"]);
    await drop(gm.page, "rules.pdf", "application/pdf");
    await expect(gm.page.locator(".drop-choice button")).toHaveText(["Character sheet", "Handout", "×"]);
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Handout" }).click();
    await expect(gm.page.locator(".handout-title")).toHaveText(["rules", "letter"]);
    await drop(gm.page, "hero.pdf", "application/pdf");
    await gm.page.locator(".drop-choice").getByRole("button", { name: "Character sheet" }).click();
    await expect(gm.page.locator(".master-panel .td-sheet")).toContainText("Connect Google Drive or OneDrive in your profile (Assets) first.");
    // players aren't asked
    const ann = await seated(browser, table, "player", "Ann");
    await drop(ann.page, "bear.png");
    await expect(ann.page.locator(".drop-choice")).toHaveCount(0);
    await expect(ann.page.locator(".adventure-panel .td-name")).toHaveValue("bear");
    await drop(ann.page, "bear.pdf", "application/pdf");
    await expect(ann.page.locator(".adventure-panel .td-sheet")).toContainText("Connect Google Drive or OneDrive in your profile (Assets) first.");
    const watcher = await seated(browser, table, "spectator");
    await drop(watcher.page, "wolf.png");
    await expect(watcher.page.locator(".toast")).toContainText("Spectators can't change the table.");
  });
});

test.describe("a token's card", () => {
  test("changes name, size, notes and resources, for everyone", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(gm.page, "Orc");
    await card(gm.page, "Orc");
    const c = gm.page.locator(".token-card");
    await expect(c.locator(".tc-title")).toHaveText("Orc");
    await expect(c.locator(".tc-name")).toBeFocused();
    await c.locator(".tc-name").fill("Orc chief");
    await c.locator(".tc-name").press("Tab");
    await expect(c.locator(".tc-title")).toHaveText("Orc chief");
    await c.getByLabel("HP maximum").fill("20");
    await c.getByLabel("HP maximum").press("Enter");
    await c.getByLabel("HP now").fill("7");
    await c.getByLabel("HP now").press("Enter");
    await c.locator("textarea").fill("angry");
    await c.locator("textarea").blur();
    const before = await token(ann.page, "Orc").evaluate(e => (e as HTMLElement).offsetWidth);
    await c.locator("select").first().selectOption("2");
    await label(ann.page, "Orc").toHaveAttribute("title", "Orc chief\nBadly wounded");           // a monster's
    await label(gm.page, "Orc").toHaveAttribute("title", "Orc chief\nHP 7/20\nangry");
    await expect(gm.page.locator(".token-bar-text")).toHaveText("7/20");
    await expect.poll(() => token(ann.page, "Orc").evaluate(e => (e as HTMLElement).offsetWidth)).toBe(before * 2);

    // and what others change shows in the open card
    const master = await seated(browser, table, "master");
    await card(master.page, "Orc");
    await master.page.locator(".token-card").getByLabel("HP now").fill("3");
    await master.page.locator(".token-card").getByLabel("HP now").press("Enter");
    await expect(c.getByLabel("HP now")).toHaveValue("3");
    await c.getByRole("button", { name: "Close" }).click();
    await expect(c).toHaveCount(0);
  });

  test("is read-only for those who may not change the token", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(gm.page, "Orc");
    await expect(token(ann.page, "Orc")).toHaveClass(/token-locked/);
    await card(ann.page, "Orc");
    await expect(ann.page.locator(".tc-name")).toBeDisabled();
    await expect(ann.page.locator(".token-card").getByLabel("HP now")).toHaveCount(0);
    await expect(ann.page.locator(".tc-remove")).toBeDisabled();
    await ann.page.locator("#viewport").click({ position: { x: 5, y: 500 } });
    await expect(ann.page.locator(".token-card")).toHaveCount(0);
  });

  test("removes the token, after asking", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(gm.page, "Orc");
    await card(gm.page, "Orc");
    await gm.page.locator(".tc-remove").click();
    await gm.page.getByRole("button", { name: "No", exact: true }).click();
    await gm.page.locator(".tc-remove").click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Remove" }).click();
    for (const p of [gm, ann]) await expect(p.page.locator(".token")).toHaveCount(0);
    await expect(gm.page.locator(".token-card")).toHaveCount(0);
  });

  test("new resources appear in an open card", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const master = await seated(browser, table, "master");
    await place(gm.page, "Orc");
    await card(gm.page, "Orc");
    await systemTab(master.page);
    await master.page.getByRole("button", { name: "Add resource" }).click();
    await master.page.getByLabel("Resource name").nth(1).fill("Mana");
    await master.page.locator(".drawer-section:has(.res-editor)").getByRole("button", { name: "Save for everyone" }).click();
    await expect(gm.page.locator(".token-card .res-name")).toHaveText(["HP", "Mana"]);
  });
});

test.describe("a token's details in the panel", () => {
  const details = async (page: Page, name: string) => {
    await card(page, name);
    await page.getByRole("button", { name: "More…" }).click();
    await expect(page.locator(".token-view:not(.token-new)")).toBeVisible();
  };

  test("change what the card changes, frame the picture, and go back", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(gm.page, "Orc");
    await details(gm.page, "Orc");
    await expect(gm.page.locator(".token-card")).toHaveCount(0);
    await expect(gm.page.locator(".drawer-view .drawer-pane-title")).toHaveText("Orc");
    await gm.page.locator(".tv-name").fill("Ogre");
    await gm.page.locator(".tv-name").press("Tab");
    await gm.page.locator(".tv-notes").fill("big");
    await gm.page.locator(".tv-notes").blur();
    await gm.page.locator(".tv-size").selectOption("3");
    await label(gm.page, "Ogre").toHaveAttribute("title", "Ogre\nbig");
    await label(ann.page, "Ogre").toHaveAttribute("title", "Ogre");                    // the notes are the master's
    await gm.page.locator(".tv-frame input[type=range]").fill("3");
    await gm.page.locator(".tv-save-frame").click();
    await expect(gm.page.getByText("Saved.", { exact: true })).toBeVisible();
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0])
      .toMatchObject({ name: "Ogre", size: 3, crop: { scale: 3 } });
    await gm.page.getByRole("button", { name: "‹ Back" }).click();
    await expect(gm.page.locator(".drawer-view")).toBeHidden();
    await expect(gm.page.getByRole("tab", { name: "Tokens" })).toBeVisible();
  });

  test("give it another picture", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await place(gm.page, "Orc");
    const assetOf = async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0]?.asset?.assetId;
    await expect.poll(assetOf).toBeTruthy();
    const before = await assetOf();
    await details(gm.page, "Orc");
    await gm.page.locator(".tv-file").setInputFiles(file("new.png", [200, 10, 10]));
    await expect(gm.page.getByText("Frame it, then Save image.")).toBeVisible();
    await gm.page.locator(".tv-save-frame").click();
    await expect(gm.page.getByText("The token has its new image.")).toBeVisible();
    await expect.poll(assetOf).not.toBe(before);
  });

  test("follow what others change; removing it leaves the view", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const master = await seated(browser, table, "master");
    await place(gm.page, "Orc");
    await details(gm.page, "Orc");
    await card(master.page, "Orc");
    await master.page.locator(".tc-name").fill("Renamed");
    await master.page.locator(".tc-name").press("Tab");
    await expect(gm.page.locator(".tv-name")).toHaveValue("Renamed");
    await gm.page.locator(".tv-remove").click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Remove" }).click();
    await expect(gm.page.locator(".drawer-view")).toBeHidden();
    await expect(gm.page.locator(".token")).toHaveCount(0);
  });
});

test.describe("a character's sheet at the table", () => {
  async function withSheet(p: Someone, name = "Aria", files = 1) {
    const { character } = await post(p, "/api/characters", { name });
    for (let i = 0; i < files; i++) await post(p, `/api/characters/${character.id}/files`, { asset: await asset(p, `${name} page ${i + 1}`) });
    return character.id as number;
  }
  const openSheet = async (page: Page, name: string) => {
    await card(page, name);
    await page.locator(".tc-sheet").click();
    await expect(page.locator(".fw")).toBeVisible();
  };
  test.beforeEach(async ({}, info) => { info.setTimeout(60_000); });

  test("is linked, opened, zoomed, moved, minimized and closed", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    await gm.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "image/png", body: PNG }));
    await withSheet(gm, "Aria", 2);
    await place(gm.page, "Hero");
    await card(gm.page, "Hero");
    await expect(gm.page.locator(".tc-sheet")).toHaveText("Link a character");
    await gm.page.locator(".tc-sheet").click();
    await gm.page.getByRole("button", { name: "Link", exact: true }).click();
    await expect(gm.page.getByText("Pick a character first.")).toBeVisible();
    await gm.page.getByLabel("Character for this token").selectOption({ label: "Aria" });
    await gm.page.getByRole("button", { name: "Link", exact: true }).click();

    const win = gm.page.locator(".fw");
    await expect(win.locator(".fw-title")).toHaveText("Aria");
    await expect(win.locator(".sw-files button")).toHaveText(["Aria page 1", "Aria page 2"]);
    await expect(win.locator(".sw-files button.active")).toHaveText("Aria page 1");
    await win.locator(".sw-files button").nth(1).click();
    await expect(win.locator(".sw-frame img")).toHaveAttribute("alt", "Aria — Aria page 2");
    await win.getByRole("button", { name: "Zoom in" }).click();
    await expect(win.locator(".fw-zoom")).toHaveText("120%");
    await win.getByRole("button", { name: "Fit the width" }).click();
    await expect(win.locator(".fw-zoom")).toHaveText("100%");

    const at = async () => (await win.boundingBox())!;
    const head = (await win.locator(".fw-head").boundingBox())!, was = await at();
    await gm.page.mouse.move(head.x + 60, head.y + 10);
    await gm.page.mouse.down();
    await gm.page.mouse.move(head.x - 140, head.y + 60, { steps: 4 });
    await gm.page.mouse.up();
    expect((await at()).x).toBeCloseTo(was.x - 200, 0);

    await win.getByRole("button", { name: "Minimize" }).click();
    await expect(win).toBeHidden();
    // at the left, beside the chat when it's open; many of them make rows, upwards
    const chip = gm.page.locator(".fw-chip").first(), chat = gm.page.locator(".chat-panel");
    await expect.poll(async () => (await chip.boundingBox())!.x).toBeLessThan(20);
    await gm.page.locator(".chat-open-button").click();
    await expect.poll(async () => { const c = (await chat.boundingBox())!; return (await chip.boundingBox())!.x - c.x - c.width; }).toBeGreaterThan(5);
    const first = (await chip.boundingBox())!;
    const many = await gm.page.locator(".fw-dock").evaluate((dock: HTMLElement) => {
      const extra = Array.from({ length: 40 }, () => { const c = dock.firstElementChild!.cloneNode(true) as HTMLElement; dock.append(c); return c; });
      const box = dock.getBoundingClientRect(), ys = new Set(extra.map(c => Math.round(c.getBoundingClientRect().top)));
      dock.scrollTop = -9999;
      const last = extra.at(-1)!.getBoundingClientRect().top >= box.top - 1;
      dock.scrollTop = 0;
      const y = dock.firstElementChild!.getBoundingClientRect().top;
      return { rows: ys.size, height: box.height, right: box.right, last, y, remove: extra.forEach(c => c.dataset.extra = "1") };
    });
    expect(many.rows).toBeGreaterThan(3);
    expect(many.height).toBeLessThanOrEqual(gm.page.viewportSize()!.height * 0.4 + 1);
    expect(many.right).toBeLessThan(gm.page.viewportSize()!.width / 2);
    expect(many.y).toBeCloseTo(first.y, 0);                                   // the first stays where it was
    expect(many.last).toBe(true);                                             // the last can be scrolled to
    if (process.env.SHOTS) await gm.page.screenshot({ path: `${process.env.SHOTS}/dock.png` });
    await gm.page.locator("[data-extra]").evaluateAll(all => all.forEach(x => x.remove()));
    await gm.page.locator(".chat-open-button").click();
    await gm.page.locator(".fw-chip").getByRole("button", { name: "Aria" }).click();
    await expect(win).toBeVisible();
    await win.locator(".fw-close").click();
    await expect(win).toHaveCount(0);
    await openSheet(gm.page, "Hero");                                        // where it was
    expect((await at()).x).toBeCloseTo(was.x - 200, 0);
  });

  test("a new character can be made from the token", async ({ browser }) => {
    const { gm } = await ownTable(browser);
    await place(gm.page, "Borin");
    await card(gm.page, "Borin");
    await gm.page.locator(".tc-sheet").click();
    await gm.page.getByLabel("Character for this token").selectOption("new");
    await gm.page.getByRole("button", { name: "Link", exact: true }).click();
    await expect(gm.page.locator(".fw-title")).toHaveText("Borin");
    await expect(gm.page.locator(".sw-empty")).toBeVisible();
    await expect(gm.page.locator(".sw-settings")).toHaveAttribute("open", "");
  });

  test("who may see it: the owner's choice, and the table's", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann"), bob = await seated(browser, table, "player", "Bob");
    for (const p of [gm, ann, bob]) await p.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "image/png", body: PNG }));
    const id = await withSheet(ann, "Aria");
    await place(ann.page, "Hero");
    await card(ann.page, "Hero");
    await ann.page.locator(".tc-sheet").click();
    await ann.page.getByLabel("Character for this token").selectOption({ label: "Aria" });
    await ann.page.getByRole("button", { name: "Link", exact: true }).click();
    await expect(ann.page.locator(".fw-title")).toHaveText("Aria");

    await openSheet(bob.page, "Hero");
    await expect(bob.page.getByText("This sheet is private")).toBeVisible();
    await bob.page.locator(".fw-close").click();

    await openSheet(gm.page, "Hero");
    await gm.page.locator(".sw-settings summary").click();
    await expect(gm.page.getByRole("checkbox", { name: "Players at this table can open this sheet" })).not.toBeChecked();
    await expect(gm.page.locator(".sw-who")).toHaveCount(0);                 // not theirs to change
    await gm.page.getByRole("checkbox", { name: "Players at this table can open this sheet" }).check();
    await expect(gm.page.getByRole("button", { name: "Use the owner's choice" })).toBeVisible();
    await openSheet(bob.page, "Hero");
    await expect(bob.page.locator(".sw-frame img")).toBeVisible();
    await expect(bob.page.locator(".sw-settings")).toHaveCount(0);
    await gm.page.getByRole("button", { name: "Use the owner's choice" }).click();
    await expect(gm.page.getByRole("checkbox", { name: "Players at this table can open this sheet" })).not.toBeChecked();

    await ann.page.locator(".sw-settings summary").click();
    await ann.page.getByRole("checkbox", { name: /everyone at a table can open this sheet/ }).check();
    await expect.poll(async () => (await sql("SELECT public_sheet FROM user_characters WHERE character_id = ?", [id]))[0].public_sheet).toBe(1);
  });

  test("its owner changes the picture and the files, and unlinks it", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    await gm.page.context().route(/\/api\/session-character\/.*\/file\//, r => r.fulfill({ contentType: "image/png", body: PNG }));
    const face = await asset(gm, "Face");
    await withSheet(gm, "Aria");
    await asset(gm, "Second page");
    await place(gm.page, "Hero");
    await card(gm.page, "Hero");
    await gm.page.locator(".tc-sheet").click();
    await gm.page.getByLabel("Character for this token").selectOption({ label: "Aria" });
    await gm.page.getByRole("button", { name: "Link", exact: true }).click();
    await gm.page.locator(".sw-settings summary").click();

    await gm.page.locator(".fw").getByRole("button", { name: "Change the picture" }).click();
    await gm.page.getByRole("button", { name: "Choose from your library" }).click();
    await gm.page.locator(".pick-lib-item", { hasText: "Face" }).dblclick();
    await expect(gm.page.getByRole("checkbox", { name: "Also use it for this token" })).toBeChecked();
    await gm.page.getByRole("button", { name: "Save changes" }).click();
    await expect(gm.page.locator(".pick-modal")).toHaveCount(0);
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0]?.asset?.lib).toBe(face);

    if (!(await gm.page.locator(".sw-settings[open]").count())) await gm.page.locator(".sw-settings summary").click();
    await gm.page.getByRole("button", { name: "+ Add another file" }).click();
    await gm.page.getByRole("button", { name: "Choose from your library" }).click();
    await gm.page.locator(".pick-lib-item", { hasText: "Second page" }).dblclick();
    await gm.page.getByRole("button", { name: "Save changes" }).click();
    await expect(gm.page.locator(".sw-files button")).toHaveText(["Aria page 1", "Second page"]);

    if (!(await gm.page.locator(".sw-settings[open]").count())) await gm.page.locator(".sw-settings summary").click();
    await expect(gm.page.getByRole("link", { name: "Edit in your profile" })).toHaveAttribute("href", /profile\.html#characters\/\d+/);
    await gm.page.getByRole("button", { name: "Unlink from this token" }).click();
    await gm.page.locator(".inline-confirm").getByRole("button", { name: "Unlink" }).click();
    await expect(gm.page.locator(".fw")).toHaveCount(0);
    await card(gm.page, "Hero");
    await expect(gm.page.locator(".tc-sheet")).toHaveText("Link a character");
  });

  test("a file from the profile's library is also there for a token that's already linked", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const face = await asset(gm, "Face");
    const { character } = await post(gm, "/api/characters", { name: "Aria", portrait: face });
    await place(gm.page, "Hero");
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.length).toBe(1);
    await card(gm.page, "Hero");
    await gm.page.locator(".tc-sheet").click();
    await gm.page.getByLabel("Character for this token").selectOption(String(character.id));
    await gm.page.getByRole("button", { name: "Link", exact: true }).click();
    await gm.page.locator(".fw-close").click();
    await card(gm.page, "Hero");
    await gm.page.getByRole("button", { name: "More…" }).click();
    await gm.page.getByRole("button", { name: "Use the character's picture" }).click();
    await expect(gm.page.getByText("Frame it, then Save image.")).toBeVisible();
    await gm.page.locator(".tv-save-frame").click();
    await expect.poll(async () => (await sql("SELECT tokens FROM session_maps WHERE session_id = ?", [table]))[0]?.tokens?.[0]?.asset?.lib).toBe(face);
  });
});

test.describe("on the table", () => {
  test("the arrow keys move the selected token, not while you type; the ruler measures it", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(gm.page, "Orc");
    const left = (page: Page) => token(page, "Orc").evaluate(e => parseFloat((e as HTMLElement).style.left));
    await closePanel(gm.page);
    const before = await left(gm.page);
    await token(gm.page, "Orc").click();
    await gm.page.keyboard.press("ArrowRight");
    await gm.page.keyboard.press("ArrowRight");
    await expect.poll(() => left(ann.page)).toBe(before + 140);
    await expect(ann.page.locator("#tokenLayer svg, .ruler, .ruler-label").first()).toBeAttached();
    await card(gm.page, "Orc");
    await gm.page.locator(".tc-name").focus();
    await gm.page.keyboard.press("ArrowRight");
    await gm.page.waitForTimeout(200);
    expect(await left(gm.page)).toBe(before + 140);
  });

  test("becoming a spectator locks your tokens at once", async ({ browser }) => {
    const { gm, table } = await ownTable(browser);
    const ann = await seated(browser, table, "player", "Ann");
    await place(ann.page, "Mine");
    await expect(token(ann.page, "Mine")).not.toHaveClass(/token-locked/);
    await social(gm.page);
    await gm.page.locator(".drawer-row", { hasText: ann.name }).locator("select").selectOption("spectator");
    await expect(token(ann.page, "Mine")).toHaveClass(/token-locked/);
  });
});
