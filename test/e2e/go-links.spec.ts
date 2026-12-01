/**
 * Deep links and the navigate push (2026-10-26, /vibegraph-control): a
 * `#go=` fragment opens a panel, a map lens or a thread when the page loads,
 * winning over the start view; POST /vg-navigate moves a page already open.
 * Fixture: views_demo.
 *
 *   VG_FIXTURE=test/fixtures/system/views_demo VG_PORT=4397 PORT=4397 \
 *     npx playwright test test/e2e/go-links.spec.ts --workers=1
 */
import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";

function firstThread(): string {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", "show", "--list", "threads", resolve(FIXTURE), "--json"], { encoding: "utf-8", timeout: 120_000 });
  const threads = JSON.parse(r.stdout).threads as Array<{ id: string }>;
  if (!threads.length) throw new Error(`no threads in ${FIXTURE}: ${r.stderr}`);
  return threads[0].id;
}

test.describe("deep links into the viewer", () => {
  test.skip(!FIXTURE.includes("views_demo"), "Requires VG_FIXTURE=test/fixtures/system/views_demo");
  test.use({ viewport: { width: 1600, height: 1000 } });

  test("a #go= fragment opens a panel, a lens, a thread", async ({ page }) => {
    await page.goto("/#go=sheet&id=plan");
    await expect(page.locator('[data-panel-sheet="plan"]')).toBeVisible({ timeout: 30_000 });

    await page.goto("/#go=map&lens=flows");
    await expect(page.locator('[data-arch-lens="flows"][data-active="true"]')).toBeVisible({ timeout: 30_000 });

    const id = firstThread();
    await page.goto(`/#go=thread&id=${encodeURIComponent(id)}`);
    await expect(page.locator("[data-thread-view]")).toBeVisible({ timeout: 30_000 });
  });

  test("POST /vg-navigate moves an open page, and refuses what it cannot show", async ({ page, request }) => {
    await page.goto("/");
    await page.waitForSelector("[data-top-toolbar]", { timeout: 30_000 });
    const banner = page.locator("[data-key-banner]");
    if (await banner.count()) await banner.locator("button").click();
    await expect.poll(async () => (await request.post("/vg-navigate", { data: { target: { go: "sheet", id: "rules" } } })).status(), { timeout: 20_000 }).toBe(200);
    await expect(page.locator('[data-panel-sheet="rules"]')).toBeVisible({ timeout: 15_000 });
    const r = await request.post("/vg-navigate", { data: { target: { go: "sheet", id: "inbox" } } });
    expect((await r.json()).delivered).toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-panel-sheet="inbox"]')).toBeVisible({ timeout: 15_000 });
    expect((await request.post("/vg-navigate", { data: { target: { go: "thread", id: "no-such-thread" } } })).status()).toBe(404);
    expect((await request.post("/vg-navigate", { data: { target: { go: "map", lens: "sideways" } } })).status()).toBe(400);
  });
});
