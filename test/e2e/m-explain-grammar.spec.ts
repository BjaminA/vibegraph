/**
 * PLAN-M-EXPLAIN E4 — the edge grammar on the live map. explain_demo's
 * browser worker calls the model over https with a key header and a forced
 * tool; GitHub Actions runs the deploy script every 15 minutes; a CLI calls a
 * loopback health check over plain http. Each line must say so in its own
 * marks, the legend must list only those marks, and a channel switched off
 * must take its marks with it.
 *
 * Boot:
 *   VG_FIXTURE=test/fixtures/explain/explain_demo VG_PORT=4421 PORT=4421 \
 *     npx playwright test test/e2e/m-explain-grammar.spec.ts --reporter=list --workers=1
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
test.skip(!FIXTURE.includes("explain_demo"), "Requires VG_FIXTURE=test/fixtures/explain/explain_demo");

async function openMap(page: Page, lens: string) {
  await page.addInitScript(() => { try { localStorage.removeItem("vg-system-mode"); localStorage.removeItem("vg-arch-lens"); localStorage.removeItem("vg-edge-channels"); } catch { /* */ } });
  await page.goto("/");
  await page.waitForSelector("[data-thread-index]", { timeout: 30_000 });
  const banner = page.locator("[data-key-banner]");
  if (await banner.count() > 0) await banner.locator("button").click();
  await page.getByRole("button", { name: "System" }).click();
  await expect(page.locator("[data-system-view]")).toBeVisible({ timeout: 10_000 });
  await page.locator("[data-system-arch-toggle]").click();
  await page.locator(`[data-arch-lens="${lens}"]`).click();
  await page.waitForTimeout(500);
}

test("each line says its channels; the legend lists only those marks; a channel switched off takes its marks", async ({ page }) => {
  await openMap(page, "tools");
  const worker = page.locator('.react-flow__edge g[data-edge-protection="tls"][data-edge-checks="auth schema"]');
  await expect(worker).toHaveCount(1);
  await expect(worker.locator('[data-edge-marks] [data-ch="checks"]')).toHaveCount(2);
  await expect(worker.locator('[data-edge-marks] [data-ch="protection"]')).toHaveCount(1);
  await expect(worker.locator("title").first()).toContainText("reply bound to a schema");
  // a loopback call crosses no network (2026-12-09): no protection at all, said in words
  const loop = page.locator(".react-flow__edge g[data-edge-interaction]").filter({ has: page.locator("title", { hasText: "this machine only" }) });
  await expect(loop.first()).toBeAttached();
  await expect(loop.first()).not.toHaveAttribute("data-edge-protection", /./);
  await expect(loop.first().locator('[data-edge-marks] [data-ch="protection"]')).toHaveCount(0);

  const legend = page.locator("[data-arch-legend]");
  await legend.locator("[data-arch-legend-toggle]").click();
  for (const m of ["protection:tls", "checks:auth", "checks:schema", "interaction:call"]) {
    await expect(legend.locator(`[data-edge-legend-mark="${m}"]`)).toHaveCount(1);
  }
  await expect(legend.locator("[data-edge-legend-alarm-scope]")).toContainText("only between stated trust or zone groups");
  for (const m of ["status:planned", "protection:mtls", "checks:policy"]) await expect(legend.locator(`[data-edge-legend-mark="${m}"]`)).toHaveCount(0);

  const dir = join(process.cwd(), "reviews", "m-explain");
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, "grammar-tools.png") });

  await legend.locator('[data-edge-channel-toggle="checks"] input').uncheck();
  await expect(worker.locator('[data-edge-marks] [data-ch="checks"]')).toHaveCount(0);
  await expect(legend.locator('[data-edge-legend-mark^="checks:"]')).toHaveCount(0);
  await legend.locator('[data-edge-channel-toggle="checks"] input').check();
  await expect(worker.locator('[data-edge-marks] [data-ch="checks"]')).toHaveCount(2);
});

test("GitHub Actions runs the scripts on its schedule: a diamond and a clock, in words on hover", async ({ page }) => {
  await openMap(page, "overview");
  const ci = page.locator('.react-flow__edge g[data-edge-interaction="command"]').filter({ has: page.locator("title", { hasText: "every 15 minutes" }) });
  await expect(ci).toHaveCount(1);
  await expect(ci.locator('[data-edge-marks] [data-ch="interaction"] title')).toContainText("every 15 minutes, at :07, :22, :37 and :52 (UTC)");
  await page.screenshot({ path: join(process.cwd(), "reviews", "m-explain", "grammar-overview.png") });
});
