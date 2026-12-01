/**
 * PLAN-v7 Stage 5 (gate) — the ORCHESTRATOR: a ratified roadmap drives the
 * proven increment loop, with the human gate at every increment.
 *
 * Scenario 1 — CONSENT + FAILURE SEMANTICS (6b + the ratified decision,
 * end-to-end): a pre-seeded two-item roadmap. Item 1's drafted increment
 * carries an EFFECTFUL check (`with open(...)` — the 6a-fixed floor shape)
 * → the floor refuses to run it silently and the item GATES with the 6b
 * consent affordance (a question for the human, not a floor verdict) →
 * consent runs the check labelled honestly → accept builds and the run
 * advances ITSELF to item 2, whose drafted file does not PARSE → the file
 * floor is red for a NON-consentable reason → the item FAILS with the
 * honest reason, the run PAUSES, nothing touches disk; Skip records the
 * hole and the run ends honestly.
 *
 * Scenario 2 — THE FULL PIPELINE, hand-driven from the real controls:
 * Draft roadmap (stubbed) → ratify (persisted) → Run → increment 1 at the
 * gate → REJECT (run pauses, item returns to pending, nothing written) →
 * Resume → gate again → ACCEPT → validation.py lands and the run ADVANCES
 * ITSELF to increment 2 → ACCEPT → 2/2 built, run complete, and the ghost
 * architecture is SOLID. One human judgment per increment; automation only
 * between gates.
 *
 * Boot (see package.json test:e2e-plan-v7-5):
 *   VG_FIXTURE=test/fixtures/greenfield_blank VG_PORT=4240 PORT=4240 \
 *     VG_CLAUDE_BIN="node $PWD/test/fixtures/run_effects/fake_claude_orchestrator.mjs" \
 *     npx playwright test test/e2e/plan-v7-5-orchestrator.spec.ts --reporter=list --workers=1
 */
import { test, expect } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const IS_BLANK = FIXTURE.includes("greenfield_blank");
const ROOT = join(process.cwd(), FIXTURE);
const SHOT_DIR = "reviews/m-plan-v7-5";

const SYSTEM_PLAN = {
  version: "1",
  description: "a flask API with a sqlite note store",
  subsystems: [
    { id: "backend", kind: "backend", label: "Flask API", groundedIn: "a flask API" },
    { id: "db", kind: "db", label: "SQLite note store", groundedIn: "a sqlite note store" },
  ],
  edges: [{ from: "backend", to: "db", groundedIn: "a sqlite note store" }],
  drafted: false,
  ratifiedAt: "2026-07-02T00:00:00.000Z",
};

const CONSENT_AND_FAIL_ROADMAP = {
  version: "1",
  description: "a flask API with a sqlite note store",
  items: [
    // Long on purpose (M-GF3.1): the row must WRAP the full capability, never
    // single-line-ellipsize it. Keeps "unsafe metrics" so the stub still keys.
    { id: "metrics", capability: "unsafe metrics increment that counts the notes in the store and records the tally through a deliberately effectful scratch-file check", needs: [], groundedIn: null, status: "pending" },
    { id: "broken", capability: "deliberately broken module", needs: [], groundedIn: null, status: "pending" },
  ],
  drafted: false,
  ratifiedAt: "2026-07-02T00:00:00.000Z",
};

test.use({ video: "on" });

function cleanFixture() {
  rmSync(join(ROOT, ".vibegraph"), { recursive: true, force: true });
  for (const f of ["validation.py", "db.py", "app.py", "metrics.py", "broken.py", "index.ts"]) rmSync(join(ROOT, f), { force: true });
}

function seedSystemPlan() {
  mkdirSync(join(ROOT, ".vibegraph"), { recursive: true });
  writeFileSync(join(ROOT, ".vibegraph", "system-plan.json"), JSON.stringify(SYSTEM_PLAN, null, 2) + "\n", "utf-8");
}

