/**
 * M-BROKER.2 — the service a platform client hands commands to, as a box on
 * the map (src/server/arch_brokers.ts). On test/fixtures/arch/broker_demo:
 *
 *   box        `@acme`, "command broker · 2 callers · 3 commands"
 *   edges      the web app and the nightly job into it, each with its own
 *              client named; out of it to the dispatcher, with the names it
 *              runs as
 *   inspector  the two clients and their wires, the three names it is handed,
 *              the stated broker-allows rule violated by the page that hands
 *              it `bash`, IN from both callers, and the word `mediates`
 *
 *   npm run test:e2e-arch-broker
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const REVIEW_DIR = join(process.cwd(), "reviews", "m-broker");
const B = "broker:@acme";

test.describe("A command broker on the architecture map", () => {
  test.skip(!FIXTURE.includes("arch/broker_demo"), "Requires VG_FIXTURE=test/fixtures/arch/broker_demo");

  test("the box the commands pass through, its transports in, and what it is handed", async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.removeItem("vg-arch-lens"); } catch { /* */ } });
    await page.goto("/");
    await expect(page.locator('[data-system-view][data-system-mode="map"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-arch-lens="flows"]').click();
    const box = page.locator(`[data-arch-id="${B}"]`);
    await expect(box).toBeVisible({ timeout: 15_000 });
    await expect(box).toContainText("command broker · 2 callers · 3 commands");
    await expect(page.locator(`.react-flow__edge[data-id="cluster:web:web->${B}:command:platform API (@acme/relay-web)"]`)).toHaveCount(1);
    await expect(page.locator(`.react-flow__edge[data-id="cluster:scripts:jobs->${B}:command:platform API (@acme/relay-grpc)"]`)).toHaveCount(1);
    await expect(page.locator(`.react-flow__edge[data-id="${B}->hub:bin/tool:module:command:command"]`)).toHaveCount(1);

    await page.evaluate((id) => document.dispatchEvent(new CustomEvent("vg-go", { detail: { go: "map", lens: "flows", box: id } })), B);
    const facts = page.locator("[data-arch-broker]");
    await expect(facts).toBeVisible();
    await expect(facts.locator('[data-arch-broker-carrier="@acme/relay-grpc"]')).toContainText("platform API (@acme/relay-grpc)");
    await expect(facts.locator('[data-arch-broker-carrier="@acme/relay-web"]')).toContainText("platform API (@acme/relay-web)");
    await expect(facts.locator("[data-arch-broker-commands]")).toHaveText("bash, tool-metered, tool-public");
    // M-BROKER.5: the helper that builds a name the call does not show, each
    // branch under its condition; the site no reading reaches yet
    const helper = facts.locator('[data-arch-broker-helper="web/lib/commands.ts:buildCommand"]');
    await expect(helper).toContainText("Built by commands.ts:buildCommand for 1 site");
    await expect(helper.locator('[data-arch-broker-option="bash"]')).toContainText("bash when otherwise (none of: RUN_PATH) [RELAY_RUN_PATH]");
    await expect(helper.locator('[data-arch-broker-option="tool-public"]')).toContainText("tool-public when RUN_PATH");
    await expect(facts.locator("[data-arch-broker-unread]")).toContainText("web/lib/freshness.ts:2");
    // M-BROKER.3: the stated rule about it, with its live verdict
    const rule = facts.locator('[data-arch-broker-rule="c3"]');
    await expect(rule).toHaveAttribute("data-verdict", "violated", { timeout: 15_000 });
    await expect(rule).toContainText("web/app/admin/page.tsx:5 (bash)");
    const inBand = page.locator('[data-io-band="in"]');
    await expect(inBand.locator('[data-io-row][data-io-node="cluster:web:web"]')).toBeVisible();
    await expect(inBand.locator('[data-io-row][data-io-node="cluster:scripts:jobs"]')).toBeVisible();
    await expect(page.locator('[data-io-word="mediate"]')).toBeVisible();
    await page.waitForTimeout(400);
    mkdirSync(REVIEW_DIR, { recursive: true });
    await page.screenshot({ path: join(REVIEW_DIR, "broker-flows.png") });
  });
});
