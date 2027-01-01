// The Explain view's derived facts (2026-12-08, PLAN-M-EXPLAIN E1, E2). A
// field proposal on FieldMap found its three 15-minute workflows and its six
// schema-bound model calls in no slice. E1: every schedule a committed file
// declares, DERIVED, in words; a cron line a script hands to `crontab` too.
// E2: a model request body found by its shape, with its schema or tool name.
// Fixture test/fixtures/explain/explain_demo.
//
//   npm run test:explain-facts
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { readInfraManifests } from "../src/server/infra_manifests.ts";
import { cronWords } from "../src/shared/cron_words.ts";
import { deriveSchedules, scheduleLine } from "../src/server/derived_schedules.ts";
import { findModelCalls, modelCallLine } from "../src/server/model_calls.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/explain/explain_demo");
let env;
before(() => { env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope; });

test("a cron in words: only what the five fields say; anything unread is null", () => {
  const cases = {
    "7,22,37,52 * * * *": "every 15 minutes, at :07, :22, :37 and :52",
    "*/15 * * * *": "every 15 minutes",
    "0 8 * * *": "daily at 08:00",
    "0 1 * * 0": "Sundays at 01:00",
    "30 6 * * 1-5": "Mondays to Fridays at 06:30",
    "0 */6 * * *": "every 6 hours at :00",
    "5 * * * *": "every hour at :05",
    "0 3 1 * *": "on day 1 of each month at 03:00",
    "@daily": "daily at 00:00",
    "* * * * *": "every minute",
  };
  for (const [expr, words] of Object.entries(cases)) assert.equal(cronWords(expr), words, expr);
  assert.equal(cronWords("0 8 * * *", { utc: true }), "daily at 08:00 (UTC)");
  assert.equal(cronWords("0 8 1 * 1"), null, "day-of-month OR day-of-week is not said in words");
  assert.equal(cronWords("0 8 L * *"), null);
  assert.equal(cronWords("not a cron"), null);
});

test("every schedule a committed file declares is listed DERIVED with its file and line, no person needed", () => {
  const files = Object.keys(env.files);
  const s = deriveSchedules({ root: null, rootAbs: FIXTURE, files, facts: readInfraManifests(FIXTURE).facts, irs: env.files });
  const lines = s.map(scheduleLine);
  const sync = s.find((x) => x.cite.startsWith(".github/workflows/sync.yml"));
  assert.ok(sync, lines.join("\n"));
  assert.equal(sync.kind, "DERIVED");
  assert.equal(sync.words, "every 15 minutes, at :07, :22, :37 and :52 (UTC)", "a workflow's clock is UTC");
  assert.equal(sync.entry, ".github/workflows/sync.yml", "a workflow runs itself");
  assert.equal(s.find((x) => x.cite.startsWith(".github/workflows/heartbeat.yml"))?.words, "Sundays at 01:00 (UTC)");
});

test("a cron line a project script hands to crontab is read from the bash IR, said as installed by that script", () => {
  const files = Object.keys(env.files);
  const s = deriveSchedules({ root: null, rootAbs: FIXTURE, files, facts: readInfraManifests(FIXTURE).facts, irs: env.files });
  const installed = s.filter((x) => x.source === "script");
  assert.equal(installed.length, 1, s.map(scheduleLine).join("\n"));
  assert.equal(installed[0].schedule, "0 8 * * *");
  assert.equal(installed[0].words, "daily at 08:00", "the host's clock: no (UTC)");
  assert.match(installed[0].cite, /^deploy\/setup\.sh:\d+$/);
  // the words are the vocabulary's (schedule-source:script), the script named beside them
  assert.match(scheduleLine(installed[0]), /a cron line a script installs \(deploy\/setup\.sh\)/);
  assert.ok(!s.some((x) => x.cite.startsWith("deploy/sync.sh")), "a script that does not run crontab installs nothing");
});

test("a model request body is found by its shape, through an injected sender, in Python and JS", () => {
  const calls = findModelCalls(env.files);
  const by = Object.fromEntries(calls.map((c) => [c.file, c]));
  assert.equal(calls.length, 3, calls.map(modelCallLine).join("\n"));
  assert.deepEqual([by["app/classify.py"].binding, by["app/classify.py"].name], ["json-schema", "verdict"]);
  assert.deepEqual([by["app/classify.py"].sentBy?.call, by["app/classify.py"].readAt?.what], ["post", "json.loads"]);
  assert.deepEqual([by["app/review.py"].binding, by["app/review.py"].name, by["app/review.py"].nameFrom],
    ["forced-tool", "record_verdict", "the constant TOOL_NAME"], "a module constant names the tool");
  assert.deepEqual([by["web/worker.js"].binding, by["web/worker.js"].name, by["web/worker.js"].sentBy?.call, by["web/worker.js"].host],
    ["forced-tool", "set_map_filters", "fetch", "api.openai.com"]);
  assert.equal(by["app/classify.py"].host, null, "no model host is written in classify.py: none is claimed");
});

test("GitHub Actions is a place of its own on the map, its box saying which workflows run on a schedule", () => {
  const model = archModelForEnvelope(env, buildStackIndex(env, FIXTURE), buildCrossingIndex(env), FIXTURE, undefined, { applyStore: false });
  const ci = model.nodes.filter((n) => n.family === "ci");
  assert.equal(ci.length, 1, model.nodes.map((n) => `${n.id} ${n.label}`).join("\n"));
  assert.equal(ci[0].label, "GitHub Actions");
  assert.equal(ci[0].sublabel, "2 workflows · 2 on a schedule");
  assert.ok((ci[0].entryPoints ?? []).every((e) => e.startsWith(".github/workflows/")));
  const scripts = model.nodes.find((n) => n.family === "scripts");
  assert.ok(scripts && !(scripts.entryPoints ?? []).some((e) => e.startsWith(".github/")), "the deploy scripts keep their own box");
});

test("the parser keeps a structured literal in a function and leaves a flat one alone", () => {
  const nodes = env.files["app/classify.py"].nodes;
  const body = nodes.find((n) => n.type === "assignment" && n.name === "body");
  assert.ok(body.literal?.fields?.response_format, "the request body's structure is in the IR");
  const answer = nodes.find((n) => n.type === "assignment" && n.name === "answer");
  assert.equal(answer.literal, undefined, "a call's result is no literal");
});
