/**
 * Missing-deps chip (NEXT-ACTIONS §2 — project-env awareness).
 *
 * deps_demo declares `import vg_absent_dep_zz`, which is not installed
 * in .pydeps. The server's post-parse dep check must surface it as a
 * `project-warnings` message and the webview must paint the dismissible
 * chip, its shared tooltip naming the module and who imports it. stdlib +
 * local imports must never be named.
 *
 * 2026-12-21 — the tooltip is the shared one (controls/TipLayer.tsx), and it
 * no longer prints a `pip install` line: an import name is not proof of a
 * package name, and the list used to hold a project's own scripts.
 *
 * Boot:
 *   VG_FIXTURE=test/fixtures/threads/deps_demo VG_PORT=4245 PORT=4245 \
 *     npx playwright test test/e2e/deps-banner.spec.ts --reporter=list
 */
import { test, expect } from "@playwright/test";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const IS_DEPS = FIXTURE.includes("deps_demo");

test.describe("missing-deps chip", () => {
  test.skip(!IS_DEPS, "Requires VG_FIXTURE=test/fixtures/threads/deps_demo");

  test("its tooltip names the absent module and who imports it; dismisses; never names stdlib/local", async ({ page }) => {
    await page.goto("/");
    const banner = page.locator("[data-deps-banner]");
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await expect(banner).not.toHaveAttribute("title", /./); // no browser tooltip on top of ours

    await banner.hover();
    const tip = page.locator("#vg-tip[role=tooltip]");
    await expect(tip).toBeVisible();
    await expect(tip.locator(".vg-tip-title")).toHaveText("1 package not installed for VibeGraph");
    await expect(tip.locator(".vg-tip-code")).toHaveText(["vg_absent_dep_zz"]);
    await expect(tip).toContainText("imported by app.py");
    await expect(tip).toContainText("no requirements file names it");
    await expect(tip).not.toContainText("pip install");
    await expect(banner).toHaveAttribute("aria-describedby", "vg-tip");

    // stdlib and project-local imports are never flagged.
    const text = (await tip.textContent()) ?? "";
    for (const clean of ["json", "helpers"]) {
      expect(text, `"${clean}" wrongly flagged as missing`).not.toMatch(new RegExp(`\\b${clean}\\b`));
    }

    // Dismissible, like the key banner; the tooltip goes with it.
    await banner.locator("button[aria-label=Dismiss]").click();
    await expect(banner).toHaveCount(0);
    await expect(page.locator("#vg-tip", { hasText: "vg_absent_dep_zz" })).toHaveCount(0);
  });
});
