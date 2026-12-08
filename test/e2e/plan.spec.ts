/**
 * THE PLAN in the app (2026-09-30): the Plan panel lists the hypothetical
 * project with each item's status and plan-vs-code verdict; a person agrees
 * (the file on disk changes, recorded as theirs); a realised planned thread
 * opens the real one; and the architecture map draws the plan as dashed
 * ghosts — alone (Plan) or over the real map, only what the code lacks
 * (Overlay).
 *
 *   npm run test:e2e-plan
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ON = FIXTURE.includes("plan_demo");
const VG = join(process.cwd(), FIXTURE, ".vibegraph");
const PLAN = join(VG, "plan.json");
const REVIEW = join("reviews", "plan");

test.describe("the hypothetical plan", () => {
  test.skip(!ON, "Requires VG_FIXTURE=test/fixtures/plan/plan_demo");
  let original = "";
  let hadIgnore = false;
  test.beforeAll(() => {
    original = readFileSync(PLAN, "utf-8");
    hadIgnore = existsSync(join(VG, ".gitignore"));
    mkdirSync(REVIEW, { recursive: true });
  });
  test.afterAll(() => {
    writeFileSync(PLAN, original);
    rmSync(join(VG, "constraints.json"), { force: true });
    if (!hadIgnore) rmSync(join(VG, ".gitignore"), { force: true });
  });

  async function boot(page: Page) {
    await page.setViewportSize({ width: 1500, height: 940 });
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 20_000 });
    const banner = page.locator("[data-key-banner]");
    if (await banner.count()) await banner.locator("button").click();
  }

  /** The type of every message the page hears, in order (2026-10-26: a decision sends a patch). */
  function hear(page: Page): string[] {
    const heard: string[] = [];
    page.on("websocket", (ws) => ws.on("framereceived", (f) => {
      const m = /^\{"type":"([\w-]+)"/.exec(typeof f.payload === "string" ? f.payload : f.payload.toString("utf-8"));
      if (m) heard.push(m[1]);
    }));
    return heard;
  }

  test("the panel: statuses and verdicts, a person agrees, a realised thread opens", async ({ page }) => {
    const heard = hear(page);
    await boot(page);
    await page.click("[data-plan-toggle]");
    const panel = page.locator("[data-plan-panel]");
    await expect(panel).toBeVisible();
    await expect(panel.locator("[data-plan-banner]")).toContainText("a plan, not the code");
    await expect(panel.locator("[data-plan-objective]")).toContainText("wear forecast within a minute");
    await expect(panel.locator("[data-plan-counts]")).toContainText("1 violated", { timeout: 15_000 });

    const dash = panel.locator('[data-plan-item="processes:dashboard"]');
    await expect(dash).toHaveAttribute("data-plan-status", "proposed");
    await expect(dash).toHaveAttribute("data-plan-verdict", "not-built");
    // 2026-12-04 (plan feedback 1): the code using a DIFFERENT db tool (sqlite3)
    // is not postgres built; it reads not-built, naming sqlite3 in its detail
    await expect(panel.locator('[data-plan-item="stack:postgres"]')).toHaveAttribute("data-plan-verdict", "not-built");
    await expect(panel.locator('[data-plan-item="policies:p1"]')).toHaveAttribute("data-plan-verdict", "violated");
    // 2026-10-05 — the primary chain is a `steps` bullet of chips now: a
    // function per step, and `b1:insert` (a boundary it crosses) its own kind.
    const steps = panel.locator('[data-plan-item="threads:POST /readings"] [data-item-bullet="steps"]');
    await expect(steps.locator('[data-chip="function"]')).toHaveText(["validate", "insert_reading"]);
    await expect(steps.locator('[data-chip="external"]')).toHaveText("b1:insert");
    await page.screenshot({ path: join(REVIEW, "1-panel.png") });

    const before = heard.length;
    await dash.locator("[data-plan-agree]").click();
    await expect(dash).toHaveAttribute("data-plan-status", "agreed");
    const onDisk = JSON.parse(readFileSync(PLAN, "utf-8"));
    expect(onDisk.processes.find((p: { id: string }) => p.id === "dashboard").status).toBe("agreed");
    expect(onDisk.revision).toBe(4);
    expect(onDisk.changelog.at(-1)).toMatchObject({ rev: 4, by: "human", change: "agree processes dashboard" });
    // 2026-10-26 (field use: 83 to 154 s per Agree on a large project): a
    // decision moves what the project states, so the page hears a patch, never
    // every file's IR again (the store watcher's echo included)
    await expect.poll(() => heard.slice(before).includes("project-patch")).toBe(true);
    await page.waitForTimeout(1500);
    expect(heard.slice(before)).not.toContain("project-update");

    await panel.locator('[data-plan-item="threads:POST /readings"] [data-plan-open-thread]').click();
    await expect(page.locator("[data-thread-view]")).toHaveAttribute("data-seed-id", /post_readings/, { timeout: 10_000 });
  });

  test("software specs in the panel: a draft is ratified (quotes re-checked), then put into the plan", async ({ page }) => {
    // A small DRAFT spec for the fixture's database, with the text it quotes.
    const dir = join(VG, "software");
    mkdirSync(join(dir, "sources"), { recursive: true });
    const source = "SQLite is a self-contained, serverless SQL database engine.\nCall commit() after a write or the change is lost when the connection closes.\n";
    const { createHash } = await import("node:crypto");
    writeFileSync(join(dir, "sources", "sqlite3-doc.txt"), source);
    writeFileSync(join(dir, "sqlite3.json"), JSON.stringify({
      version: "1", tool: "sqlite3", role: "db", definition: "A self-contained, serverless SQL database engine.",
      definitionCite: "SQLite is a self-contained, serverless SQL database engine",
      identity: { packages: ["sqlite3"], calls: ["commit"] },
      operations: [{ name: "commit", does: "write", on: "transaction", cite: "Call commit() after a write" }],
      states: [], permissions: [],
      rules: [{ id: "s1", text: "Commit after a write", why: "the change is lost when the connection closes", cite: "or the change is lost when the connection closes", check: null }],
      sources: [{ ref: "sqlite-docs.txt", sha256: createHash("sha256").update(source).digest("hex"), fetched: "2026-09-30T00:00:00.000Z", saved: "sources/sqlite3-doc.txt" }],
      status: "draft", gate: { dropped: [], inferred: [] },
    }, null, 2));
    try {
      await boot(page);
      await page.click("[data-plan-toggle]");
      const spec = page.locator('[data-software-spec="sqlite3"]');
      await expect(spec).toHaveAttribute("data-software-status", "draft", { timeout: 10_000 });
      await expect(spec.locator("[data-software-plan]")).toHaveCount(0, { timeout: 1_000 });
      await spec.locator("[data-software-ratify]").click();
      await expect(spec).toHaveAttribute("data-software-status", "ratified");
      await spec.locator("[data-software-plan]").click();
      await expect(page.locator("[data-plan-panel]")).toContainText("Commit after a write", { timeout: 10_000 });
      const plan = JSON.parse(readFileSync(PLAN, "utf-8"));
      const rule = plan.policies.find((p: { source?: string }) => p.source === "sqlite3 s1");
      expect(rule).toMatchObject({ status: "proposed", groundedIn: "or the change is lost when the connection closes" });
      await page.mouse.move(2, 2);
      await page.screenshot({ path: join(REVIEW, "4-software.png") });
    } finally {
      rmSync(dir, { recursive: true, force: true });
      writeFileSync(PLAN, original);
    }
  });

  test("the map: the plan as dashed ghosts, alone and over the real map", async ({ page }) => {
    await boot(page);
    const system = page.locator('[data-toolbar-group="views"]').getByRole("button", { name: "System", exact: true });
    for (let i = 0; i < 8 && !(await page.locator("[data-system-view]").count()); i++) {
      if (i === 0 || (await system.getAttribute("data-active")) !== "true") await system.click();
      await page.waitForTimeout(3000);
    }
    await expect(page.locator("[data-system-view]")).toBeVisible();
    if ((await page.locator("[data-system-view]").getAttribute("data-system-mode")) !== "map") await page.locator("[data-system-arch-toggle]").click();
    const toggle = page.locator("[data-plan-view-toggle]");
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-arch-source="planned"]')).toHaveCount(0);
    // 2026-10-05 — the legend sits UNDER the Real / Plan / Overlay switch and,
    // opened, never covers it.
    await page.locator("[data-arch-legend-toggle]").click();
    await expect(page.locator('[data-arch-legend][data-open="true"]')).toBeVisible();
    const tb = (await toggle.boundingBox())!, lb = (await page.locator("[data-arch-legend]").boundingBox())!;
    expect(lb.y).toBeGreaterThanOrEqual(tb.y + tb.height);
    await page.locator("[data-arch-legend-toggle]").click();
    // …and the switch sits BELOW the lens bar, clear of the proposal bar beside it.
    const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
      a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    for (const width of [1600, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      const t = (await toggle.boundingBox())!;
      expect(apart(t, (await page.locator("[data-arch-lens-bar]").boundingBox())!), `switch vs lens bar at ${width}`).toBe(true);
      expect(apart(t, (await page.locator("[data-arch-proposal-bar]").boundingBox())!), `switch vs proposal bar at ${width}`).toBe(true);
    }
    await page.setViewportSize({ width: 1600, height: 900 });
    // A selected card's inspector opens below the switch, not over it.
    await page.locator("[data-arch-id]").first().click({ force: true });
    const insp = page.locator("[data-arch-inspector]");
    await expect(insp).toBeVisible();
    const t2 = (await toggle.boundingBox())!;
    expect((await insp.boundingBox())!.y).toBeGreaterThanOrEqual(t2.y + t2.height);
    await page.locator("[data-arch-inspector-close]").click();
    // the Overview lens at the docs' size: there the Real map's pan, carried
    // into the plan alone, cut its tool column off the right edge
    await page.setViewportSize({ width: 1500, height: 940 });
    await page.locator('[data-arch-lens="overview"]').click();
    await page.waitForTimeout(800);

    await toggle.locator('[data-plan-view="plan"]').click();
    // 3 processes + 4 tools; every one a dashed ghost.
    await expect(page.locator('[data-arch-source="planned"]')).toHaveCount(7, { timeout: 10_000 });
    await expect(page.locator('[data-arch-source="derived"]')).toHaveCount(0);
    await expect(page.locator('[data-arch-id="plan:dashboard"]')).toBeVisible();
    // 2026-10-21: the plan alone is drawn in its own coordinates, so the
    // switch must not carry the Real map's pan into it (the cards landed off
    // the right edge, half cut)
    for (const card of await page.locator('[data-arch-source="planned"]').all()) await expect(card).toBeInViewport({ ratio: 0.99 }); // sub-pixel
    await page.mouse.move(2, 2);
    await page.screenshot({ path: join(REVIEW, "2-map-plan.png") });

    await toggle.locator('[data-plan-view="overlay"]').click();
    // What the code does not have yet: dashboard (not built), postgres
    // (drifted), redis (not built). The realised api, forecaster and sqlite3
    // are their real boxes, chipped "planned ✓". flask is realised too, but
    // the real map draws no box for a web framework, so it is its own card,
    // chipped "planned ✓" (2026-10-01: it used to be drawn NOWHERE).
    await expect(page.locator('[data-arch-source="planned"]')).toHaveCount(4, { timeout: 10_000 });
    await expect(page.locator('[data-arch-id="plan:tool:flask"] [data-arch-plan-chip="planned"]')).toHaveText("planned ✓");
    await expect(page.locator('[data-arch-id="plan:api"]')).toHaveCount(0);
    expect(await page.locator('[data-arch-source="derived"]').count()).toBeGreaterThan(0);
    await page.mouse.move(2, 2);
    await page.screenshot({ path: join(REVIEW, "3-map-overlay.png") });

    await toggle.locator('[data-plan-view="real"]').click();
    await expect(page.locator('[data-arch-source="planned"]')).toHaveCount(0);
  });

  // 2026-10-26 (field use: a drafted plan arrives as dozens of proposals)
  test("Agree all: asked once, every proposal agreed in one revision", async ({ page }) => {
    writeFileSync(PLAN, original);
    try {
      await boot(page);
      await page.click("[data-plan-toggle]");
      const panel = page.locator("[data-plan-panel]");
      await expect(panel.locator('[data-plan-item="processes:dashboard"]')).toHaveAttribute("data-plan-status", "proposed");
      const proposed = await panel.locator('[data-plan-status="proposed"]').count();
      expect(proposed).toBeGreaterThan(1);
      await expect(panel.locator("[data-plan-agree-all]")).toContainText(`Agree all ${proposed}`);
      await panel.locator("[data-plan-agree-all]").click();
      await expect(panel.locator("[data-plan-agree-all-confirm]")).toContainText(`all ${proposed} proposals`);
      await panel.locator("[data-plan-agree-all-yes]").click();
      await expect(panel.locator('[data-plan-status="proposed"]')).toHaveCount(0);
      const onDisk = JSON.parse(readFileSync(PLAN, "utf-8"));
      expect(onDisk.revision).toBe(JSON.parse(original).revision + 1);
      expect(onDisk.changelog.filter((c: { rev: number }) => c.rev === onDisk.revision)).toHaveLength(proposed);
    } finally {
      writeFileSync(PLAN, original);
    }
  });

  // 2026-12-08 (autonomous mode, once turned on): what the agent agreed waits on
  // nobody, says whose it was, and a person may still reject it
  test("agreed by the agent: labelled, and Reject drops it or brings the person's version back", async ({ page }) => {
    const plan = JSON.parse(original);
    plan.processes = plan.processes.map((p: { id: string }) =>
      p.id === "dashboard" ? { ...p, status: "agreed", agreedBy: "agent" }
      : p.id === "forecaster" ? { ...p, label: "Forecast service", status: "agreed", agreedBy: "agent", agreedAs: { ...p } }
      : p);
    writeFileSync(PLAN, JSON.stringify(plan, null, 2) + "\n");
    try {
      await boot(page);
      await page.click("[data-plan-toggle]");
      const panel = page.locator("[data-plan-panel]");
      const dash = panel.locator('[data-plan-item="processes:dashboard"]');
      const fore = panel.locator('[data-plan-item="processes:forecaster"]');
      await expect(dash.locator('[data-plan-agreed-by="agent"]')).toContainText("agreed by the agent", { timeout: 10_000 });
      await expect(fore.locator('[data-plan-agreed-by="agent"]')).toBeVisible();
      await expect(panel.locator('[data-plan-item="processes:api"] [data-plan-agreed-by]')).toHaveCount(0);
      // never counted as waiting: Agree all offers only the real proposals
      await expect(dash).toHaveAttribute("data-plan-status", "agreed");
      const waiting = await panel.locator('[data-plan-status="proposed"]').count();
      await expect(panel.locator("[data-plan-agree-all]")).toContainText(`Agree all ${waiting}`);

      await dash.locator("[data-plan-reject]").click();
      await expect.poll(() => JSON.parse(readFileSync(PLAN, "utf-8")).processes.find((p: { id: string }) => p.id === "dashboard").status).toBe("dropped");
      await fore.locator("[data-plan-reject]").click();
      await expect.poll(() => JSON.parse(readFileSync(PLAN, "utf-8")).processes.find((p: { id: string }) => p.id === "forecaster").label).toBe("Forecaster");
      const onDisk = JSON.parse(readFileSync(PLAN, "utf-8"));
      const f = onDisk.processes.find((p: { id: string }) => p.id === "forecaster");
      expect(f).toMatchObject({ status: "agreed" });
      expect(f.agreedBy).toBeUndefined();
      expect(f.agreedAs).toBeUndefined();
      await expect(fore.locator("[data-plan-agreed-by]")).toHaveCount(0);
    } finally {
      writeFileSync(PLAN, original);
    }
  });

  // 2026-10-27 (src/server/plan_grounding.ts): a drafted item's quote, read again from its source
  test("an item whose quote has left its document says so", async ({ page }) => {
    const readme = join(process.cwd(), FIXTURE, "README.md");
    const quote = "operators see every pump on one page";
    const plan = JSON.parse(original);
    plan.processes = plan.processes.map((p: { id: string }) => (p.id === "dashboard" ? { ...p, groundedIn: quote, groundedBy: ["doc:README.md"] } : p));
    writeFileSync(PLAN, JSON.stringify(plan, null, 2) + "\n");
    writeFileSync(readme, `# Pumps\n\nWith the dashboard, ${quote}.\n`);
    try {
      await boot(page);
      await page.click("[data-plan-toggle]");
      const item = page.locator('[data-plan-panel] [data-plan-item="processes:dashboard"]');
      await expect(item).toBeVisible();
      await expect(item.locator("[data-plan-stale-quote]")).toHaveCount(0);
      writeFileSync(readme, "# Pumps\n\nThe dashboard is for later.\n");
      await boot(page);
      await page.click("[data-plan-toggle]");
      const pill = page.locator('[data-plan-panel] [data-plan-item="processes:dashboard"] [data-plan-stale-quote="moved"]');
      await expect(pill).toHaveText("quote moved", { timeout: 15_000 });
      await expect(pill).toHaveAttribute("title", /no longer in .*README\.md/);
    } finally {
      writeFileSync(PLAN, original);
      rmSync(readme, { force: true });
    }
  });
});
