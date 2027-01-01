// Edge and serverless handlers are servers (2026-10-30,
// src/server/edge_servers.ts, a field review's §3.6): a Workers module's
// fetch, Deno.serve, a Netlify function and a Lambda handler are each listed
// in exposure with their guard, and an unguarded one that reaches a boundary
// is a finding.
//
//   npm run test:edge-servers
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { exposureReport } from "../src/server/exposure.ts";

let tmp, r;
const put = (rel, text) => { mkdirSync(dirname(join(tmp, rel)), { recursive: true }); writeFileSync(join(tmp, rel), text); };
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-edge-"));
  put("worker/index.ts", [
    "async function lookup(url: string) {",
    "  return await fetch(url);",
    "}",
    "export default {",
    "  async fetch(request: Request) {",
    "    return lookup(request.url);",
    "  },",
    "};",
    "",
  ].join("\n"));
  put("deno/main.ts", "async function handle(req: Request) {\n  return await fetch(req.url);\n}\nDeno.serve({ port: 9000, hostname: \"127.0.0.1\" }, handle);\n");
  put("netlify/functions/hello.ts", "export async function handler(event: any) {\n  requireAuth(event);\n  return await fetch(\"https://api.example.com/x\");\n}\n");
  put("lambda/app.py", "import requests\n\n\ndef handler(event, context):\n    return requests.get(\"https://api.example.com/y\").json()\n");
  r = exposureReport(buildPolyglotEnvelope(tmp).envelope, { root: tmp });
});
after(() => rmSync(tmp, { recursive: true, force: true }));
const at = (file) => r.listeners.find((l) => l.file === file);

test("a Worker's fetch is a public server, and unguarded with a boundary it is a finding", () => {
  const w = at("worker/index.ts");
  assert.equal(w?.framework, "worker");
  assert.equal(w.exposure, "public");
  assert.equal(w.guarded, "none");
  const f = r.findings.find((x) => x.file === "worker/index.ts");
  assert.equal(f?.severity, "high");
  assert.ok(f.why.some((y) => /served on the public internet by its platform/.test(y)), f.why.join(" | "));
});

test("Deno.serve binds what it is given; a Netlify function's guard is read; a Lambda depends on its trigger", () => {
  assert.equal(at("deno/main.ts")?.exposure, "loopback");
  const n = at("netlify/functions/hello.ts");
  assert.equal(n?.framework, "netlify");
  assert.equal(n.guarded, "all");
  const l = at("lambda/app.py");
  assert.equal(l?.framework, "lambda");
  assert.equal(l.exposure, "triggered");
  assert.equal(r.findings.find((x) => x.file === "lambda/app.py")?.severity, "review", "what fronts it is not in the code");
});
