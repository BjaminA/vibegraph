/**
 * A rule reworded from its card (2026-12-28) on the fleet example, with a stub
 * model: Edit applies at once; "Ask Claude to rewrite" shows it working, then a
 * before / after proposal; "Ask Claude to revise" replaces it; Accept applies
 * it; a failed rewrite keeps the person's words and says why.
 *
 *   npm run test:e2e-rule-rewrite
 */
import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const FILE = join(process.cwd(), FIXTURE, ".vibegraph", "constraints.json");

test.describe("a rule edited, or rewritten by Claude", () => {
  test.skip(!FIXTURE.includes("fleet-telemetry") || !(process.env.VG_CLAUDE_BIN ?? "").includes("fake_claude_rule_rewrite"), "Requires the fleet example and the rule-rewrite stub (npm run test:e2e-rule-rewrite)");
  let original = "";
  test.beforeAll(() => {
    original = readFileSync(FILE, "utf-8");
    const j = JSON.parse(original);
    j.constraints.push({ id: "c90", kind: "invariant", text: "Rows carry a colour. (why: the UI uses it)", scope: { all: true }, source: "agent", createdAt: "2026-12-28T00:00:00Z" });
    writeFileSync(FILE, JSON.stringify(j, null, 2));
  });
  test.afterAll(() => { writeFileSync(FILE, original); });
  const rule = () => JSON.parse(readFileSync(FILE, "utf-8")).constraints.find((c: { id: string }) => c.id === "c90");

  test("edit, rewrite, revise, accept, and a failure said", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 30_000 });
    await page.locator("[data-rules-toggle]").click();
    const sheet = page.locator('[data-panel-sheet="rules"]');
    const card = sheet.locator('[data-rule-row="c90"]');
    await expect(card).toBeVisible({ timeout: 15_000 });

    // Edit: prefilled, split into the rule and its reason; Escape closes the form only
    await card.locator("[data-rule-edit]").click();
    await expect(card.locator("[data-rule-edit-text]")).toHaveValue("Rows carry a colour.");
    await expect(card.locator("[data-rule-edit-why]")).toHaveValue("the UI uses it");
    await expect(card.locator("[data-rule-edit-save]")).toBeDisabled();
    if (process.env.VG_SHOT) await card.screenshot({ path: `${process.env.VG_SHOT}-edit.png` });
    await card.locator("[data-rule-edit-text]").press("Escape");
    await expect(card.locator("[data-rule-edit-form]")).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await card.locator("[data-rule-edit]").click();
    await card.locator("[data-rule-edit-text]").fill("Rows carry a hex colour.");
    await card.locator("[data-rule-edit-save]").click();
    await expect(card.locator("[data-rule-edit-form]")).toHaveCount(0);
    await expect(card.locator(".vg-item-name")).toHaveText("Rows carry a hex colour.");
    expect(rule().text).toBe("Rows carry a hex colour. (why: the UI uses it)");
    expect(rule().source, "editing is not ratifying").toBe("agent");

    // Rewrite: working, then a proposal; the rule itself unchanged
    await card.locator("[data-rule-rewrite]").click();
    await card.locator("[data-rule-rewrite-text]").fill("make it shorter");
    await card.locator("[data-rule-rewrite-send]").click();
    await expect(card.locator("[data-rule-rewriting]")).toContainText("Rewriting rule c90");
    const p1 = sheet.locator('[data-rule-proposal="c90:p1"]');
    await expect(p1).toContainText("First attempt at the rule.", { timeout: 20_000 });
    await expect(p1).toContainText('You asked: "make it shorter"');
    await expect(card.locator("[data-rule-rewrite-form]")).toHaveCount(0);
    expect(rule().text).toContain("hex colour");

    // Revise: the next attempt replaces it
    await p1.locator("[data-rule-revise]").click();
    if (process.env.VG_SHOT) await sheet.screenshot({ path: `${process.env.VG_SHOT}-revise.png` });
    await p1.locator("[data-rule-rewrite-text]").fill("name the module");
    await p1.locator("[data-rule-rewrite-send]").click();
    const p2 = sheet.locator('[data-rule-proposal="c90:p2"]');
    await expect(p2).toContainText("Second attempt at the rule.", { timeout: 20_000 });
    await expect(p1).toHaveCount(0);

    // All rules shows the proposal too; Accept applies it
    await sheet.getByRole("button", { name: /All rules/ }).click();
    await expect(p2).toBeVisible();
    await p2.locator("[data-rule-accept]").click();
    await expect(card.locator(".vg-item-name")).toHaveText("Second attempt at the rule.", { timeout: 10_000 });

    // A failure: said on the card, the person's words kept
    await card.locator("[data-rule-rewrite]").click();
    await card.locator("[data-rule-rewrite-text]").fill("FAIL please");
    await card.locator("[data-rule-rewrite-send]").click();
    await expect(card.locator("[data-rule-rewrite-error]")).toContainText("no rule text", { timeout: 20_000 });
    await expect(card.locator("[data-rule-rewrite-text]")).toHaveValue("FAIL please");
    expect(rule().text).toContain("Second attempt");
  });
});
