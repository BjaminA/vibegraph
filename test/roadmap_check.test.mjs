// The roadmap, checked before it is approved (src/server/roadmap_check.ts):
// zero tokens, every flag read from what the project states and what the code
// is, most of them a word-match guess said as one. 2026-10-26, from field use:
// a roadmap for a new app was approved with nothing to say which stage leaned
// on a tool no spec described, ran into a rule, claimed what no check could
// confirm, or which line of the description no stage built.
//
//   npm run test:roadmap-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkRoadmap } from "../src/server/roadmap_check.ts";

const plan = {
  version: "1", revision: 3, objective: "Riders book a seat on the shuttle from their phone", closed: false,
  processes: [], modules: [], stores: [{ id: "vault", kind: "secrets", label: "key vault", reachedThrough: [], status: "agreed" }],
  principals: [], boundaries: [], flows: [], threads: [],
  stack: [{ tool: "stripe", role: "http", status: "agreed" }, { tool: "postgres", role: "db", status: "agreed" }],
  policies: [], open: [{ id: "q1", text: "Do riders pay before or after the seat is held?" }, { id: "q2", text: "What is this project for? State the objective" }],
  changelog: [],
};
const base = () => ({
  plan,
  specs: [{ tool: "postgres", packages: ["pg"], ratified: true }],
  rules: [
    { id: "c1", text: "Only the booking service writes seat holds", targets: ["holdSeat"] },
    { id: "c2", text: "No ORM: the store is reached through pg", targets: [], forbid: { tool: "prisma", with: "pg" } },
  ],
  tools: ["pg", "express"],
  functions: [{ name: "holdSeat", file: "api/seats.ts" }, { name: "main", file: "api/index.ts" }],
  files: ["api/seats.ts", "api/index.ts"],
  languages: { TypeScript: 2 },
  envDeclared: ["DATABASE_URL"],
});
const roadmap = {
  description: "Riders book a seat on the shuttle from their phone. Riders pay by card. Drivers see the passenger list offline.",
  items: [
    { id: "schema", capability: "a seats table in postgres, migrated with prisma", needs: [], groundedIn: null },
    { id: "hold", capability: "change holdSeat so a held seat expires after ten minutes", needs: ["schema"], groundedIn: "Riders book a seat" },
    { id: "pay", capability: "take payment through stripe before the hold expires", needs: ["hold"], groundedIn: "Riders pay by card" },
    { id: "cache", capability: "a seamless cache layer", needs: [], groundedIn: null },
    { id: "export", capability: "export the payment tokens to the reporting bucket", needs: ["cache"], groundedIn: null },
    { id: "app", capability: "an iOS screen in swift where riders book, byte-identical to the web booking page", needs: ["pay"], groundedIn: null },
  ],
};
const of = (r, stage, check) => r.flags.filter((f) => f.stage === stage && f.check === check);

test("each check, on a roadmap made to trip it", () => {
  const r = checkRoadmap({ ...base(), roadmap });
  // no Python in the code: said once, for the whole roadmap
  assert.match(r.flags.find((f) => f.check === "language").text, /writes Python only, and this project's code is 2 TypeScript/);
  assert.equal(r.flags.filter((f) => f.check === "language").length, 1);
  assert.match(of(r, "pay", "spec")[0].text, /names stripe, which has no software spec/);
  assert.equal(of(r, "schema", "spec").length, 0, "postgres has a ratified spec");
  assert.match(of(r, "schema", "rule-conflict")[0].text, /names prisma, which rule c2 keeps out: "No ORM.*" \(use pg\)/);
  assert.match(of(r, "app", "checkable")[0].text, /claims "byte-identical": a check needs what it is compared with/);
  assert.match(of(r, "cache", "checkable")[0].text, /says "seamless" with nothing a check can measure/);
  assert.equal(of(r, "export", "consumed").length, 1, "nothing needs it and it names no surface");
  assert.equal(of(r, "app", "consumed").length, 0, "the last stage is what people use");
  assert.match(of(r, "hold", "existing")[0].text, /names holdSeat \(api\/seats\.ts\), which exists/);
  assert.match(of(r, "hold", "rules")[0].text, /c1 "Only the booking service writes seat holds"/);
  assert.match(of(r, "export", "data")[0].text, /^moves payment and tokens \("export"\) and no stated rule names it/);
  assert.match(of(r, "pay", "question")[0].text, /open question q1/);
  assert.ok(!r.flags.some((f) => f.check === "question" && /q2/.test(f.text)), "the objective question is not a dependency");
  assert.match(of(r, "export", "needs")[0].text, /needs cache .*neither names what passes between them/);
  assert.match(r.flags.find((f) => f.check === "description").text, /no stage builds "Drivers see the passenger list offline\."/);
  assert.match(of(r, "pay", "environment")[0].text, /a Stripe account and its secret key; nothing in the project declares it yet/);
  assert.match(of(r, "app", "environment")[0].text, /Xcode on a Mac and an Apple developer account/);
  assert.match(of(r, "schema", "environment")[0].text, /a Postgres server$/, "DATABASE_URL is declared");
  assert.match(r.summary[0], /^\d+ warnings? and \d+ notes? on \d of 6 stages$/);
  assert.ok(r.flags.every((f) => !/—/.test(f.text)));
});

test("a Python project hears of a stage in another language; a clean roadmap says nothing is flagged", () => {
  const py = { ...base(), languages: { Python: 4 }, functions: [], rules: [], plan: null, specs: [], tools: [] };
  const r = checkRoadmap({ ...py, roadmap: { description: "a seat booking API", items: [{ id: "web", capability: "a booking page in react", needs: [], groundedIn: null }] } });
  assert.match(r.flags.find((f) => f.check === "language").text, /names react: the roadmap builder writes Python only/);
  const clean = checkRoadmap({ ...py, roadmap: { description: "Riders book a seat.", items: [{ id: "book", capability: "a booking endpoint where riders book a seat", needs: [], groundedIn: "Riders book a seat." }] } });
  assert.deepEqual(clean.flags, []);
  assert.deepEqual(clean.summary, ["nothing flagged on 1 stages"]);
});

test("the server's inputs: stated rules, plan policies, specs and the code, read from the project", async () => {
  const { roadmapCheckFor } = await import("../src/server/roadmap_check_server.ts");
  const root = mkdtempSync(join(tmpdir(), "vg-roadmap-check-"));
  try {
    mkdirSync(join(root, ".vibegraph"), { recursive: true });
    writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [
      { id: "c1", kind: "stack-policy", text: "No ORM here", scope: { all: true }, source: "human", createdAt: "2026-10-26T00:00:00Z", policy: { tool: "prisma", rule: "forbid", reason: "one way to the store" } },
    ] }));
    const files = { "api/seats.ts": { nodes: [{ type: "function_def", name: "holdSeat" }] } };
    const ctx = { root, files, languageOf: (f) => (f.endsWith(".ts") ? { label: "TypeScript" } : null), tools: [{ tool: "express", origin: "third-party" }, { tool: "fs", origin: "stdlib" }] };
    const r = roadmapCheckFor({ description: "seats", items: [{ id: "a", capability: "migrate with prisma and change holdSeat", needs: [], groundedIn: null }] }, ctx);
    assert.ok(!("error" in r));
    assert.ok(r.flags.some((f) => f.check === "rule-conflict" && /rule c1 keeps out/.test(f.text)));
    assert.ok(r.flags.some((f) => f.check === "existing" && /holdSeat \(api\/seats\.ts\)/.test(f.text)));
    assert.match(roadmapCheckFor({ items: "nope" }, ctx).error, /not a roadmap/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
