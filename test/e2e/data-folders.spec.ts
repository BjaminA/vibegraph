/**
 * The project's data and cache folders (2026-10-27, src/server/data_layout.ts):
 * the Files panel lists them under the code (sizes, counts, sub-folders, a
 * small folder's files), and the architecture map's file-cache box draws its
 * folder as a tree in the inspector. dispatch_demo's dispatcher exports
 * CACHE_ROOT=…/output_cache, which the map draws as `tool:output_cache/`; this
 * spec writes that folder (and a data/ folder) and removes them after.
 *
 *   npm run test:e2e-data-folders
 */
import { test, expect } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ROOT = join(process.cwd(), FIXTURE);
const put = (rel: string, bytes: number) => { mkdirSync(dirname(join(ROOT, rel)), { recursive: true }); writeFileSync(join(ROOT, rel), "x".repeat(bytes)); };
const clean = () => { for (const d of ["output_cache", "data"]) rmSync(join(ROOT, d), { recursive: true, force: true }); };

test.describe("data and cache folders", () => {
  test.skip(!FIXTURE.includes("dispatch_demo"), "Requires VG_FIXTURE=test/fixtures/arch/dispatch_demo");
  test.beforeAll(() => {
    clean();
    for (let i = 1; i <= 15; i++) put(`output_cache/accounts/${i}.json`, 20);
    put("output_cache/prices/p.json", 1000);
    put("data/sample.csv", 100);
  });
  test.afterAll(clean);

  test("the Files panel lists them under the code; the cache box draws its folder as a tree", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });

    // the Files panel: under the parsed code, the folders the parser does not read
    await page.locator('[data-side-panel-tab="files"]').click();
    const folders = page.locator("[data-data-folders]");
    await expect(folders).toContainText("Data and other folders", { timeout: 15_000 });
    const cache = folders.locator('[data-data-dir="output_cache"]');
    await expect(cache.locator("[data-data-dir-summary]")).toContainText("16 files · 1.3 KB · json");
    await cache.click();
    await folders.locator('[data-data-dir="output_cache/accounts"]').click();
    await expect(folders).toContainText("15 files here, not listed");
    await folders.locator('[data-data-dir="data"]').click();
    await expect(folders.locator('[data-data-file="data/sample.csv"]')).toContainText("100 B");

    // the map: the cache box's inspector holds the folder's tree, the top open
    // (reached as a link reaches it, which centres and selects the box: it sits
    // past the right edge of the first view)
    await page.evaluate(() => document.dispatchEvent(new CustomEvent("vg-go", { detail: { go: "map", box: "tool:output_cache/" } })));
    const tree = page.locator('[data-arch-inspector] [data-arch-store-structure="found"]');
    await expect(tree).toContainText("What it holds");
    await expect(tree.locator('[data-store-dir="output_cache/prices"]')).toContainText("1000 B");
    await tree.locator('[data-store-dir="output_cache/prices"] button').click();
    await expect(tree.locator('[data-store-file="output_cache/prices/p.json"]')).toBeVisible();
    await tree.locator('[data-store-dir="output_cache/accounts"] button').click();
    await expect(tree).toContainText("15 files here, not listed");
  });
});
