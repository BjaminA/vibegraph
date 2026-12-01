/**
 * The architecture being built, on the map (2026-10-27,
 * src/webview/system/arch_building.ts + useArchBuilding.ts). An Agent Manager
 * run handed roadmap stage "dash" (it builds b3, dashboard → api) writes
 * web/serve.sh, under the planned dashboard's folder. While it works, the
 * Overlay marks what it builds (a breathing box with a "building" pill, the
 * edge's marching dashes, a working card saying who); the file lands, the map
 * re-derives, and the box the code added arrives once; when the turn ends,
 * every mark stops. The stub Claude (test/fixtures/plan/fake_claude_builder.mjs)
 * holds its turn until this spec says so. The second test writes hook-log
 * lines as an installed hook does; the npm script pins VG_CACHE_DIR so this
 * spec and the server read one log (the config otherwise names the server's
 * cache after a process id the spec cannot know).
 *
 *   npm run test:e2e-arch-building
 */
import { test, expect, type Page } from "@playwright/test";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import WebSocket from "ws";
import { cacheDirFor } from "../../scripts/cache_dir.mjs";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ROOT = join(process.cwd(), FIXTURE);
const PORT = process.env.VG_PORT ?? "4281";
const VG = join(ROOT, ".vibegraph");
const clean = () => {
  rmSync(join(ROOT, "web"), { recursive: true, force: true });
  for (const p of ["build-plan.json", "fake-builder-go", "hooked-run.json", "hooked-runs", "work-snapshots"]) rmSync(join(VG, p), { recursive: true, force: true });
};

async function openOverlay(page: Page) {
  await page.goto("/");
  await page.waitForSelector("[data-thread-index], [data-system-view]", { timeout: 20_000 });
  const banner = page.locator("[data-key-banner]");
  if (await banner.count()) await banner.locator("button").click();
  const system = page.locator('[data-toolbar-group="views"]').getByRole("button", { name: "System", exact: true });
  for (let i = 0; i < 8 && !(await page.locator("[data-system-view]").count()); i++) {
    if (i === 0 || (await system.getAttribute("data-active")) !== "true") await system.click();
    await page.waitForTimeout(3000);
  }
  if ((await page.locator("[data-system-view]").getAttribute("data-system-mode")) !== "map") await page.locator("[data-system-arch-toggle]").click();
  await page.locator('[data-plan-view="overlay"]').click();
  await expect(page.locator('[data-arch-id="plan:dashboard"]')).toBeVisible({ timeout: 15_000 });
}

/** Start the run as the Agent Manager's Start does, from outside the page (which stays on the map). */
function startRun(task: string, stage: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    ws.on("open", () => { ws.send(JSON.stringify({ type: "hooked-run-start", payload: { task, stage } })); setTimeout(() => { ws.close(); resolve(); }, 500); });
    ws.on("error", reject);
  });
}

test.describe("the architecture being built", () => {
  test.skip(!FIXTURE.includes("plan/map_demo"), "Requires VG_FIXTURE=test/fixtures/plan/map_demo");
  test.beforeAll(clean);
  test.afterAll(clean);

  test("while a run builds, what it builds is marked; the box the code adds arrives; the marks stop when it ends", async ({ page }) => {
    writeFileSync(join(VG, "build-plan.json"), JSON.stringify({
      version: "1", description: "Forecast pump wear from readings.", drafted: true, ratifiedAt: "2026-10-27T00:00:00.000Z",
      items: [{ id: "dash", capability: "the dashboard page", needs: [], groundedIn: null, builds: ["b3"], status: "pending" }],
    }));
    await openOverlay(page);
    await expect(page.locator("[data-arch-building]")).toHaveCount(0);
    await expect(page.locator("[data-arch-building-bar]")).toHaveCount(0);

    await startRun("build the dashboard's serve script", "dash");
    // while it works: the stage's boundary and the box its file belongs to
    const bar = page.locator("[data-arch-building-bar]");
    await expect(bar).toContainText("stage dash, in Claude Code", { timeout: 30_000 });
    await expect(page.locator("[data-arch-edge-building]").first()).toBeAttached();
    // the file lands, the map re-derives: the box the code added arrives once,
    // and the dashboard is now that real box, still being built
    await page.waitForSelector("[data-arch-arrived]", { state: "attached", timeout: 60_000 });
    await expect(page.locator('[data-arch-id="plan:dashboard"]')).toHaveCount(0, { timeout: 30_000 });
    const built = page.locator('[data-arch-source="derived"][data-arch-building="true"]');
    await expect(built.first()).toBeVisible({ timeout: 30_000 });
    await expect(built.first().locator("[data-arch-building-pill]")).toHaveText("building");
    await expect(built.first().locator('[data-arch-plan-chip="planned"]')).toHaveText("planned ✓");
    await expect(page.locator("[data-arch-arrived]")).toHaveCount(0, { timeout: 5_000 }); // one beat, then gone

    // the turn ends: every mark stops
    writeFileSync(join(VG, "fake-builder-go"), "");
    await expect(page.locator("[data-arch-building]")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator("[data-arch-edge-building]")).toHaveCount(0);
    await expect(bar).toHaveCount(0);
  });

  // 2026-10-27 (src/server/live_sessions.ts): a Claude Code session VibeGraph did
  // not start, seen through its hooks' log lines, as an installed hook writes them
  test("a Claude Code session seen through its hooks is marked while its turn writes, and unmarked when it stops", async ({ page }) => {
    const log = join(cacheDirFor(ROOT), "hook-log.jsonl");
    const had = existsSync(log) ? readFileSync(log, "utf-8") : null;
    const write = (e: Record<string, unknown>) => { mkdirSync(dirname(log), { recursive: true }); appendFileSync(log, JSON.stringify({ ms: 5, parsed: true, chars: 0, ...e }) + "\n"); };
    rmSync(join(ROOT, "web"), { recursive: true, force: true }); // the first test's script: the dashboard is a ghost again
    try {
      await openOverlay(page);
      const now = Date.now();
      write({ at: new Date(now).toISOString(), session: "terminal-1", event: "prompt", outcome: "context" });
      await page.waitForTimeout(2500);
      await expect(page.locator("[data-arch-building-bar]")).toHaveCount(0); // asked, nothing written yet: not a build
      write({ at: new Date(now + 1000).toISOString(), session: "terminal-1", event: "post-edit", tool: "Write", file: "web/page.tsx", outcome: "silent" });
      await expect(page.locator("[data-arch-building-bar]")).toContainText("a Claude Code session, through its hooks", { timeout: 15_000 });
      await expect(page.locator('[data-arch-id="plan:dashboard"]')).toHaveAttribute("data-arch-building", "true");
      write({ at: new Date(now + 2000).toISOString(), session: "terminal-1", event: "stop", outcome: "silent" });
      await expect(page.locator("[data-arch-building]")).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator("[data-arch-building-bar]")).toHaveCount(0);
    } finally {
      if (had === null) rmSync(log, { force: true }); else writeFileSync(log, had);
    }
  });
});
