/**
 * The Data lens, sized and with its vocabularies (2026-10-30, the last of a
 * field review's §8 G): boxes grow with their record count (a bar, and the
 * card a step taller per third of the largest), and a vocabulary opens as a
 * collapsible tree in the inspector, its terms fetched when a person opens it.
 * On test/fixtures/data/vocab_demo:
 *
 *   sizes   the six-record places collection is the largest box; a one-file
 *           registry is smaller
 *   trees   _areas.json's tree opens to its first level (build, grow) and
 *           their children; metal opens to steel
 *
 *   npm run test:e2e-data-vocab
 */
import { test, expect } from "@playwright/test";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const REVIEW_DIR = join(process.cwd(), "reviews", "data-lens");

test.describe("the Data lens: sizes and vocabulary trees", () => {
  test.skip(!FIXTURE.includes("vocab_demo"), "Requires VG_FIXTURE=test/fixtures/data/vocab_demo");

  test("the largest collection is the tallest box; a tree opens, level by level", async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.removeItem("vg-arch-lens"); } catch { /* */ } });
    await page.goto("/");
    await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-arch-lens="data"]').click();

    const places = page.locator('[data-arch-id="data:data/places/*"]');
    const areas = page.locator('[data-arch-id="data:data/_areas.json"]');
    await expect(places).toBeVisible({ timeout: 15_000 });
    await expect(places.locator("[data-arch-weight]")).toHaveAttribute("data-arch-weight", "3");
    await expect(areas.locator("[data-arch-weight]")).toHaveAttribute("data-arch-weight", "1");
    const h = async (l: typeof places) => (await l.boundingBox())!.height;
    expect(await h(places)).toBeGreaterThan(await h(areas));

    await page.evaluate(() => document.dispatchEvent(new CustomEvent("vg-go", { detail: { go: "map", lens: "data", box: "data:data/_areas.json" } })));
    const trees = page.locator("[data-vocab-trees]");
    await expect(trees.locator('[data-vocab-toggle="tree"]')).toContainText("a tree of 6 at tree");
    await trees.locator('[data-vocab-toggle="tree"]').click();
    const tree = trees.locator('[data-vocab="tree"] [data-vocab-tree]');
    await expect(tree.locator('[data-vocab-node="build"]')).toContainText("Building things");
    await expect(tree.locator('[data-vocab-node="metal"]')).toBeVisible();
    await expect(tree.locator('[data-vocab-node="steel"]')).toHaveCount(0);
    await tree.locator('[data-vocab-node="metal"] button').first().click();
    await expect(tree.locator('[data-vocab-node="steel"]')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(REVIEW_DIR, "data-vocab.png") });
  });
});
