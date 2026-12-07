/**
 * The plan's content on the architecture map (2026-10-01). On the painted
 * view: a planned process card opens its threads as step chains coloured by
 * verdict (a missing step struck through); rules and questions sit on what
 * they are about; a boundary reads "· N keys"; in the Overlay a realised
 * process is its REAL box with a "planned ✓" chip, never a second card.
 *
 *   VG_FIXTURE=test/fixtures/plan/map_demo VG_PORT=4264 PORT=4264 \
 *     npx playwright test test/e2e/plan-map.spec.ts --workers=1
 */
import { test, expect, type Page } from "@playwright/test";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const IS_DEMO = (process.env.VG_FIXTURE ?? "").includes("map_demo");

async function openMap(page: Page) {
  await page.goto("/");
  await page.waitForSelector("[data-thread-index], [data-system-view]", { timeout: 20_000 });
  const banner = page.locator("[data-key-banner]");
  if (await banner.count()) await banner.locator("button").click();
  const system = page.locator('[data-toolbar-group="views"]').getByRole("button", { name: "System", exact: true });
  for (let i = 0; i < 8 && !(await page.locator("[data-system-view]").count()); i++) {
    if (i === 0 || (await system.getAttribute("data-active")) !== "true") await system.click();
    await page.waitForTimeout(3000);
  }
  await expect(page.locator("[data-system-view]")).toBeVisible();
  if ((await page.locator("[data-system-view]").getAttribute("data-system-mode")) !== "map") await page.locator("[data-system-arch-toggle]").click();
  await expect(page.locator("[data-plan-view-toggle]")).toBeVisible({ timeout: 10_000 });
}

