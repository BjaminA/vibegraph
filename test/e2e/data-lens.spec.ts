/**
 * The Data lens (2026-10-30, a field review's §8 G): the project's records on
 * the architecture map, from the data map joined to the code
 * (src/server/data_lens.ts, src/webview/system/arch_data.ts). On
 * test/fixtures/data/code_demo:
 *
 *   boxes      the jobs collection with its schema (bound by a validator call),
 *              the orgs collection without one, the reports, and the tags
 *              registry
 *   edges      jobs' `employer.ref` names orgs (one, 100% resolve); the
 *              process that builds the reports writes them
 *   inspector  a field's drill-down: `status`, written in close_job
 *
 *   npm run test:e2e-data-lens
 */
import { test, expect } from "@playwright/test";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const REVIEW_DIR = join(process.cwd(), "reviews", "data-lens");

test.describe("the Data lens", () => {
  test.skip(!FIXTURE.includes("code_demo"), "Requires VG_FIXTURE=test/fixtures/data/code_demo");

  test("collections with their schema badge, the references between them, the writers, and a field's drill-down", async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.removeItem("vg-arch-lens"); } catch { /* */ } });
    await page.goto("/");
    await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-arch-lens="data"]').click();
    await expect(page.locator('[data-arch-lens="data"]')).toHaveAttribute("data-active", "true");

    const jobs = page.locator('[data-arch-id="data:data/jobs/*"]');
    await expect(jobs).toBeVisible({ timeout: 15_000 });
    await expect(jobs).toContainText("4 records · schema");
    await expect(page.locator('[data-arch-id="data:data/orgs/*"]')).toContainText("no schema");
    await expect(page.locator('[data-arch-id="data:data/_tags.json"]')).toContainText("one file · schema");
    await expect(page.locator('[data-arch-id="data:reports/*"]')).toBeVisible();
    // no "N tools" chip on a records box
    await expect(jobs).not.toContainText("tools");
    // sized by count: four job records against a one-file registry
    expect(Number(await jobs.locator("[data-arch-weight]").getAttribute("data-arch-weight"))).toBeGreaterThan(Number(await page.locator('[data-arch-id="data:data/_tags.json"] [data-arch-weight]').getAttribute("data-arch-weight")));

    // jobs → orgs by employer.ref, and the process that writes the reports
    await expect(page.locator(".react-flow__edge")).not.toHaveCount(0);
    await expect(page.getByText("employer.ref → one", { exact: false }).first()).toBeAttached();
    await expect(page.getByText("writes", { exact: true }).first()).toBeAttached();

    // the drill-down: each field, and who writes it (selected as a link selects
    // it, `map:data:<box>`, which centres it clear of the toolbar)
    await page.evaluate(() => document.dispatchEvent(new CustomEvent("vg-go", { detail: { go: "map", lens: "data", box: "data:data/jobs/*" } })));
    const members = page.locator("[data-arch-members]");
    await expect(members).toContainText("Its schema, each field");
    await expect(members).toContainText("schema schemas/job.schema.json (by validator)");
    await expect(members).toContainText("status: string in 100%");
    await expect(members).toContainText("written in close_job");
    await expect(members).toContainText("employer.ref: string in 100% · → orgs");
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(REVIEW_DIR, "data-lens.png") });
  });
});
