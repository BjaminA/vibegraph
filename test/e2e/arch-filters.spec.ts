/**
 * The architecture map's filter bar (2026-12-17/21, MapFilterBar.tsx): on a
 * laptop-width canvas each section stays on one row; hiding a class of line
 * removes those lines and moves no card; labels All / Focused / Off; hovering
 * a card lights its lines and fades the rest.
 *
 *   VG_FIXTURE=test/fixtures/system/views_demo VG_PORT=4423 PORT=4423 VG_START_VIEW=architecture \
 *     npx playwright test test/e2e/arch-filters.spec.ts --workers=1
 */
import { test, expect, type Page } from "@playwright/test";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const cards = (page: Page) => page.locator("[data-arch-node]");
const edges = (page: Page) => page.locator(".react-flow__edge");
const labels = (page: Page) => page.locator(".react-flow__edge-textwrapper, [data-arch-edge-chips]");

async function openMap(page: Page) {
  await page.goto("/");
  await page.waitForSelector("[data-top-toolbar]", { timeout: 30_000 });
  const banner = page.locator("[data-key-banner]");
  if (await banner.count()) await banner.locator("button").click();
  await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => localStorage.removeItem("vg-arch-filters"));
  await page.locator('[data-arch-lens="overview"]').click();
  await expect(cards(page).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-arch-filter-bar]")).toBeVisible();
  await page.waitForTimeout(600);
}
/** Where react-flow placed every card, in flow coordinates. */
const places = (page: Page) => page.locator(".react-flow__node").evaluateAll((ns) =>
  Object.fromEntries(ns.map((n) => [n.getAttribute("data-id"), (n as HTMLElement).style.transform])));

test.describe("architecture map filters", () => {
  test.skip(!FIXTURE.includes("views_demo"), "Requires VG_FIXTURE=test/fixtures/system/views_demo");
  test.use({ viewport: { width: 1440, height: 800 } });

  test("on a laptop-width canvas no section of the bar is split across rows", async ({ page }) => {
    await openMap(page);
    for (const s of ["lines", "labels", "focus"]) {
      const box = await page.locator(`[data-arch-filter-section="${s}"]`).boundingBox();
      expect(box, s).not.toBeNull();
      expect(box!.height, `${s} keeps to one row`).toBeLessThanOrEqual(32);
    }
  });

  test("hiding a class removes its lines and moves no card; reset brings them back", async ({ page }) => {
    await openMap(page);
    const before = await edges(page).count();
    const at = await places(page);
    const pill = page.locator("[data-arch-filter-class]").first();
    await pill.click();
    await expect(pill).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(800);
    expect(await edges(page).count()).toBeLessThan(before);
    expect(await places(page)).toEqual(at);
    await page.locator("[data-arch-filter-reset]").click();
    await page.waitForTimeout(800);
    expect(await edges(page).count()).toBe(before);
  });

  test("labels Off hides every label; Focused shows only the hovered card's", async ({ page }) => {
    await openMap(page);
    expect(await labels(page).count()).toBeGreaterThan(0);
    await page.locator('[data-arch-filter-labels="none"]').click();
    await page.waitForTimeout(500);
    expect(await labels(page).count()).toBe(0);
    await page.locator('[data-arch-filter-labels="focus"]').click();
    await page.waitForTimeout(500);
    expect(await labels(page).count()).toBe(0);
    // the card with the most lines, so it has labels to show
    const ids = await edges(page).evaluateAll((es) => es.map((e) => (e.getAttribute("data-testid") ?? "").replace(/^rf__edge-/, "")));
    const ends = (id: string) => [id.slice(0, id.indexOf("->")), id.slice(id.indexOf("->") + 2, id.lastIndexOf(":"))];
    const degree = new Map<string, number>();
    for (const id of ids) for (const end of ends(id)) degree.set(end, (degree.get(end) ?? 0) + 1);
    const [hubId, own] = [...degree].sort((a, b) => b[1] - a[1])[0];
    await page.locator(`[data-arch-node][data-arch-id="${hubId}"]`).hover();
    await page.waitForTimeout(500);
    const shown = await labels(page).count();
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(own);
  });

  test("hovering a card lights its lines and fades the cards it does not reach", async ({ page }) => {
    await openMap(page);
    await expect(page.locator('[data-arch-dim="true"]')).toHaveCount(0);
    const card = cards(page).first();
    await card.hover();
    await expect(page.locator('[data-arch-dim="true"]').first()).toBeVisible();
    await expect(card).not.toHaveAttribute("data-arch-dim", "true");
    await page.mouse.move(2, 400);
    await expect(page.locator('[data-arch-dim="true"]')).toHaveCount(0);
  });

  test("a faded card stays drawn under the mouse and takes a click", async ({ page }) => {
    // xyflow 12 hides a changed node until it is measured again; the hover
    // focus changes nodes, so a faded card under the mouse used to vanish,
    // fire mouseleave, return, and loop: the pane took every click.
    await openMap(page);
    await cards(page).first().click();
    const faded = page.locator('[data-arch-node][data-arch-dim="true"]').first();
    await expect(faded).toBeVisible();
    const id = await faded.getAttribute("data-arch-id");
    await faded.hover();
    const hidden = await page.evaluate((cid) => new Promise<number>((done) => {
      const w = document.querySelector(`[data-arch-id="${cid}"]`)?.closest(".react-flow__node") as HTMLElement;
      let n = 0, frames = 0;
      const tick = () => { if (getComputedStyle(w).visibility !== "visible") n++; if (++frames < 30) requestAnimationFrame(tick); else done(n); };
      requestAnimationFrame(tick);
    }), id);
    expect(hidden).toBe(0);
    await page.locator(`[data-arch-node][data-arch-id="${id}"]`).click({ timeout: 3000 });
    await expect(page.locator(`[data-arch-node][data-arch-id="${id}"]`)).not.toHaveAttribute("data-arch-dim", "true");
  });
});
