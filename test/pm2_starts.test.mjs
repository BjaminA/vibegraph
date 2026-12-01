// What a command starts is source, and a pm2 file is one under any name
// (2026-11-04, a field review: a second ecosystem file, started by the deploy's
// `pm2 start ecosystem.<name>.config.js`, was read by nothing, and the
// scheduled process it defines was missing from the architecture).
// Fixture test/fixtures/deploy/pm2_starts_demo.
//
//   npm run test:pm2-starts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPm2EcosystemName, startsIn } from "../src/server/run_starts.ts";
import { walkSources } from "../src/server/source_walk.ts";
import { readInfraManifests } from "../src/server/infra_manifests.ts";
import { readEnvDeclarations } from "../src/server/env_declarations.ts";

const ROOT = "test/fixtures/deploy/pm2_starts_demo";

test("one definition of a pm2 ecosystem file, loosened to the names a project uses beside the default", () => {
  for (const name of ["ecosystem.config.js", "ecosystem.config.cjs", "ecosystem.config.json", "ecosystem.jobs.config.js", "ecosystem.staging.config.cjs"]) {
    assert.ok(isPm2EcosystemName(name), name);
  }
  for (const name of ["ecosystemnope.js", "ecosystem.js", "my.ecosystem.config.js"]) assert.ok(!isPm2EcosystemName(name), name);
});

test("a start a deploy makes after a cd resolves by the path's tail, and carries its line", () => {
  const pool = new Set(["web/ecosystem.config.js", "web/ecosystem.jobs.config.js", "ops/process.json", "ops/worker.js"]);
  const starts = startsIn([
    { rel: ".github/workflows/deploy.yml", text: "      script: |\n        cd /srv/app/web\n        pm2 start ecosystem.jobs.config.js --only jobs-watch\n", fromDir: "" },
    { rel: "deploy/redeploy.sh", text: "cd /srv/app/ops\npm2 startOrReload process.json\nnode -e \"console.log(1)\"\n" },
  ], pool);
  assert.deepEqual(starts.map((s) => [s.target, s.by, s.line, s.command]), [
    ["web/ecosystem.jobs.config.js", ".github/workflows/deploy.yml", 3, "pm2 start ecosystem.jobs.config.js"],
    ["ops/process.json", "deploy/redeploy.sh", 2, "pm2 startOrReload process.json"],
  ]);
  assert.deepEqual(startsIn([{ rel: "x.sh", text: "pm2 start missing.config.js\n" }], pool), [], "a path no project file ends with is not guessed");
});

test("admission: the started file, the default file by its name, and the scripts a pm2 process file names", () => {
  const walked = walkSources(ROOT);
  const why = (rel) => walked.sources.find((s) => s.rel === rel)?.admittedBy;
  assert.match(why("web/ecosystem.jobs.config.js") ?? "", /^started by \.github\/workflows\/deploy\.yml:\d+ \(`pm2 start ecosystem\.jobs\.config\.js`\)$/);
  assert.ok(why("web/ecosystem.config.js"), "the default file is read");
  assert.match(why("web/server.js") ?? "", /ecosystem\.config\.js/, "the script an ecosystem app runs");
  assert.match(why("ops/worker.js") ?? "", /^named by the pm2 process file ops\/process\.json \(started by deploy\/redeploy\.sh:5\)$/);
  assert.ok(walked.ledger.deferred.some((d) => d.file === "notes/ecosystemnope.js"), "a near-name nothing starts stays out");
});

test("the second file's apps and schedule are deployment facts, and a pm2 file under any name is read for its apps and environment", () => {
  const facts = readInfraManifests(ROOT).facts;
  const of = (kind) => facts.filter((f) => f.kind === kind).map((f) => `${f.name}@${f.file}`).sort();
  assert.deepEqual(of("pm2-app"), ["jobs-watch@web/ecosystem.jobs.config.js", "ops-worker@ops/process.json", "web@web/ecosystem.config.js"]);
  assert.deepEqual(facts.filter((f) => f.kind === "schedule").map((f) => [f.name, f.detail]), [["jobs-watch", "cron 7 * * * *"]]);
  const declared = readEnvDeclarations(ROOT).filter((d) => d.via === "pm2").map((d) => `${d.name}@${d.file}`).sort();
  assert.deepEqual(declared, ["PORT@web/ecosystem.config.js", "QUEUE_URL@ops/process.json", "WATCH_DIR@web/ecosystem.jobs.config.js"]);
});
