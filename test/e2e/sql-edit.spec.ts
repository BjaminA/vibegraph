/**
 * M-SQL.7 — the SQL edit floor end to end in the living renderer: open
 * seed.sql's thread → click the seed (the whole file) → the editor opens
 * EDITABLE in a `sql` model (no read-only note, Save present) → add a comment
 * line → Save → rewrite_sql.mjs writes the file → it differs from the
 * original by the marker line only, and no save error. Restored after.
 *
 *   npm run test:e2e-sql-edit
 */
import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const FILE = join(process.cwd(), "test", "fixtures", "sql", "shop_schema", "db", "seed.sql");
const MARKER = "-- vg-sql-edit-marker";

test.describe("SQL edit floor", () => {
  test.skip(!FIXTURE.includes("sql/shop_schema"), "Requires VG_FIXTURE=test/fixtures/sql/shop_schema");

  let original = "";
  test.beforeAll(() => { original = readFileSync(FILE, "utf-8"); });
  test.afterAll(() => { writeFileSync(FILE, original, "utf-8"); });

  test("edit seed.sql through the panel; only the marker line changes", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 15_000 });
    await page.click('[data-thread-index-row][data-entry-id="db/seed.sql:module"]');
    await expect(page.locator("[data-thread-view]")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(700);
    await page.locator(".vg-thread-node-seed").first().click();
    await expect(page.locator("[data-node-editor-panel]")).toBeVisible({ timeout: 10_000 });
    await page.waitForSelector("[data-node-editor-panel] .monaco-editor .view-line", { timeout: 10_000 });
    await expect(page.locator("[data-readonly-language]")).toHaveCount(0);
    await expect(page.locator("[data-editor-save]")).toBeVisible();
    const langs = await page.evaluate(() =>
      (window as unknown as { monaco?: { editor: { getModels(): { getLanguageId(): string }[] } } })
        .monaco?.editor.getModels().map((m) => m.getLanguageId()) ?? []);
    expect(langs).toContain("sql");

    await page.locator("[data-node-editor-panel] .monaco-editor").click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type(MARKER);
    await page.locator("[data-editor-save]").click();
    await page.waitForTimeout(2000);
    await expect(page.locator("[data-editor-save-error]")).toHaveCount(0);

    const post = readFileSync(FILE, "utf-8");
    expect(post).toContain(MARKER);
    const strip = (s: string) => s.split("\n").filter((l) => !l.includes(MARKER) && l.trim()).join("\n");
    expect(strip(post)).toBe(strip(original));
    expect(pageErrors).toEqual([]);
  });
});
