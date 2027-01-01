// What runs on a schedule (2026-11-03, M-DECLARED.4). A field review on a
// Python research platform: its processes were 12 lines in the user's crontab,
// outside the repository; the map grouped files by how they start and the
// groups proposal had 2 deployment facts. Cron lines (cron_lines.ts) and the
// schedules a project's own files declare (pm2 cron_restart, a CronJob, a
// systemd timer, a workflow's cron) become proposals in the third registry,
// .vibegraph/schedule.json; an agreed one is a process on the map, its log
// a zone write, and a deployment fact. A value in a cron line is never kept.
// Fixture test/fixtures/declared/sched_demo (host/ is a saved observation).
//
//   npm run test:schedules
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { readInfraManifests } from "../src/server/infra_manifests.ts";
import { parseCrontab } from "../src/server/cron_lines.ts";
import { cronJobsHere, proposeFromCron, proposeFromFacts } from "../src/server/schedules.ts";
import { loadRegistry, saveRegistry, withProposals, decideEntry } from "../src/server/stated_registry.ts";
import { dataZonesForProject } from "../src/server/data_zones.ts";
import { evidenceOf } from "../src/server/evidence_check.ts";
import { validateRule, matchesRule } from "../src/shared/arch_rules.ts";
import { observeCron } from "../scripts/cli/host.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/declared/sched_demo");
const HOST = join(FIXTURE, "host");
let env, files, cron;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  files = Object.keys(env.files);
  cron = observeCron({ from: HOST });
});

test("a cron line is taken apart: when, where, under which lock, niceness and log, what it runs; a value is never kept", () => {
  const { jobs, env: vars, pythonpath } = parseCrontab(readFileSync(join(HOST, "crontab.txt"), "utf-8"));
  assert.equal(jobs.length, 3);
  const n = jobs[0];
  assert.deepEqual([n.schedule, n.cd, n.lock, n.nice, n.interpreter, n.script, n.args, n.log], ["0 2 * * 1-5", "/srv/sched", "/tmp/nightly.lock", 10, "python", "jobs/nightly.py", ["--dry-run"], "logs/nightly.log"]);
  assert.deepEqual(n.env, ["OMP_NUM_THREADS"]);
  assert.deepEqual(vars, ["SHELL", "API_KEY", "PYTHONPATH"], "the crontab's variables, by name");
  assert.deepEqual(pythonpath, ["/srv/sched/lib"], "PYTHONPATH's folders are kept: the import resolver needs them");
  assert.ok(!JSON.stringify(cron).includes("not-a-real-key"), "a value is never kept");
  assert.equal(cron.jobs.find((j) => j.source.startsWith("cron.d"))?.module, "jobs.rollup", "a /etc/cron.d file has a user field");
});

test("the schedules a project's own files declare are deployment facts", () => {
  const s = readInfraManifests(FIXTURE).facts.filter((f) => f.kind === "schedule").map((f) => `${f.name} ${f.detail}`).sort();
  assert.deepEqual(s, ["dash cron 0 4 * * *", "nightly.yml cron 0 5 * * *", "report OnCalendar *-*-* 03:00", "rollup cron */30 * * * *"]);
});

