/**
 * A tab that outlives its server (2026-10-23, a field report: VibeGraph opened
 * on a new codebase, and the open tab kept the previous codebase's Brief; then
 * briefing went round in a loop). The spec runs its OWN servers on one port:
 *
 *   1. project A, briefed and ratified in the tab; A stopped, B started on the
 *      same port → the tab reloads onto B (B's Brief, not A's)
 *   2. in B the card offers what B needs (groups first); once proposed groups
 *      wait, it offers no draft that can only be refused, and it sits below the
 *      proposal bar it tells the person to decide
 *   3. a draft running when B's server stops; B started again → the same
 *      project, so the tab does NOT reload, and the card does not wait for ever
 *      on a reply that went to the old socket
 *
 *   npm run test:e2e-brief-reconnect
 */
import { test, expect, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PORT = parseInt(process.env.VG_RECONNECT_PORT ?? "0", 10);
const ROOT = resolve(".");
const URL = `http://127.0.0.1:${PORT}/`;
const stub = (name: string) => `node ${join(ROOT, "test/fixtures/system", name)}`;

let tmp = "";
let server: ChildProcess | null = null;

async function start(project: string, claude: string): Promise<void> {
  server = spawn(process.execPath, [join(ROOT, "dist/server.js"), project], {
    env: { ...process.env, PORT: String(PORT), VG_START_VIEW: "architecture", VG_CLAUDE_BIN: claude, VG_CACHE_DIR: join(tmp, "cache"), PYTHONPATH: ".pydeps" },
    stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(URL)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no server on ${PORT}`);
}
async function stop(): Promise<void> {
  const s = server;
  server = null;
  if (!s || s.exitCode !== null) return;
  await new Promise<void>((r) => { s.once("exit", () => r()); s.kill("SIGTERM"); });
}
async function openCard(page: Page) {
  const card = page.locator("[data-brief-card]");
  await expect(card).toBeVisible({ timeout: 30_000 });
  if ((await card.locator("[data-brief-toggle]").getAttribute("aria-expanded")) !== "true") await card.locator("[data-brief-toggle]").click();
  return card;
}

test.describe("the Brief card across a server restart", () => {
  test.skip(!PORT, "Requires VG_RECONNECT_PORT (npm run test:e2e-brief-reconnect)");
  test.use({ viewport: { width: 1600, height: 1000 } });
  test.setTimeout(150_000);
  test.beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), "vg-reconnect-"));
    cpSync(join(ROOT, "test/fixtures/system/views_demo"), join(tmp, "A"), { recursive: true });
    cpSync(join(ROOT, "test/fixtures/brief/exchange_demo"), join(tmp, "B"), { recursive: true });
    for (const p of ["A", "B"]) for (const f of ["brief.json", "architecture.json"]) rmSync(join(tmp, p, ".vibegraph", f), { force: true });
  });
  test.afterAll(async () => { await stop(); rmSync(tmp, { recursive: true, force: true }); });

  test("another project reloads the tab; the same one reconnects without waiting for ever", async ({ page }) => {
    // 1. project A, briefed and ratified
    await start(join(tmp, "A"), stub("fake_claude_brief.mjs"));
    await page.goto(URL);
    await page.waitForSelector("[data-top-toolbar]", { timeout: 30_000 });
    const banner = page.locator("[data-key-banner]");
    if (await banner.count()) await banner.locator("button").click();
    let card = await openCard(page);
    await card.locator("[data-brief-ask]").click();
    await expect(card.locator("[data-brief-run]")).toHaveText("Propose groups first");
    await card.locator("[data-brief-run]").click();
    await page.locator("[data-arch-proposal-bar] [data-arch-ratify]").click({ timeout: 20_000 });
    await expect(card.locator("[data-brief-groups-note]")).toHaveCount(0, { timeout: 15_000 });
    await card.locator("[data-brief-ask]").click();
    await expect(card.locator("[data-brief-run]")).toHaveText("Draft it");
    await card.locator("[data-brief-run]").click();
    await card.locator('[data-brief-ratify="spec"]').click({ timeout: 20_000 });
    await expect(card).toHaveAttribute("data-brief-state", "ratified", { timeout: 15_000 });
    await page.evaluate(() => { (window as unknown as { __vgTab: string }).__vgTab = "A"; });

    // A stopped, B on the same port: the tab reloads onto B
    await stop();
    await start(join(tmp, "B"), stub("fake_claude_brief.mjs"));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __vgTab?: string }).__vgTab ?? "reloaded"), { timeout: 30_000 }).toBe("reloaded");
    card = await openCard(page);
    await expect(card).toHaveAttribute("data-brief-state", "none", { timeout: 30_000 });
    await expect(card).not.toContainText("Decides when an order is released");

    // 2. B needs its groups first; once they wait, no draft that can only be refused
    await card.locator("[data-brief-ask]").click();
    await expect(card.locator("[data-brief-run]")).toHaveText("Propose groups first");
    await card.locator("[data-brief-run]").click();
    const bar = page.locator("[data-arch-proposal-bar]");
    await expect(bar).toHaveAttribute("data-arch-proposal-state", "pending", { timeout: 20_000 });
    await expect(card.locator("[data-brief-groups-note]")).toContainText("a proposed architecture waits for a person", { timeout: 15_000 });
    await card.locator("[data-brief-ask]").click();
    await expect(card.locator("[data-brief-estimate]")).toBeVisible();
    await expect(card.locator("[data-brief-run]")).toHaveCount(0);
    await expect(card.locator("[data-brief-skip-groups]")).toHaveText("Draft now, skipping the groups");
    // the card sits below the bar it points at
    const [b, c] = [await bar.boundingBox(), await card.boundingBox()];
    expect(c!.y).toBeGreaterThanOrEqual(b!.y + b!.height);

    // 3. a draft running when the server stops; the same project comes back
    await page.evaluate(() => { (window as unknown as { __vgTab: string }).__vgTab = "B"; });
    await stop();
    await start(join(tmp, "B"), stub("fake_claude_slow.mjs"));
    // the reconnect: the estimate was the old connection's, so the card offers the Brief again
    await expect(card.locator("[data-brief-ask]")).toBeVisible({ timeout: 20_000 });
    await card.locator("[data-brief-ask]").click();
    await card.locator("[data-brief-skip-groups]").click();
    const progress = card.locator("[data-brief-run-progress]");
    await expect(progress).toContainText("asking the model", { timeout: 15_000 }); // the server's task, in the model call
    await card.evaluate((el) => { el.setAttribute("data-test-mark", "kept"); });
    await stop();
    await start(join(tmp, "B"), stub("fake_claude_brief.mjs"));
    await expect(progress).toHaveCount(0, { timeout: 20_000 });
    await expect(card.locator("[data-brief-ask]")).toBeVisible();
    // the same card, not a remount or a reload: the reconnect cleared the wait
    await expect(card).toHaveAttribute("data-test-mark", "kept");
    expect(await page.evaluate(() => (window as unknown as { __vgTab?: string }).__vgTab)).toBe("B");
  });
});
