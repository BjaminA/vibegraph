/**
 * Where the system tier says an http call goes, painted on the subsystem
 * cards (scripts/effect_target.py, test:system-targets for the data).
 *
 *   1. No card stands for a made-up host: before 2026-10-28 every call whose
 *      URL the preview did not hold went to one `external_http:unknown` card.
 *   2. A host written in a URL argument has its own card.
 *   3. The calls whose host the code does not say are counted on the card
 *      they run from, with the reasons and call sites in the line's tooltip.
 *
 * Boot (package.json test:e2e-system-targets):
 *   VG_FIXTURE=test/fixtures/system/http_targets VG_PORT=4407 PORT=4407 \
 *     npx playwright test test/e2e/system-targets.spec.ts --reporter=list --workers=1
 */
import { test, expect } from "@playwright/test";

const IS_FIXTURE = (process.env.VG_FIXTURE ?? "").includes("http_targets");

test.describe("system tier: http targets on the subsystem cards", () => {
  test.skip(!IS_FIXTURE, "Requires VG_FIXTURE=test/fixtures/system/http_targets");

  test("hosts have cards, the unread ones are counted on the caller", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.addInitScript(() => { try { localStorage.setItem("vg-system-mode", "subsystems"); } catch { /* the default is subsystems */ } });
    await page.goto("/");
    await page.getByRole("button", { name: "System" }).click();
    await expect(page.locator("[data-system-view]")).toBeVisible({ timeout: 15_000 });

    await expect(page.locator('[data-subsystem-node][data-subsystem-id="external_http:status.example.org"]')).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('[data-subsystem-node][data-subsystem-id="external_http:reports.example.com"]')).toHaveCount(1);
    await expect(page.locator('[data-subsystem-node][data-subsystem-id$=":unknown"]')).toHaveCount(0);

    const backend = page.locator('[data-subsystem-node][data-subsystem-id="backend"]');
    const line = backend.locator("[data-subsystem-unresolved]");
    await expect(line).toHaveAttribute("data-subsystem-unresolved", "4");
    await expect(line).toHaveText("4 http calls to a host the code does not say");
    const title = await line.getAttribute("title");
    expect(title).toContain("2 · the base URL is a variable");
    expect(title).toContain("1 · a same-origin path no route here was matched to");
    expect(title).toContain("client/sync.ts:15");

    expect(pageErrors, `page errors:\n  ${pageErrors.join("\n  ")}`).toEqual([]);
  });
});
