// Session notes, at the table and from the profile.
import { test, expect, type Page } from "@playwright/test";
import { leaveAll, ownTable, problems, seated } from "./support";

test.beforeEach(() => { problems.length = 0; });
test.afterEach(async () => { await leaveAll(); expect(problems).toEqual([]); });

const rows = (page: Page) => page.locator(".note-row strong");

test("notes are written, shared, found, and read from the profile", async ({ browser }) => {
  const { gm, table } = await ownTable(browser);
  const ann = await seated(browser, table, "player", "ann");
  const page = ann.page;
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await gm.page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByText("No notes yet.")).toBeVisible();

  // it saves itself
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByLabel("Title").fill("The king");
  await page.getByLabel("Note", { exact: true }).fill("He lies.\nAsk the cook.");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the notes" }).click();
  await expect(rows(page)).toHaveText(["The king"]);
  await expect(page.locator(".note-row .eye.shut")).toBeVisible();
  await expect(rows(gm.page)).toHaveCount(0);

  // an empty one leaves nothing behind
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByRole("button", { name: "Back to the notes" }).click();
  await expect(rows(page)).toHaveText(["The king"]);

  // shared: everyone gets it, also what changes later, but only its author writes
  await rows(page).first().click();
  await page.getByRole("button", { name: "Share with the table" }).click();
  await expect(rows(gm.page)).toHaveText(["The king"]);
  await page.getByLabel("Title").fill("The old king");
  await expect(rows(gm.page)).toHaveText(["The old king"]);
  await rows(gm.page).first().click();
  await expect(gm.page.locator(".note-read")).toHaveText("He lies.\nAsk the cook.");
  await expect(gm.page.getByLabel("Title")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop sharing: only you see it" }).click();
  await expect(gm.page.getByText("No notes yet.")).toBeVisible();

  // what was typed a moment ago survives leaving the table
  await page.getByLabel("Note", { exact: true }).fill("The cook knows.");
  await page.goto("/profile.html#sessions");
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  const modal = page.getByRole("dialog", { name: /^Notes of/ });
  await expect(modal.locator(".note-peek")).toHaveText("The cook knows.");
  await modal.getByLabel("Search the notes").fill("nobody");
  await expect(modal.getByText("Nothing matches.")).toBeVisible();
  await modal.getByLabel("Search the notes").fill("COOK");
  await modal.locator(".note-row").click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/profile.png` });
  await modal.getByRole("button", { name: "Delete" }).click();
  await modal.locator(".inline-confirm").getByRole("button", { name: "Delete" }).click();
  await expect(modal.getByText("No notes yet.")).toBeVisible();

  if (process.env.SHOTS) {
    for (const [t, x] of [["Session 1", "The party met in a tavern, of course."], ["Debts", "Boris owes me 30 gold."]] as const) {
      await gm.page.getByRole("button", { name: "New note" }).click();
      await gm.page.getByLabel("Title").fill(t);
      await gm.page.getByLabel("Note", { exact: true }).fill(x);
      if (t === "Session 1") await gm.page.getByRole("button", { name: "Share with the table" }).click();
      await gm.page.getByRole("button", { name: "Back to the notes" }).click();
    }
    await expect(rows(gm.page)).toHaveCount(2);
    await gm.page.screenshot({ path: `${process.env.SHOTS}/gm.png` });
  }
});
