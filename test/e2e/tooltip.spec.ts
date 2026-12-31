/**
 * The shared tooltip on the toolbar (2026-12-21, controls/TipLayer.tsx +
 * styles/tooltip.css). The browser's own `title` tooltip could not be styled
 * and showed one unbroken line; every toolbar element now carries `data-tip`
 * and one layer draws it.
 *
 * Runs on a project folder (the Plan and Explain buttons are offered only
 * there): test:e2e-deps runs it on test/fixtures/threads/deps_demo.
 */
import { test, expect, type Page } from "@playwright/test";

const IS_PROJECT = (process.env.VG_FIXTURE ?? "").includes("deps_demo");
const tip = (page: Page) => page.locator("#vg-tip[role=tooltip]");

async function boot(page: Page) {
  await page.goto("/");
  await page.waitForSelector("[data-top-toolbar]", { timeout: 30_000 });
  await page.waitForSelector("[data-plan-toggle]", { timeout: 30_000 });
}

test.describe("toolbar tooltip", () => {
  test.skip(!IS_PROJECT, "Requires VG_FIXTURE=test/fixtures/threads/deps_demo (npm run test:e2e-deps)");
  test("no toolbar element carries a browser title; each carries data-tip", async ({ page }) => {
    await boot(page);
    await expect(page.locator("[data-top-toolbar] [title]")).toHaveCount(0);
    const buttons = page.locator("[data-top-toolbar] button");
    const n = await buttons.count();
    expect(n).toBeGreaterThan(5);
    for (let i = 0; i < n; i++) {
      await expect(buttons.nth(i)).toHaveAttribute("data-tip", /\S/);
    }
  });

  test("hover shows a heading and a line under the button, inside the window", async ({ page }) => {
    await boot(page);
    const plan = page.locator("[data-plan-toggle]");
    await plan.hover();
    await expect(tip(page)).toBeVisible();
    await expect(tip(page).locator(".vg-tip-title")).toHaveText("Plan");
    await expect(tip(page)).toContainText("a hypothetical design");
    await expect(plan).toHaveAttribute("aria-describedby", "vg-tip");

    const b = (await plan.boundingBox())!;
    const t = (await tip(page).boundingBox())!;
    const vw = page.viewportSize()!.width;
    expect(t.y, "below the button").toBeGreaterThanOrEqual(b.y + b.height);
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.x + t.width).toBeLessThanOrEqual(vw);
    expect(t.width, "wraps rather than running across the screen").toBeLessThanOrEqual(320);

    // the tip never takes the pointer, so it never hides what it describes
    expect(await tip(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");

    await page.keyboard.press("Escape");
    await expect(tip(page)).toHaveCount(0);
    await expect(plan).not.toHaveAttribute("aria-describedby", /./);
  });

  test("a disabled button still explains why", async ({ page }) => {
    await boot(page);
    const code = page.locator("[data-top-toolbar] button", { hasText: "Code" });
    await expect(code).toBeDisabled();
    await code.hover({ force: true });
    await expect(tip(page)).toBeVisible();
    await expect(tip(page)).toContainText("Open a file first");
  });

  test("keyboard focus shows the tip at once; a press hides it", async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const inBar = await page.evaluate(() => !!document.activeElement?.closest("[data-top-toolbar]"));
      if (inBar) break;
    }
    const label = await page.evaluate(() => document.activeElement?.getAttribute("data-tip"));
    expect(label, "Tab reached the toolbar").toBeTruthy();
    await expect(tip(page)).toBeVisible();

    await page.locator("[data-plan-toggle]").click();
    await expect(tip(page)).toHaveCount(0);
  });
});
