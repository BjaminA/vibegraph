/**
 * M-SQL (docs/history/PLAN-M-SQL.md) — SQL in the LIVING renderer:
 *
 *   1. the launchpad lists the migration script and the .sql files it runs
 *      (a .sql file is a thread only when something runs it);
 *   2. seed.sql's thread paints its statements as database effects, a STEP
 *      into the function another migration defines (and replaces), and the
 *      overloaded call as a gap, never a guess;
 *   3. a .sql file opens in a `sql` Monaco model;
 *   4. no run affordance: running SQL needs a database.
 *
 * Boot:
 *   VG_FIXTURE=test/fixtures/sql/shop_schema VG_PORT=4411 PORT=4411 \
 *     npx playwright test test/e2e/m-sql.spec.ts --reporter=list --workers=1
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const IS_SHOP = FIXTURE.includes("sql/shop_schema");
const REVIEW_DIR = join(process.cwd(), "reviews", "m-sql");

test.describe("M-SQL — SQL in the renderer", () => {
  test.skip(!IS_SHOP, "Requires VG_FIXTURE=test/fixtures/sql/shop_schema");

  test("migrations as threads, statements as db effects, a cross-file step, sql Monaco", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.goto("/");

    await page.waitForSelector("[data-thread-index]", { timeout: 15_000 });
    for (const id of ["scripts/migrate.sh:module", "db/migrations/001_init.sql:module", "db/seed.sql:module", "db/views.sql:module"]) {
      await expect(page.locator(`[data-thread-index-row][data-entry-id="${id}"]`), id).toBeVisible({ timeout: 10_000 });
    }
    // read as text by Python, run by nothing: no thread
    await expect(page.locator('[data-thread-index-row][data-entry-id="db/report.sql:module"]')).toHaveCount(0);

    await page.locator('[data-thread-index-row][data-entry-id="db/seed.sql:module"]').click();
    await expect(page.locator("[data-thread-view]")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);

    const externals = (await page.locator(".vg-thread-node-external").allTextContents()).join(" | ");
    for (const s of ["insert customers", "update orders", "select orders"]) expect(externals).toContain(s);
    // order_total is defined in another migration (and replaced there): a step
    const steps = (await page.locator(".vg-thread-node-step").allTextContents()).join(" | ");
    expect(steps).toContain("order_total");
    // `label` has two argument lists, so its call is a gap (test:sql-thread
    // pins it in the thread); a nested call's terminal folds into the
    // statement that makes it here, the statement showing its own text
    await expect(page.locator(".vg-thread-node-external", { hasText: "SELECT label(id)" }).first()).toBeVisible();

    mkdirSync(REVIEW_DIR, { recursive: true });
    await page.screenshot({ path: join(REVIEW_DIR, "sql-seed-thread.png"), fullPage: false });

    // No run affordance anywhere on a SQL thread.
    await expect(page.locator("button[title^='Run to here']")).toHaveCount(0);

    // The cross-file step opens its own file in a `sql` Monaco model.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.locator(".vg-thread-node-step", { hasText: "order_total" }).first().click();
    await page.waitForTimeout(900);
    const langs = await page.evaluate(() =>
      (window as unknown as { monaco?: { editor: { getModels(): { getLanguageId(): string }[] } } })
        .monaco?.editor.getModels().map((m) => m.getLanguageId()) ?? []);
    expect(langs, `Monaco models: ${JSON.stringify(langs)}`).toContain("sql");
    expect(langs).not.toContain("python");
    expect(pageErrors, `page errors:\n  ${pageErrors.join("\n  ")}`).toEqual([]);
  });

  test("the tooltip says what a SQL call does: tables, columns, and where a value is spliced in", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 15_000 });

    // a statement of a .sql file
    await page.locator('[data-thread-index-row][data-entry-id="db/seed.sql:module"]').click();
    await expect(page.locator("[data-thread-view]")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);
    await page.mouse.move(5, 5);
    await page.locator(".vg-thread-node-external", { hasText: "update orders" }).first().hover();
    const tip = page.locator("[data-thread-tooltip]");
    await expect(tip.locator("[data-sql-facts]")).toBeVisible({ timeout: 5_000 });
    await expect(tip.locator("[data-sql-writes]")).toContainText("orders (total)");
    await expect(tip.locator("[data-sql-reads]")).toContainText("orders (id, status)");
    // not the Python resolver's account of a module it could not import
    expect((await tip.textContent()) ?? "").not.toContain("isn't a module");
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);

    // Python, an f-string: which object runs it is decided at run time; the SQL is not
    // (the launchpad's rows are drawn before a thread is open: back to it)
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 15_000 });
    await page.locator('[data-thread-index-row][data-entry-id="app/admin.py:main"]').click();
    await page.waitForTimeout(900);
    await page.mouse.move(5, 5);
    // two `conn.execute` calls on this thread: purge's DELETE, and discounts'
    // SELECT (`conn.execute().fetchall`); purge's may be drawn off-screen at
    // fit zoom, so the hover is dispatched on it rather than moved to it
    await page.locator(".vg-thread-node-dynamic", { hasText: "conn.execute", hasNotText: "fetchall" }).first().dispatchEvent("mouseover");
    await expect(tip.locator("[data-sql-facts]")).toBeVisible({ timeout: 5_000 });
    await expect(tip.locator("[data-sql-writes]")).toContainText("sessions");
    await expect(tip.locator('[data-sql-hole="value"]')).toContainText("user_id");
    await expect(tip.locator("[data-sql-text]")).toContainText("DELETE FROM sessions WHERE user_id = {user_id}");
    mkdirSync(REVIEW_DIR, { recursive: true });
    await page.screenshot({ path: join(REVIEW_DIR, "sql-tooltip.png"), fullPage: false });
    expect(pageErrors, `page errors:\n  ${pageErrors.join("\n  ")}`).toEqual([]);
  });
});
