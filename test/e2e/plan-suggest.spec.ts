/**
 * "Suggest one from the project's documents" in the Plan panel (2026-10-26,
 * from field use: the objective had to be written cold in the GUI, while the
 * draft that reads the project's prose was reachable only from a terminal).
 * With no plan, the press starts one and the suggestion lands as a question
 * to adopt; the gate still drops a quote no document holds; Adopt makes it
 * the objective. A stub Claude answers (fake_claude_direction.mjs).
 *
 *   npm run test:e2e-plan-suggest
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decideDocTrust } from "../../src/server/doc_trust";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ON = FIXTURE.includes("plan_demo") && !!process.env.VG_CLAUDE_BIN;
const ROOT = join(process.cwd(), FIXTURE);
const PLAN = join(ROOT, ".vibegraph", "plan.json");
const README = join(ROOT, "README.md");

test.describe("suggesting the objective", () => {
  test.skip(!ON, "Requires VG_FIXTURE=test/fixtures/plan/plan_demo and the stub VG_CLAUDE_BIN");
  let original = "";
  test.beforeAll(() => {
    original = readFileSync(PLAN, "utf-8");
    rmSync(PLAN);
    writeFileSync(README, "# Pump wear\n\nOperators see each pump's wear forecast within a minute of a reading.\n");
    // 2026-10-27: the README is read once a person confirms it (doc_trust.ts); this spec is about the suggestion
    decideDocTrust(ROOT, ["README.md"], true, { who: "test" });
  });
  test.afterAll(() => {
    writeFileSync(PLAN, original);
    if (existsSync(README)) rmSync(README);
    rmSync(join(ROOT, ".vibegraph", "document-trust.json"), { force: true });
  });

  async function boot(page: Page) {
    await page.setViewportSize({ width: 1500, height: 940 });
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 20_000 });
    const banner = page.locator("[data-key-banner]");
    if (await banner.count()) await banner.locator("button").click();
  }

  test("no plan: the press starts one, the objective waits to be adopted, the gate still holds", async ({ page }) => {
    await boot(page);
    await page.click("[data-plan-toggle]");
    const panel = page.locator("[data-plan-panel]");
    const suggest = panel.locator("[data-plan-suggest-objective]");
    await expect(suggest).toBeVisible();
    await expect(panel.locator("[data-plan-suggest-step]")).toContainText("It starts the plan");
    await suggest.click();
    const question = panel.locator('[data-plan-section="open"]');
    await expect(question).toContainText("Proposed objective: Operators see each pump's wear forecast within a minute of a reading", { timeout: 20_000 });
    const onDisk = JSON.parse(readFileSync(PLAN, "utf-8"));
    expect(onDisk.objective).toMatch(/^Not stated yet/);
    expect(onDisk.policies.some((p: { text: string }) => p.text === "forecasts are never edited by hand")).toBe(false);
    // the suggestion is pending, so the button gives way to it
    await expect(suggest).toHaveCount(0);
    await panel.locator("[data-plan-adopt-objective]").first().click();
    await expect(panel.locator("[data-plan-objective]")).toContainText("Operators see each pump's wear forecast within a minute of a reading");
    expect(JSON.parse(readFileSync(PLAN, "utf-8")).objective).toBe("Operators see each pump's wear forecast within a minute of a reading");
  });
});
