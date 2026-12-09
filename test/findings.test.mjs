// One finding format, read first (2026-10-23, src/shared/findings.ts, from a
// field review: the hook ranked by name and fitted contracts to a length
// limit, so a risk could lose to a description). Pinned: each producer's
// result in one record; a hooked prompt gets the routed thread's open
// findings before its contract, once; a contract never loses its untrusted-
// input section to the inline limit.
//
//   npm run test:findings
import { actAsPerson } from "./helpers/person.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { projectFindings, runFindings } from "../scripts/findings.mjs";
import { findingsOn } from "../src/shared/findings.ts";
import { fitContract } from "../scripts/cli/contract_fit.mjs";
import { runHook } from "../scripts/cli/hooks.mjs";
actAsPerson();

const cache = mkdtempSync(join(tmpdir(), "vg-findings-cache-"));
process.env.VG_CACHE_DIR = cache;
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("each producer's result is one record: dataflow, exposure, untested", () => {
  const sinks = projectFindings(buildPolyglotEnvelope("test/fixtures/trust/sinks_demo", { skipSystem: true }).envelope, "test/fixtures/trust/sinks_demo");
  const egress = sinks.find((f) => f.id === "dataflow:tools/web.ts:10:egress-url");
  assert.ok(egress, sinks.map((f) => f.id).join("\n"));
  assert.equal(egress.severity, "high");
  assert.match(egress.title, /a language model's input reaches an outbound request's URL/);
  const root = "test/fixtures/trust/exposure_demo";
  const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  const exp = projectFindings(env, root);
  const mcp = exp.find((f) => f.id === "exposure:mcp/http.ts:21");
  assert.equal(mcp.producer, "exposure");
  assert.match(mcp.suggestedRule, /passes an authentication guard/);
  assert.ok(mcp.subject.threads.length, "on the threads through its file");
  assert.ok(exp.some((f) => f.producer === "untested" && f.severity === "info"));
  assert.deepEqual(findingsOn(exp, new Set(mcp.subject.threads)).map((f) => f.id)[0], "exposure:mcp/http.ts:21", "worst first");
  assert.equal(runFindings([root]).exitCode, 1);
});

test("a hooked prompt gets the thread's open findings before its contract, once", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-findings-hook-"));
  try {
    const root = join(tmp, "p");
    cpSync("test/fixtures/trust/exposure_demo", root, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "b"], { cwd: root });
    const hook = (event, input) => runHook(event, input, { absRoot: root, pipeline: {} });
    const text = (r) => r?.json?.hookSpecificOutput?.additionalContext ?? "";
    const first = text(hook("prompt", { session_id: "s", prompt: "add a /admin/metrics route to mcp/http.ts next to the existing one" }));
    assert.match(first, /## Open findings on the code this prompt is about/);
    // 2026-10-29: a server is named as the map names its box, its framework after it
    assert.match(first, /\[HIGH\] http \(mcp\) \(the express server\) is exposed beyond loopback/);
    const at = first.indexOf("## Open findings"), contract = first.indexOf("### Thread");
    assert.ok(contract < 0 || at < contract, "findings come before the contract");
    const again = text(hook("prompt", { session_id: "s", prompt: "and rename the existing route in mcp/http.ts" }));
    assert.doesNotMatch(again, /exposed beyond loopback/, "once per session");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("the inline limit never cuts a contract's untrusted-input section", () => {
  const contract = [
    "Thread x (entry point x) — seed",
    `Leaves the project through:\n${Array.from({ length: 40 }, (_, i) => `- boundary ${i} with a long description of what it does`).join("\n")}`,
    "Untrusted input reaches (name-based data flow — a place to look):\n- [UNGUARDED] reaches a shell command: `exec(x)` (a.ts:3) from request parameter `req`",
    "Where static knowledge ends: nothing more",
  ].join("\n\n");
  const fitted = fitContract(contract, 900);
  assert.ok(fitted, "fits once the boundary list is held back");
  assert.match(fitted.text, /\[UNGUARDED\] reaches a shell command/);
});
