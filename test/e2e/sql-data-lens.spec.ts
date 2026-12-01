/**
 * M-SQL.6 — SQL tables on the Data lens (src/server/data_lens.ts sqlTables,
 * src/webview/system/arch_data.ts). On test/fixtures/sql/shop_schema:
 *
 *   boxes      customers, orders and order_lines, from the migrations' DDL:
 *              "SQL table · N columns · from the migrations", no size bar
 *              (no database is read, so no rows are counted)
 *   edges      a declared foreign key, `customer_id → many`
 *   inspector  where the table is defined, each column with its type, key
 *              and reference, and the function that reads it
 *
 *   npm run test:e2e-sql-data-lens
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const REVIEW_DIR = join(process.cwd(), "reviews", "m-sql");

test.describe("SQL tables on the Data lens", () => {
  test.skip(!FIXTURE.includes("sql/shop_schema"), "Requires VG_FIXTURE=test/fixtures/sql/shop_schema");

  test("tables from the DDL, a declared foreign key, and a column's drill-down", async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.removeItem("vg-arch-lens"); } catch { /* */ } });
    await page.goto("/");
    await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-arch-lens="data"]').click();
    await expect(page.locator('[data-arch-lens="data"]')).toHaveAttribute("data-active", "true");

    const orders = page.locator('[data-arch-id="data:sql:orders"]');
    await expect(orders).toBeVisible({ timeout: 15_000 });
    await expect(orders).toContainText("SQL table · 6 columns · from the migrations");
    await expect(orders.locator("[data-arch-weight]")).toHaveCount(0);
    await expect(page.locator('[data-arch-id="data:sql:customers"]')).toBeVisible();
    await expect(page.locator('[data-arch-id="data:sql:order_lines"]')).toBeVisible();
    await expect(page.getByText("customer_id → many", { exact: false }).first()).toBeAttached();

    await page.evaluate(() => document.dispatchEvent(new CustomEvent("vg-go", { detail: { go: "map", lens: "data", box: "data:sql:orders" } })));
    const members = page.locator("[data-arch-members]");
    await expect(members).toContainText("defined at db/migrations/001_init.sql:11");
    await expect(members).toContainText("customer_id: int · → customers");
    await expect(members).toContainText("id: serial · the key · read in discounts");
    await page.waitForTimeout(400);
    mkdirSync(REVIEW_DIR, { recursive: true });
    await page.screenshot({ path: join(REVIEW_DIR, "sql-data-lens.png") });
  });
});