test.describe("PLAN-v7 5 — the orchestrator", () => {
  test.skip(!IS_BLANK, "Requires VG_FIXTURE=test/fixtures/greenfield_blank");

  test.beforeAll(() => {
    mkdirSync(SHOT_DIR, { recursive: true });
  });
  test.afterAll(() => {
    cleanFixture();
  });

  test("an effectful check GATES for consent (6b); a non-parsing increment FAILS honestly, pauses the run; Skip records the hole", async ({ page }) => {
    cleanFixture();
    seedSystemPlan();
    writeFileSync(join(ROOT, ".vibegraph", "build-plan.json"), JSON.stringify(CONSENT_AND_FAIL_ROADMAP, null, 2) + "\n", "utf-8");

    await page.goto("/");
    const panel = page.locator("[data-roadmap-panel]");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toHaveAttribute("data-roadmap-state", "ratified");

    // M-GF3.1 — the full capability is visible: wrapped over multiple lines,
    // no horizontal clipping, no single-line ellipsis.
    const cap = page.locator('[data-roadmap-item="metrics"] [data-item-capability]');
    await expect(cap).toContainText("deliberately effectful scratch-file check");
    const wrap = await cap.evaluate((el) => ({
      whiteSpace: getComputedStyle(el).whiteSpace,
      clippedX: el.scrollWidth > el.clientWidth,
      height: el.clientHeight,
    }));
    expect(wrap.whiteSpace).toBe("normal");
    expect(wrap.clippedX).toBe(false);
    expect(wrap.height).toBeGreaterThan(24); // ≥ 2 wrapped lines at fsm-12/1.45

    await page.click("[data-run-start]");
    // ── item 1: the drafted check does file I/O (`with open(...)` — the
    // 6a-fixed floor shape) → NOT a floor verdict: the item GATES with the
    // consent affordance. Accept stays disabled; nothing runs, nothing lands.
    const gate = page.locator("[data-changeset-gate]");
    await expect(gate).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-roadmap-item="metrics"][data-item-status="gated"]')).toBeVisible({ timeout: 10_000 });
    const effectGate = page.locator("[data-changeset-effect-gate]");
    await expect(effectGate).toBeVisible();
    await expect(effectGate).toContainText(/file-system effect/i);
    await expect(effectGate).toContainText("open");
    await expect(page.locator("[data-changeset-accept]")).toBeDisabled();
    expect(existsSync(join(ROOT, "metrics.py"))).toBe(false);

    await page.screenshot({ path: join(SHOT_DIR, "run-consent-gate.png") });

    // CONSENT: the check runs (in the sandbox), labelled honestly — never
    // laundered as pure — and the floor goes green.
    await page.click("[data-changeset-consent]");
    await expect(page.locator("[data-check-consented]")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-changeset-check][data-check-ok="true"]')).toHaveCount(1);
    await expect(page.locator("[data-changeset-accept]")).toBeEnabled();

    // ACCEPT → metrics.py lands and the run ADVANCES ITSELF to item 2.
    await page.click("[data-changeset-accept]");
    await expect.poll(() => existsSync(join(ROOT, "metrics.py")), { timeout: 15_000 }).toBe(true);
    await expect(page.locator('[data-roadmap-item="metrics"][data-item-status="built"]')).toBeVisible({ timeout: 15_000 });

    // ── item 2: the drafted file does not PARSE → red for a reason no
    // consent can fix → the item FAILS with the honest reason, run pauses.
    const failed = page.locator('[data-roadmap-item="broken"][data-item-status="failed"]');
    await expect(failed).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-item-failure]")).toContainText(/parse|syntax|create_file|floor/i);
    await expect(page.locator("[data-run-note]")).toContainText(/paused/i);
    expect(existsSync(join(ROOT, "broken.py"))).toBe(false); // floor red → nothing written

    await page.screenshot({ path: join(SHOT_DIR, "run-failure-triage.png") });

    // Skip: the human records the hole; the run ends honestly (nothing left).
    await page.click("[data-item-skip]");
    await expect(page.locator('[data-roadmap-item="broken"][data-item-status="skipped"]')).toBeVisible({ timeout: 10_000 });
  });

  // 2026-10-26 (field use: a project with no Python paid a model call per
  // stage to learn the builder could not build it). 2026-10-27 (PLAN-M-PLANFLOW
  // C5): such a stage's default builder is Claude Code, so Run hands it to the
  // Agent Manager with its task; a person who picks the Python builder on the
  // row gets the refusal before any model call, as before
  test("no Python in the project: Run hands the stage to Claude Code; the Python builder, picked, refuses before any model call", async ({ page }) => {
    cleanFixture();
    seedSystemPlan();
    writeFileSync(join(ROOT, "index.ts"), "export function hello(): string {\n  return \"hi\";\n}\n");
    writeFileSync(join(ROOT, ".vibegraph", "build-plan.json"), JSON.stringify({
      version: "1", description: "a small TypeScript service", drafted: false, ratifiedAt: "2026-07-02T00:00:00.000Z",
      items: [
        { id: "greeting", capability: "a greeting endpoint", needs: [], groundedIn: "a small TypeScript service", status: "pending" },
        { id: "farewell", capability: "a farewell endpoint", needs: ["greeting"], groundedIn: null, status: "pending" },
      ],
    }, null, 2) + "\n", "utf-8");
    await page.goto("/");
    const panel = page.locator("[data-roadmap-panel]");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    const chip = page.locator('[data-roadmap-builder="greeting"]');
    await expect(chip).toHaveAttribute("data-builder", "claude-code");
    await expect(chip).toHaveAttribute("data-chosen", "false");
    await page.click("[data-run-start]");
    // the default: handed to the Agent Manager, its task written; the stage still pending, nothing spent
    await expect(page.locator("[data-work-run-task]")).toHaveValue(/stage "greeting"\): a greeting endpoint/, { timeout: 15_000 });
    await expect(page.locator("[data-run-note]")).toContainText("greeting is built in Claude Code (the project has no Python)");
    await expect(page.locator('[data-roadmap-item="greeting"][data-item-status="pending"]')).toBeVisible();
    await page.keyboard.press("Escape");
    // a person picks the Python builder instead: saved on the stage
    await chip.click();
    await expect(chip).toHaveAttribute("data-builder", "python", { timeout: 10_000 });
    await expect(chip).toHaveAttribute("data-chosen", "true");
    expect(JSON.parse(readFileSync(join(ROOT, ".vibegraph", "build-plan.json"), "utf-8")).items[0].builder).toBe("python");
    await page.click("[data-run-start]");
    const failed = page.locator('[data-roadmap-item="greeting"][data-item-status="failed"]');
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed.locator("[data-item-failure]")).toContainText("the builder builds Python only, and this project's code is 1 TypeScript with no Python");
    await expect(page.locator("[data-run-note]")).toContainText("builds Python only");
    await failed.locator("[data-item-hooked]").click();
    const task = page.locator("[data-work-run-task]");
    await expect(task).toBeVisible({ timeout: 10_000 });
    await expect(task).toHaveValue(/Build this stage of the ratified roadmap \(\.vibegraph\/build-plan\.json, stage "greeting"\): a greeting endpoint/);
    // built through that session, a person says so; the next stage may build
    await page.keyboard.press("Escape");
    await failed.locator("[data-item-mark-built]").click();
    await expect(page.locator('[data-roadmap-item="greeting"][data-item-status="built"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-roadmap-item="farewell"][data-item-status="pending"]')).toBeVisible();
  });

  test("draft → ratify → run: reject pauses, resume re-gates, accept advances to completion + solid architecture", async ({ page }) => {
    cleanFixture();
    seedSystemPlan();

    await page.goto("/");
    const panel = page.locator("[data-roadmap-panel]");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toHaveAttribute("data-roadmap-state", "empty");

    // ── 2026-10-27: the plan scope first (Ben: "scope should be agreed before the roadmap") ──
    const scope = page.locator("[data-plan-scope]");
    await expect(scope).toHaveAttribute("data-plan-scope-state", "none", { timeout: 10_000 });
    await expect(page.locator("[data-roadmap-draft]")).toHaveCount(0);
    await page.click("[data-plan-scope-draft]");
    await expect(page.locator("[data-scope-line]")).toHaveCount(3, { timeout: 30_000 });
    await expect(scope).toHaveAttribute("data-plan-scope-state", "proposed");
    await expect(page.locator("[data-roadmap-draft]")).toHaveCount(0);
    // the line whose only citation was never shown is kept, as INFERRED
    await expect(page.locator('[data-scope-line="s2"]')).toContainText("INFERRED");
    await page.click("[data-scope-agree-all]");
    await expect(scope).toHaveAttribute("data-plan-scope-state", "agreed", { timeout: 10_000 });
    const stored = JSON.parse(readFileSync(join(ROOT, ".vibegraph", "plan-scope.json"), "utf-8"));
    expect(stored.lines.map((l: { status: string; via?: string }) => [l.status, l.via])).toEqual([["agreed", "viewer"], ["agreed", "viewer"], ["agreed", "viewer"]]);

    // ── draft + ratify the roadmap ──────────────────────────────────────
    await page.click("[data-roadmap-draft]");
    await expect(panel).toHaveAttribute("data-roadmap-state", "proposed", { timeout: 30_000 });
    await expect(page.locator("[data-roadmap-item]")).toHaveCount(2);
    // the agreed scope reached the roadmap's drafter
    expect(readFileSync(join(ROOT, ".vibegraph", "fake-roadmap-prompt.txt"), "utf-8")).toContain("DONE-WHEN: POST /notes stores a note in sqlite and returns it");
    // 2026-10-26: checked before Approve, zero tokens (src/server/roadmap_check.ts)
    const summary = page.locator("[data-roadmap-check-summary]");
    await expect(summary).toContainText(/Before you approve: (nothing flagged on 2 stages|\d+ warnings? and \d+ notes? on \d of 2 stages)/, { timeout: 10_000 });
    await expect(summary).toContainText("silence is not a pass");
    await page.screenshot({ path: join(SHOT_DIR, "roadmap-proposed.png") });

    await page.click("[data-roadmap-ratify]");
    await expect(panel).toHaveAttribute("data-roadmap-state", "ratified", { timeout: 10_000 });
    await expect.poll(() => existsSync(join(ROOT, ".vibegraph", "build-plan.json")), { timeout: 10_000 }).toBe(true);

    // ── run → gate 1 → REJECT pauses ────────────────────────────────────
    await page.click("[data-run-start]");
    const gate = page.locator("[data-changeset-gate]");
    await expect(gate).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-changeset-badge]")).toContainText(/Builder draft/i);

    await page.click("[data-changeset-reject]");
    await expect(gate).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator("[data-run-note]")).toContainText(/rejected/i, { timeout: 10_000 });
    await expect(page.locator('[data-roadmap-item="note-validation"][data-item-status="pending"]')).toBeVisible();
    expect(existsSync(join(ROOT, "validation.py"))).toBe(false);

    // ── resume → gate 1 again → ACCEPT → the run ADVANCES ITSELF ────────
    await page.click("[data-run-start]");
    await expect(gate).toBeVisible({ timeout: 30_000 });
    await page.click("[data-changeset-accept]");

    await expect.poll(() => existsSync(join(ROOT, "validation.py")), { timeout: 15_000 }).toBe(true);
    // No human "next" click: increment 2 arrives at the gate by itself,
    // and the roadmap already records increment 1 as built.
    await expect(gate).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-changeset-file="db.py"]')).toHaveCount(1);
    await expect(page.locator('[data-roadmap-item="note-validation"][data-item-status="built"]')).toBeVisible();
    await page.screenshot({ path: join(SHOT_DIR, "run-gate2-after-advance.png") });

    // ── ACCEPT increment 2 → complete ───────────────────────────────────
    await page.click("[data-changeset-accept]");
    await expect.poll(() => existsSync(join(ROOT, "app.py")) && existsSync(join(ROOT, "db.py")), { timeout: 15_000 }).toBe(true);
    await expect(page.locator("[data-roadmap-progress]")).toContainText("2/2 built", { timeout: 15_000 });
    await expect(page.locator("[data-run-note]")).toContainText(/complete/i, { timeout: 15_000 });

    // The payoff, again: the ghost architecture is SOLID.
    await page.click('button:has-text("System")');
    await expect(page.locator("[data-system-view]")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-subsystem-node]")).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator("[data-planned-subsystem]")).toHaveCount(0, { timeout: 30_000 });

    await page.screenshot({ path: join(SHOT_DIR, "run-complete-solid.png") });
  });
});