test("each schedule is proposed with the project file it runs, matched by the deployed copy's path; one that runs nothing here says so", () => {
  const fromCron = proposeFromCron(FIXTURE, files, cron.jobs);
  const fromFiles = proposeFromFacts(FIXTURE, files, readInfraManifests(FIXTURE).facts);
  const by = Object.fromEntries([...fromCron, ...fromFiles].map((e) => [e.what.schedule, e.what.entry ?? null]));
  assert.deepEqual(by, {
    "0 2 * * 1-5": "jobs/nightly.py", "*/15 9-16 * * 1-5": "ops/feed.sh", "30 6 * * *": null, "0 1 * * 0": "jobs/rollup.py",
    "0 4 * * *": "dashboard/serve.py", "*/30 * * * *": null, "*-*-* 03:00": "jobs/report.py", "0 5 * * *": ".github/workflows/nightly.yml",
  });
  assert.match(fromCron.find((e) => e.what.schedule === "30 6 * * *").why, /no project file is the one it runs/);
  // 2026-11-03: a job that runs no project file is kept only when it works in
  // the project (that one `cd`s into the deployed copy the matched jobs show);
  // the system's own cron.d job is left out
  const { elsewhere } = cronJobsHere(FIXTURE, files, cron.jobs);
  assert.deepEqual(elsewhere.map((j) => j.schedule), ["30 3 * * 0"]);
  assert.ok(!fromCron.some((e) => e.what.schedule === "30 3 * * 0"));
  const logHere = { schedule: "5 * * * *", source: "crontab:9", command: "x", env: [], args: [], script: "/opt/tool.sh", log: "/srv/sched/logs/tool.log" };
  assert.equal(cronJobsHere(FIXTURE, files, [...cron.jobs, logHere]).here.includes(logHere), true, "its log is in the project's deployed copy");
  assert.deepEqual(fromCron.find((e) => e.what.entry === "jobs/nightly.py").cite, ["host:crontab:5"], "a host line is cited as the host's");
  for (const e of [...fromCron, ...fromFiles]) assert.equal(e.status, "proposed");
});

test("agreed, a scheduled job is its own process on the map, its log a zone write, and a deployment fact; a proposal is none of these", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-sched-"));
  try {
    cpSync(FIXTURE, tmp, { recursive: true });
    const proposed = [...proposeFromCron(tmp, files, observeCron({ from: join(tmp, "host") }).jobs), ...proposeFromFacts(tmp, files, readInfraManifests(tmp).facts)];
    const model = () => archModelForEnvelope(env, buildStackIndex(env, tmp), buildCrossingIndex(env), tmp, undefined, { applyStore: false });
    const nightly = (m) => m.nodes.find((n) => (n.entryPoints ?? []).some((e) => e.startsWith("jobs/nightly.py:")));
    saveRegistry(tmp, withProposals(loadRegistry(tmp, "schedule"), proposed));
    assert.ok(!nightly(model()).runtime?.how.includes("scheduled"), "a proposal reaches nothing");
    const before = evidenceOf(tmp, env).deployment;
    saveRegistry(tmp, decideEntry(loadRegistry(tmp, "schedule"), "*", true, { who: "a person", via: "test" }).table);
    const box = nightly(model());
    assert.deepEqual([box.runtime?.how, box.runtime?.schedule], [["scheduled"], ["0 2 * * 1-5"]]);
    assert.ok(box.entryPoints.every((e) => e.startsWith("jobs/nightly.py:")), `a box of its own: ${box.id}`);
    assert.match(box.sublabel, /on 0 2 \* \* 1-5/);
    const feed = model().nodes.find((n) => (n.entryPoints ?? []).some((e) => e.startsWith("ops/feed.sh:")));
    assert.ok(feed.id.startsWith("cluster:process:") || feed.entryPoints.every((e) => e.startsWith("ops/feed.sh:")), `the feed is its own process too: ${feed.id}`);
    assert.ok(!nightly(model()).entryPoints.some((e) => e.startsWith("jobs/adhoc.py")), "a job nothing schedules stays with its family");
    const log = dataZonesForProject(tmp, env).files.find((z) => z.family === "logs/nightly.log");
    assert.deepEqual(log?.writers.map((o) => o.file), ["jobs/nightly.py"]);
    assert.equal(evidenceOf(tmp, env).deployment, before + 4, "the host's four agreed jobs count");
    assert.ok(!readFileSync(join(tmp, ".vibegraph/schedule.json"), "utf-8").includes("not-a-real-key"));
    // a group can hold every scheduled process by rule
    const { rule } = validateRule({ scheduled: true });
    assert.equal(matchesRule(box, rule), true);
    assert.equal(matchesRule(model().nodes.find((n) => (n.entryPoints ?? []).some((e) => e.startsWith("jobs/adhoc.py"))), rule), false);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  for (const sub of ["agree", "reject", "remove"]) assert.equal(personOnlyStep("schedule", [sub]), `schedule ${sub}`);
  assert.equal(personOnlyStep("schedule", ["snapshot"]), null);
});
