/**
 * Building it, in the setup (2026-10-27, PLAN-M-PLANFLOW C4:
 * src/server/setup_build.ts + src/webview/setup/SetupGuide.tsx): with no code
 * yet the setup leads with what to build (a plan, its architecture, the plan
 * scope, the roadmap, the build), counted, and the steps that read the code
 * come later. "Now" opens the describe bar; once the architecture is agreed,
 * the guide's Run drafts the plan scope.
 *
 *   npm run test:e2e-setup-building
 */
import { test, expect } from "@playwright/test";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ROOT = join(process.cwd(), FIXTURE);
const CACHE = process.env.VG_CACHE_DIR ?? "";
const clean = () => {
  rmSync(join(ROOT, ".vibegraph"), { recursive: true, force: true });
  if (CACHE && existsSync(CACHE)) for (const d of readdirSync(CACHE)) rmSync(join(CACHE, d, "welcome.json"), { force: true });
};
const BUILDING = ["plan", "architecture", "scope", "roadmap", "build"];

test.describe("setup: building it, with no code yet", () => {
  test.skip(!FIXTURE.includes("greenfield_blank") || process.env.VG_WELCOME !== "on",
    "Requires VG_FIXTURE=test/fixtures/greenfield_blank and VG_WELCOME=on");
  test.beforeEach(clean);
  test.afterAll(clean);

  test("the setup leads with what to build, counted; Now opens the describe bar", async ({ page }) => {
    await page.goto("/");
    const guide = page.locator("[data-setup-guide='welcome']");
    await expect(guide).toBeVisible({ timeout: 30_000 });
    await expect(guide).toContainText("There is no code here yet");
    const ids = await guide.locator("[data-setup-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-setup-step")));
    expect(ids.slice(0, 5)).toEqual(BUILDING);
    await expect(guide.locator("[data-setup-after]")).toHaveCount(0);
    await expect(guide.locator("[data-setup-step='plan']")).toHaveAttribute("data-setup-status", "todo");
    await expect(guide.locator("[data-setup-step='scope']")).toHaveAttribute("data-setup-status", "later");
    await expect(guide.locator("[data-setup-step='groups']")).toHaveAttribute("data-setup-status", "later");
    await expect(guide.locator("[data-setup-step='plan']")).toContainText("Describe what you want to build");
    await guide.locator("[data-setup-guide-close]").click();
    await expect(page.locator("[data-now-setup]")).toContainText("0 of 6 steps done");
    await expect(page.locator("[data-now-next]")).toContainText("Describe what you want to build");
    await page.locator("[data-now-next]").click();
    await expect(page.locator("[data-describe-bar]")).toBeVisible();
  });

  test("once the architecture is agreed, the guide's Run drafts the plan scope", async ({ page }) => {
    mkdirSync(join(ROOT, ".vibegraph"), { recursive: true });
    writeFileSync(join(ROOT, ".vibegraph", "system-plan.json"), JSON.stringify({
      version: "1", description: "a flask API with a sqlite note store", drafted: true, ratifiedAt: "2026-10-27T10:00:00.000Z",
      subsystems: [{ id: "api", kind: "backend", label: "API", groundedIn: "a flask API" }, { id: "store", kind: "db", label: "Notes", groundedIn: "a sqlite note store" }],
      edges: [{ from: "api", to: "store", groundedIn: null }],
    }, null, 2) + "\n");
    await page.goto("/");
    // building from empty: the roadmap panel shows by itself, the scope card first
    await expect(page.locator("[data-roadmap-panel] [data-plan-scope]")).toHaveAttribute("data-plan-scope-state", "none", { timeout: 30_000 });
    await page.evaluate(() => document.dispatchEvent(new CustomEvent("vg-open-setup")));
    const guide = page.locator("[data-setup-guide]");
    await expect(guide.locator("[data-setup-step='architecture']")).toHaveAttribute("data-setup-status", "done");
    await expect(guide.locator("[data-setup-step='scope']")).toHaveAttribute("data-setup-status", "todo");
    await expect(guide.locator("[data-setup-select='scope']")).toHaveAttribute("aria-pressed", "true");
    await expect(guide.locator("[data-setup-action='scope']")).toContainText("Draft the plan scope");
    await expect(guide.locator("[data-setup-run]")).toContainText("1 model call");
  });
});
