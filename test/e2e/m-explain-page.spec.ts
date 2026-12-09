/**
 * PLAN-M-EXPLAIN E8 — the Explain page in the app. explain_demo has a Python
 * CLI with two model calls, a browser worker with one, two scheduled
 * workflows and a cron line a script installs, and no plan, stated fact or
 * observation. The panel must show the nine sections in order, every line
 * with its kind pill, an empty section saying why, a subsystem narrowing the
 * page, and a way to the map.
 *
 * Boot:
 *   VG_FIXTURE=test/fixtures/explain/explain_demo VG_PORT=4422 PORT=4422 \
 *     npx playwright test test/e2e/m-explain-page.spec.ts --reporter=list --workers=1
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
test.skip(!FIXTURE.includes("explain_demo"), "Requires VG_FIXTURE=test/fixtures/explain/explain_demo");

test("nine sections, every line with its kind; a subsystem narrows it; the map is one press away", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("[data-thread-index]", { timeout: 30_000 });
  const banner = page.locator("[data-key-banner]");
  if (await banner.count() > 0) await banner.locator("button").click();
  await page.locator("[data-explain-toggle]").click();
  const panel = page.locator("[data-explain]");
  await expect(panel.locator("[data-explain-section]")).toHaveCount(9, { timeout: 20_000 });
  const ids = await panel.locator("[data-explain-section]").evaluateAll((els) => els.map((e) => e.getAttribute("data-explain-section")));
  expect(ids).toEqual(["for", "map", "where", "subsystems", "schedules", "models", "decides", "live", "planned"]);

  // every line carries one kind pill, and the pill says the line's kind
  const lines = panel.locator("[data-explain-line]");
  expect(await lines.count()).toBeGreaterThan(10);
  for (const l of await lines.all()) {
    const kind = await l.getAttribute("data-kind");
    await expect(l.locator(".vg-verdict").first()).toHaveText(kind!);
  }
  const models = panel.locator('[data-explain-section="models"] [data-explain-line]');
  await expect(models).toHaveCount(4);
  await expect(models.filter({ hasText: "web/worker.js:6" })).toHaveCount(1);
  await expect(panel.locator('[data-explain-section="schedules"] [data-explain-line]')).toHaveCount(3);
  await expect(panel.locator('[data-explain-section="live"] [data-explain-empty]')).toHaveText(/No observations recorded/);
  await expect(panel.locator('[data-explain-section="planned"] [data-explain-empty]')).toHaveText("No plan.");

  // the sheet's navigation jumps to a section
  await expect(page.locator('[data-sheet-nav-item="schedules"]')).toBeVisible();

  const dir = join(process.cwd(), "reviews", "m-explain");
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, "explain-panel.png") });

  await panel.locator("[data-explain-subsystem]").selectOption("app/");
  await expect(models).toHaveCount(3);
  await expect(models.filter({ hasText: "web/worker.js" })).toHaveCount(0);
  await expect(panel.locator('[data-explain-section="schedules"] [data-explain-empty]')).toBeVisible();

  await panel.locator("[data-explain-open-map]").click();
  await expect(page.locator("[data-system-view]")).toBeVisible({ timeout: 10_000 });
  await expect(panel).toHaveCount(0);
});
