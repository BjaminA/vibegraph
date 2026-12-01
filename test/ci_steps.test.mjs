// Deployment files read with a YAML parser that keeps lines (2026-10-30,
// src/server/yaml_source.ts and ci_steps.ts, the groundwork for reading CI
// scripts as shell), and the readers moved onto it: infra_manifests.ts,
// env_declarations.ts, store_table.ts. Fixture test/fixtures/deploy/ci_demo
// (its README says what each file is for).
//
//   npm run test:ci-steps
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ciWorkflows, readCiWorkflow, scriptLines } from "../src/server/ci_steps.ts";
import { readYaml, textLines, get } from "../src/server/yaml_source.ts";
import { readInfraManifests } from "../src/server/infra_manifests.ts";
import { readEnvDeclarations } from "../src/server/env_declarations.ts";
import { proposeStores } from "../src/server/store_table.ts";

const ROOT = "test/fixtures/deploy/ci_demo";
const WF = ".github/workflows/deploy.yml";
const fact = (facts, f) => facts.map((x) => `${x.file}:${x.line} ${x.kind} ${x.name}${x.detail ? ` = ${x.detail}` : ""}`).filter((s) => s.includes(f));

test("a workflow is jobs and steps; each run script keeps the source line of every line", () => {
  const { workflows, unreadable } = ciWorkflows(ROOT);
  assert.deepEqual(unreadable, []);
  const wf = workflows[0];
  assert.deepEqual(wf.on, ["push", "workflow_dispatch"]);
  assert.deepEqual(wf.jobs.map((j) => j.id), ["build", "deploy", "shared"]);
  const build = wf.jobs[0].steps[1];
  assert.equal(build.name, "Build");
  assert.deepEqual(build.run.lines.map((l) => [l.line, l.text]), [[24, "npm ci"], [25, "# git diff --exit-code -- docs"], [26, "npm run build"], [27, "git diff --exit-code -- dist"]]);
  assert.deepEqual([build.shell, build.workingDirectory], ["bash", "app"], "inherited from defaults: run:");
  const note = wf.jobs[0].steps[2];
  assert.deepEqual(note.run.lines.map((l) => l.line), [31, 32], "a folded block maps line by line too");
  assert.equal(note.workingDirectory, "tools", "a step's own working-directory wins");
  assert.equal(wf.jobs[2].uses, "acme/workflows/.github/workflows/lint.yml@main", "a reusable workflow at a job's level");
});

test("env at the workflow's, a job's and a step's level; an ssh deploy's script is shell; envs is a list of names", () => {
  const wf = readCiWorkflow(WF, readFileSync(`${ROOT}/${WF}`, "utf-8"));
  assert.deepEqual(wf.env.map((e) => [e.name, e.line]), [["REGION", 7]]);
  assert.deepEqual(wf.jobs[0].env.map((e) => [e.name, e.line]), [["NODE_ENV", 16]]);
  assert.deepEqual(wf.jobs[0].steps[1].env.map((e) => e.name), ["API_URL", "API_TOKEN"]);
  const lines = scriptLines(wf).filter((l) => l.from === "with").map((l) => [l.line, l.text]);
  assert.ok(lines.some(([line, t]) => line === 44 && t === "export RELEASE_TAG=v1"), JSON.stringify(lines));
  assert.ok(!lines.some(([, t]) => /API_URL,RELEASE_TAG/.test(t)), "envs: is names, not a script");
});

test("YAML the line reader could not read: merges, flow lists, long-form ports, map-form depends_on, a list command", () => {
  const facts = readInfraManifests(ROOT).facts;
  assert.deepEqual(fact(facts, "compose.yaml").sort(), [
    "compose.yaml:10 port web = 80:3000",
    "compose.yaml:11 command web = node server.js",
    "compose.yaml:16 depends_on web = db",
    "compose.yaml:18 service db",
    "compose.yaml:19 image db = postgres:16",
    "compose.yaml:2 image web = node:20",
    "compose.yaml:21 port db = 15432:5432",
    "compose.yaml:3 network web = front",
    "compose.yaml:8 service web",
  ]);
  assert.deepEqual(fact(facts, "k8s/app.yaml"), ["k8s/app.yaml:4 k8s app = Deployment", "k8s/app.yaml:23 k8s app-svc = Service"]);
  assert.deepEqual(fact(facts, "helm/"), ["helm/templates/worker.yaml:4 k8s {{ .Release.Name }}-worker = Deployment"], "a Helm template is read by lines, as before");
  const runs = fact(facts, WF).filter((s) => s.includes(" run "));
  assert.ok(runs.some((s) => s.endsWith(":27 step run = git diff --exit-code -- dist")));
  assert.ok(!runs.some((s) => s.includes("# git diff")), "a shell comment runs nothing");
});

test("declarations: a bare compose KEY passes the host's value; a secretKeyRef is a secret; a Helm line does not end the list", () => {
  const d = readEnvDeclarations(ROOT).map((x) => `${x.file}:${x.line} ${x.via} ${x.name}${x.from ? ` from ${x.from}` : ""}${x.value !== undefined ? ` = ${x.value}` : ""}`);
  for (const want of [
    "compose.yaml:13 compose DATABASE_URL = postgres://db:5432/app",
    "compose.yaml:14 compose SESSION_SECRET",
    "k8s/app.yaml:12 k8s LISTEN_PORT = 8080",
    "k8s/app.yaml:14 k8s DB_PASSWORD from secret",
    "helm/templates/worker.yaml:14 k8s QUEUE_URL = amqp://queue:5672",
    `${WF}:7 workflow-env REGION = eu-west-2`,
    `${WF}:22 workflow-env API_TOKEN from secret`,
    `${WF}:42 workflow-pass RELEASE_TAG`,
    `${WF}:33 workflow-write PORT`,
    `${WF}:44 workflow-step RELEASE_TAG`,
    `${WF}:45 workflow-write API_URL`,
  ]) assert.ok(d.includes(want), `${want}\n  in:\n  ${d.join("\n  ")}`);
});

test("a generated store from CI is read from the scripts a workflow runs, never from a comment", () => {
  const generated = proposeStores(ROOT, {}).filter((s) => s.kind === "generated").map((s) => [s.glob, s.evidence]);
  assert.deepEqual(generated, [["dist/**", [`ci: ${WF}:27`]]]);
});

test("a stream with a broken document says so; a block scalar's lines come from the source", () => {
  const src = readYaml("a: 1\n---\nb: [unclosed\n");
  assert.deepEqual([src.docs.length, src.failed], [1, 1], "the broken document is left out, not guessed");
  const s = readYaml("run: |\n  one\n\n  two\n");
  const t = textLines(s, get(s, s.docs[0], s.docs[0].contents, "run").value);
  assert.deepEqual(t.lines, [{ text: "one", line: 2 }, { text: "", line: 3 }, { text: "two", line: 4 }]);
});
