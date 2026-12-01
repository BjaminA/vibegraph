/**
 * The Agent Manager's default path (2026-09-29): one Claude Code session with
 * the VibeGraph hooks, launched from the panel. Driven by a stub Claude
 * (test/fixtures/hooked_run/fake_claude_hooked.mjs) that runs the hook
 * commands it is handed through --settings, as Claude Code does:
 *
 *   1. a task that breaks the stated rule: the injected post-edit hook
 *      blocks, the server-collected evidence names the newly violated rule
 *      and the changed file, and Reject restores the snapshot byte for byte;
 *   2. a clean task: no rule newly violated, and Accept keeps the change;
 *   3. the legacy orchestrated form is one toggle away, untouched;
 *   4. (2026-10-16) the run is a CONVERSATION: the panel says what Claude will
 *      be told, the framing and the denied tools reach the session, a
 *      `QUESTION:` becomes a card, the person's answer goes to the SAME
 *      session, and Finish collects the evidence.
 *
 *   npm run test:e2e-hooked-run
 */
import { test, expect } from "@playwright/test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURE = process.env.VG_FIXTURE ?? "";
const ROOT = join(process.cwd(), FIXTURE);
const APP = join(ROOT, "app.py");
let original = "";

test.describe("hooked run", () => {
  test.skip(!FIXTURE.includes("hooked_run/hooked_demo"), "Requires VG_FIXTURE=test/fixtures/hooked_run/hooked_demo");
  test.beforeAll(() => { original = readFileSync(APP, "utf-8"); });
  test.afterAll(() => {
    writeFileSync(APP, original);
    for (const p of ["hooked-run.json", "hooked-runs", "fake-claude-args.json", "work-snapshots"]) rmSync(join(ROOT, ".vibegraph", p), { recursive: true, force: true });
  });

  async function openAgents(page) {
    await page.goto("/");
    await page.waitForSelector("[data-thread-index]", { timeout: 30_000 });
    await page.click("[data-work-run-toggle]");
    await expect(page.locator("[data-agent-engine='hooked']")).toHaveAttribute("data-active", "true");
  }

  async function run(page, task: string) {
    await page.locator("[data-work-run-task]").fill(task);
    await page.click("[data-hooked-start]");
    // a turn ends and the session waits for the person; Finish collects the evidence
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "waiting", { timeout: 60_000 });
    await page.click("[data-hooked-finish]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "awaiting-review", { timeout: 60_000 });
  }

  test("a run that breaks a stated rule is blocked, named, and undone by Reject", async ({ page }) => {
    await openAgents(page);
    await run(page, "add a wipe() to app.py that calls store.purge");

    const args = JSON.parse(readFileSync(join(ROOT, ".vibegraph", "fake-claude-args.json"), "utf-8"));
    expect(args.argv).toContain("--dangerously-skip-permissions");
    expect(Object.keys(args.settings.hooks).sort()).toEqual(["PostToolUse", "SessionStart", "Stop", "UserPromptSubmit"]);
    expect(args.settings.hooks.PostToolUse[0].matcher).toBe("Write|Edit|MultiEdit|NotebookEdit|Bash");

    await expect(page.locator("[data-hooked-event='blocked']")).toContainText("(c1)");
    // 2026-10-26: the hook's own record of the edit, merged into the timeline by session
    await expect(page.locator("[data-hooked-event='vg'][data-hooked-vg='edit'][data-hooked-verdict='blocked']")).toContainText("c1 newly violated, so the edit was stopped");
    await expect(page.locator("[data-hooked-event='vg'][data-hooked-vg='gate']").last()).toContainText("1 stated rule newly violated");
    await expect(page.locator("[data-hooked-introduced]")).toContainText("c1");
    await expect(page.locator("[data-hooked-change='app.py']")).toContainText("modified");
    await expect(page.locator("[data-hooked-self-report]")).toContainText("Added wipe() to app.py.");
    expect(readFileSync(APP, "utf-8")).toContain("def wipe()");

    await page.click("[data-hooked-reject]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "rejected", { timeout: 30_000 });
    expect(readFileSync(APP, "utf-8")).toBe(original);
  });

  test("a clean run keeps every rule, and Accept keeps the change", async ({ page }) => {
    await openAgents(page);
    await run(page, "clarify the create() docstring in app.py");
    await expect(page.locator("[data-hooked-rules-clean]")).toContainText("no stated rule newly violated");
    await expect(page.locator("[data-hooked-event='blocked']")).toHaveCount(0);
    // 2026-10-26 (field use: tool calls folded into one row, a run that seemed hung):
    // one line per step, Claude's own description of a command, its result,
    // VibeGraph's steps between them; the end as chips, each verified or claimed
    const tl = page.locator("[data-hooked-events]");
    await expect(tl.locator("[data-hooked-event='text']").first()).toContainText("Reading app.py before changing the docstring.");
    await expect(tl.locator("[data-hooked-event='tool'][data-hooked-tool='Edit']")).toContainText("Edited app.py");
    await expect(tl.locator("[data-hooked-event='tool'][data-hooked-tool='Bash']")).toContainText("Run the record tests");
    await expect(tl.locator("[data-hooked-event='tool'][data-hooked-tool='Bash']")).toContainText("3 passed");
    await expect(tl.locator("[data-hooked-event='vg'][data-hooked-vg='snapshot']")).toContainText("snapshot taken");
    await expect(tl.locator("[data-hooked-event='vg'][data-hooked-vg='edit'][data-hooked-verdict='pass']").first()).toContainText(/after the edit of app\.py: none of the \d+ stated rules? newly broken/);
    await expect(tl.locator("[data-hooked-event='vg'][data-hooked-vg='gate']").last()).toContainText("ready for your review: 1 file changed");
    await expect(page.locator("[data-hooked-file='app.py']")).toHaveAttribute("data-hooked-claim", "verified");
    await expect(page.locator("[data-hooked-gate='tests']")).toHaveAttribute("data-hooked-claim", "claimed");
    await expect(page.locator("[data-hooked-gate='store.py unchanged']")).toHaveAttribute("data-hooked-claim", "verified");
    await expect(page.locator("[data-hooked-gate='stated rules']")).toHaveAttribute("data-hooked-claim", "verified");
    await expect(page.locator("[data-hooked-choice]")).toContainText("Kept the docstring to one sentence.");
    await expect(page.locator("[data-hooked-not-done]")).toContainText("the store's own docstrings");
    await expect(tl.locator("[data-hooked-event='text']").last()).not.toContainText('"files"');
    await page.click("[data-hooked-level-pick='detailed']");
    await expect(tl.locator("[data-hooked-detail]").first()).toBeVisible();
    await page.click("[data-hooked-level-pick='raw']");
    await expect(tl.locator("[data-hooked-raw]").first()).toContainText('"kind"');
    await page.click("[data-hooked-level-pick='compact']");
    await page.click("[data-hooked-accept]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "accepted", { timeout: 30_000 });
    expect(readFileSync(APP, "utf-8")).toContain("Create one record and return what was stored.");
    // The form is back for the next task; the legacy engine is one toggle away.
    await expect(page.locator("[data-hooked-start]")).toBeVisible();
    await page.click("[data-agent-engine='orchestrated']");
    await expect(page.locator("[data-work-run-start]")).toBeVisible();
  });

  test("a conversation: Claude asks, the person answers in the same session, then finishes for review", async ({ page }) => {
    await openAgents(page);
    const before = readFileSync(APP, "utf-8"); // the previous test accepted its change
    await expect(page.locator("[data-hooked-knows]")).toContainText("Stated rules");
    await page.locator("[data-work-run-task]").fill("ask: clarify the create() docstring in app.py");
    await page.click("[data-hooked-start]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "waiting", { timeout: 60_000 });
    const args = JSON.parse(readFileSync(join(ROOT, ".vibegraph", "fake-claude-args.json"), "utf-8")).argv as string[];
    expect(args).toContain("--input-format");
    expect(args[args.indexOf("--append-system-prompt") + 1]).toContain("QUESTION:");
    expect(args[args.indexOf("--disallowedTools") + 1]).toContain("mcp__vibegraph__vibegraph_propose_architecture");
    await expect(page.locator("[data-hooked-event='question']")).toContainText("duplicate id");
    await expect(page.locator("[data-hooked-reply]")).toHaveAttribute("placeholder", /Answer Claude's question/);
    await page.locator("[data-hooked-reply]").fill("Yes: say it raises KeyError.");
    await page.click("[data-hooked-send]");
    await expect(page.locator("[data-hooked-event='you']").last()).toContainText("raises KeyError");
    await expect(page.locator("[data-hooked-event='text']").last()).toContainText("Understood: Yes: say it raises KeyError.", { timeout: 30_000 });
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "waiting");
    await expect(page.locator("[data-hooked-status]")).toContainText("2 messages");
    await page.click("[data-hooked-finish]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "awaiting-review", { timeout: 60_000 });
    await expect(page.locator("[data-hooked-change='app.py']")).toContainText("modified");
    expect(readFileSync(APP, "utf-8")).toContain("# answered: Yes: say it raises KeyError.");
    await page.click("[data-hooked-reject]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "rejected", { timeout: 30_000 });
    expect(readFileSync(APP, "utf-8")).toBe(before);
  });

  // 2026-10-26 (field use: a stage's run was gone once the next began)
  test("earlier runs stay: listed newest first, each opens read-only, and the view survives a reload", async ({ page }) => {
    await openAgents(page);
    const recent = page.locator("[data-hooked-recent]");
    await expect(recent).toBeVisible({ timeout: 15_000 });
    await recent.locator("summary").click();
    await expect(recent.locator("[data-hooked-recent-item]")).toHaveCount(2);
    await recent.locator("[data-hooked-recent-item]").last().click();
    const viewing = page.locator("[data-hooked-viewing]");
    await expect(viewing).toBeVisible();
    await expect(viewing.locator("[data-hooked-event='vg'][data-hooked-vg='edit'][data-hooked-verdict='blocked']")).toContainText("c1 newly violated");
    await page.click("[data-hooked-back]");
    await expect(viewing).toHaveCount(0);
    // the current run is held outside the view: a reload shows it at once
    await page.reload();
    await page.waitForSelector("[data-thread-index]", { timeout: 30_000 });
    await page.click("[data-work-run-toggle]");
    await expect(page.locator("[data-hooked-status]")).toHaveAttribute("data-hooked-status", "rejected", { timeout: 10_000 });
  });
});