test.describe("the plan on the map", () => {
  test.skip(!IS_DEMO, "Requires VG_FIXTURE=test/fixtures/plan/map_demo");

  test("Plan view: threads open on their process with verdicts; rules, questions and keys where they belong", async ({ page }) => {
    await openMap(page);
    await page.locator('[data-plan-view="plan"]').click();
    const api = page.locator('[data-arch-id="plan:api"]');
    await expect(api).toBeVisible({ timeout: 10_000 });
    const chip = api.locator('[data-arch-plan-chip="threads"]');
    await expect(chip).toHaveText("2 threads");
    await expect(api.locator("[data-arch-plan-flows]")).toHaveCount(0);
    await chip.click();
    await expect(api.locator('[data-arch-plan-flow="POST /readings"]')).toHaveAttribute("data-verdict", "realised");
    await expect(api.locator('[data-arch-plan-flow="GET /forecasts"]')).toHaveAttribute("data-verdict", "not-built");

    const fc = page.locator('[data-arch-id="plan:forecaster"]');
    await fc.locator('[data-arch-plan-chip="threads"]').click();
    const drifted = fc.locator('[data-arch-plan-flow="forecast_all"]');
    await expect(drifted).toHaveAttribute("data-verdict", "drifted");
    await expect(drifted.locator('[data-missing="true"]')).toHaveText("publish_forecast");
    await expect(fc.locator('[data-arch-plan-chip="rules"]')).toHaveText("1 rule");
    await expect(page.locator('[data-arch-id="plan:dashboard"] [data-arch-plan-chip="open"]')).toHaveText("1 open");
    // The boundary api → sqlite3 carries three keys and the rule about it.
    // 2026-12-04 (plan feedback 3): the label is routed at its whole length now
    // and cut where its line has no room, never drawn over a card; the whole
    // text is the edge's name (and its hover title)
    const sql = page.getByRole("group", { name: "Ingest API to sqlite3: SQL · 3 keys · 1 rule" });
    await expect(sql).toBeVisible();
    await expect(sql).toContainText("SQL · 3 keys");
    await expect(page.locator("[data-plan-unplaced]")).toHaveCount(0);
  });

  test("Overlay: a realised process is its real box with a 'planned ✓' chip and its threads; only the unbuilt is a ghost", async ({ page }) => {
    await openMap(page);
    await page.locator('[data-plan-view="overlay"]').click();
    await expect(page.locator('[data-arch-id="plan:dashboard"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-arch-id="plan:api"]')).toHaveCount(0);
    const real = page.locator('[data-arch-source="derived"]').filter({ has: page.locator('[data-arch-plan-chip="planned"]') });
    expect(await real.count()).toBeGreaterThanOrEqual(2);
    await expect(real.locator('[data-arch-plan-chip="planned"]').first()).toHaveText("planned ✓");
    await expect(page.locator('[data-arch-source="derived"] [data-arch-plan-chip="threads"]').first()).toBeVisible();
  });

  // 2026-10-27 (PLAN-M-PLANFLOW C3): a roadmap stage is a chip on the box of
  // what it `builds`; a boundary's stage sits on its from end. The roadmap is
  // written for this test only and removed after it.
  test("a roadmap stage is a chip on the box of what it builds", async ({ page }) => {
    const file = join(process.env.VG_FIXTURE!, ".vibegraph", "build-plan.json");
    writeFileSync(file, JSON.stringify({
      version: "1", description: "Forecast pump wear from readings.", drafted: true, ratifiedAt: "2026-10-27T00:00:00.000Z",
      items: [
        { id: "readings-api", capability: "the readings endpoint and its store write", needs: [], groundedIn: null, builds: ["api", "b1"], status: "pending" },
        { id: "dash", capability: "the dashboard page", needs: ["readings-api"], groundedIn: null, builds: ["b3"], status: "pending" },
      ],
    }));
    try {
      await openMap(page);
      await page.locator('[data-plan-view="plan"]').click();
      await expect(page.locator('[data-arch-id="plan:api"] [data-arch-plan-chip="stages"]')).toHaveText("stage readings-api", { timeout: 10_000 });
      await expect(page.locator('[data-arch-id="plan:dashboard"] [data-arch-plan-chip="stages"]')).toHaveText("stage dash");
      await expect(page.locator('[data-arch-id="plan:forecaster"] [data-arch-plan-chip="stages"]')).toHaveCount(0);
    } finally {
      rmSync(file, { force: true });
    }
  });

  // 2026-10-27 (MapStages.tsx, the `stage:<id>` target): the roadmap as a layer on
  // the map; a stage chosen there, from a roadmap row, or by a deep link lights
  // what it builds and dims the rest
  test("the roadmap on the map: a stage lights what it builds, from the list, a roadmap row or a link", async ({ page }) => {
    test.setTimeout(120_000);
    const file = join(process.env.VG_FIXTURE!, ".vibegraph", "build-plan.json");
    writeFileSync(file, JSON.stringify({
      version: "1", description: "Forecast pump wear from readings.", drafted: true, ratifiedAt: "2026-10-27T00:00:00.000Z",
      items: [
        { id: "readings-api", capability: "the readings endpoint", needs: [], groundedIn: null, builds: ["api"], status: "built" },
        { id: "dash", capability: "the dashboard page", needs: ["readings-api"], groundedIn: null, builds: ["dashboard", "b3"], status: "pending" },
      ],
    }));
    try {
      await openMap(page);
      await page.locator('[data-plan-view="overlay"]').click();
      const list = page.locator("[data-arch-stages]");
      await expect(list).toContainText("Roadmap · 1/2 built");
      await list.locator("[data-arch-stages-toggle]").click();
      await list.locator('[data-arch-stage="dash"]').click();
      await expect(list.locator('[data-arch-stage="dash"]')).toHaveAttribute("data-active", "true");
      await expect(list.locator("[data-arch-stage-lit]")).toContainText("dash: 1 box, 1 edge lit");
      await expect(page.locator('[data-arch-id="plan:dashboard"]')).not.toHaveAttribute("data-arch-dim", "true");
      expect(await page.locator('[data-arch-node][data-arch-dim="true"]').count()).toBeGreaterThan(0);
      await list.locator('[data-arch-stage="dash"]').click(); // again: off
      await expect(page.locator('[data-arch-node][data-arch-dim="true"]')).toHaveCount(0);

      // from the roadmap panel's row, with the map not showing (the System view's subsystems)
      await page.locator("[data-system-arch-toggle]").click();
      await expect(page.locator("[data-system-view]")).toHaveAttribute("data-system-mode", "subsystems");
      await page.locator('[data-roadmap-view-map="readings-api"]').click();
      await expect(page.locator("[data-system-view]")).toHaveAttribute("data-system-mode", "map");
      await expect(page.locator('[data-arch-stage="readings-api"]')).toHaveAttribute("data-active", "true", { timeout: 15_000 });
      await expect(page.locator("[data-arch-stage-lit]")).toContainText("readings-api: 1 box lit");

      // a deep link
      await page.goto("/#go=stage&id=dash");
      await expect(page.locator('[data-arch-stage="dash"]')).toHaveAttribute("data-active", "true", { timeout: 30_000 });
    } finally {
      rmSync(file, { force: true });
    }
  });
});
