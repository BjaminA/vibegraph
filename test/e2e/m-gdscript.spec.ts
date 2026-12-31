/** GDScript in the living renderer (2026-12-29): entry points listed, a scene's
 *  thread walks into its script, a gap reads dynamic, and nothing can be edited
 *  or run. Fixture: test/fixtures/gdscript/lantern_demo. */
import { expect, test } from "@playwright/test";

test.describe("GDScript, read only", () => {
  test.skip(!(process.env.VG_FIXTURE ?? "").includes("gdscript/lantern_demo"), "Requires VG_FIXTURE=test/fixtures/gdscript/lantern_demo");

  test("the main scene's thread reaches its script; a gap is dynamic; no edit, no run", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 15_000 });
    await expect(page.locator('[data-thread-index-row][data-entry-id="tests/unit/test_calm.gd:test_calm_is_the_start"]')).toBeVisible();
    await page.locator('[data-thread-index-row][data-entry-id="scenes/harbour.tscn:module"]').click();
    await expect(page.locator("[data-thread-view]")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);
    const steps = (await page.locator(".vg-thread-node-step").allTextContents()).join(" ");
    for (const s of ["_ready", "tend", "is_calm", "cost_of"]) expect(steps).toContain(s);
    await expect(page.locator(".vg-thread-node-dynamic", { hasText: "lamp.light" }).first()).toBeVisible();
    await page.locator(".vg-thread-node-step", { hasText: "tend" }).first().hover();
    const tip = page.locator("[data-thread-tooltip]");
    await expect(tip).toBeVisible({ timeout: 5_000 });
    await expect(tip.locator("button", { hasText: /^(Save|Run)/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
