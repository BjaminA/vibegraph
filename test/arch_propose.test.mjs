// M-ARCH.4 (PLAN-M-ARCH.md) — the stated and proposed strata.
//
// The deployment facts are read line by line and cite their line; a model's
// proposal is grounded against exactly what it was shown (a citation it was
// not shown is dropped, an item left with none is INFERRED, a wrap naming a
// node that does not exist is refused — a model may not add nodes); only a
// human's ratify makes a proposal stated. Nothing here spawns a model: the
// reply comes from the same stub the e2e uses.
//
//   npm run test:arch-propose
import { actAsPerson } from "./helpers/person.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { REASONING_DENIED_TOOLS } from "../src/server/reasoning_tools.ts";
import { cpSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { readInfraManifests } from "../src/server/infra_manifests.ts";
import { buildProposePrompt, docExcerpts, parseProposal } from "../src/server/arch_propose.ts";
import { applyArchStore, emptyStore, loadArchStore, saveArchStore, ratifyProposal, rejectProposal, processGroupRefusal } from "../src/server/arch_store.ts";
// These tests act as a PERSON at the command line; a Claude Code terminal sets CLAUDECODE,
// which makes the CLI refuse a person's steps (scripts/cli/actor.mjs) — so it is cleared here.
actAsPerson();

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NEXT = join(ROOT, "test/fixtures/webstack/next_demo");
const STUB = join(ROOT, "test/fixtures/arch/fake_claude_arch.mjs");
let derived, facts, docs, prompt, reply, parsed;

before(() => {
  const env = buildPolyglotEnvelope(NEXT).envelope;
  derived = archModelForEnvelope(env, buildStackIndex(env, NEXT), buildCrossingIndex(env), NEXT, undefined, { applyStore: false });
  facts = readInfraManifests(NEXT).facts;
  docs = docExcerpts(NEXT, derived);
  prompt = buildProposePrompt(derived, facts, docs);
  reply = JSON.parse(execFileSync("node", [STUB, "--disallowedTools", REASONING_DENIED_TOOLS.join(","), "--", prompt], { encoding: "utf-8" })).result;
  parsed = parseProposal(reply, derived, facts, docs, { model: "stub", now: () => new Date("2026-09-23T00:00:00Z") });
});

const fact = (file, kind, name) => facts.find((f) => f.file === file && f.kind === kind && f.name === name);

test("deployment facts are read line by line, each citing its line", () => {
  assert.deepEqual(fact("docker-compose.yml", "service", "web"), { file: "docker-compose.yml", line: 2, kind: "service", name: "web" });
  assert.equal(fact("docker-compose.yml", "port", "web").detail, "3000:3000");
  assert.equal(fact("docker-compose.yml", "network", "db").line, 13);
  assert.equal(fact("docker-compose.yml", "depends_on", "web").detail, "db");
  assert.equal(fact("docker-compose.yml", "image", "db").detail, "postgres:16");
  assert.equal(fact("Dockerfile", "base-image", "Dockerfile").detail, "node:22-alpine");
  assert.equal(fact("Dockerfile", "expose", "Dockerfile").detail, "3000");
  // .env.example: address-like values kept; a secret-shaped key is not a location and is never read.
  assert.equal(fact(".env.example", "env", "DATABASE_URL").detail, "postgres://localhost:5432/orders");
  assert.equal(fact(".env.example", "env", "WAVE_RELAY_URL").line, 3);
  assert.equal(facts.find((f) => f.name === "OPENAI_API_KEY"), undefined);
});

test(".env itself is never read, only its committed example", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-infra-"));
  try {
    writeFileSync(join(tmp, ".env"), "DATABASE_URL=postgres://prod-secret-host:5432/db\n");
    writeFileSync(join(tmp, ".env.example"), "DATABASE_URL=postgres://localhost:5432/db\n");
    const r = readInfraManifests(tmp);
    assert.deepEqual(r.files, [".env.example"]);
    assert.ok(!JSON.stringify(r.facts).includes("prod-secret-host"));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("the prompt shows nodes, edges, facts and doc lines — and asks for no positions, protocols or payloads", () => {
  for (const n of derived.nodes) assert.ok(prompt.includes(`- ${n.id}:`), n.id);
  assert.ok(prompt.includes("- docker-compose.yml:2: service web"));
  assert.ok(prompt.includes("may not describe protocols or payloads"));
  assert.ok(!/\b(x|y|position)"\s*:/.test(prompt.split("Reply with JSON only:")[1]), "the reply shape has no position field");
});

test("grounding: shown citations kept, invented ones dropped, uncited items INFERRED, invented nodes refused", () => {
  const p = parsed.proposal;
  assert.ok(p, parsed.error);
  const g = Object.fromEntries(p.groups.map((x) => [x.id, x]));
  assert.deepEqual(g["g-public"].evidence, ["docker-compose.yml:2", "docker-compose.yml:7"]);
  assert.deepEqual(g["g-private"].evidence, ["docker-compose.yml:13"], "the k8s line it was never shown is dropped");
  assert.deepEqual(g["g-wave"].evidence, [], "a circular citation is dropped; no evidence left = INFERRED, kept and ghosted");
  assert.equal(g["g-invented"], undefined, "a group wrapping only a node that does not exist is refused");
  const reasons = p.refused.map((r) => `${r.item}: ${r.reason}`).join("\n");
  assert.match(reasons, /group g-invented: wraps id\(s\) the model was not shown — a model may not add nodes: cluster:ghost:\./);
  assert.match(reasons, /group g-private: citation\(s\) not among what was shown, dropped: k8s\/db\.yaml:9/);
  assert.match(reasons, /name cluster:nowhere:\.: names a node the model was not shown/);
  assert.match(reasons, /group g-wave: circular citation\(s\) — the thing described is not evidence about itself, dropped: cluster:scripts:\./);
  assert.equal(p.names["cluster:scripts:."].label, "Wave host scripts");
  assert.deepEqual(p.primaryPath.entryPoints, ["app/dashboard/page.tsx:DashboardPage"]);
  assert.equal(p.model, "stub");
});

// 2026-11-03 (M-DECLARED.2, a field review: true citations were dropped as
// "not among what was shown" because the prompt printed them but never made
// them citable, and a model's `./x:3` or `x:3-9` missed the shown `x:3`)
test("a printed service or run-site citation is kept, a respelling of a shown one is read as it, an unshown one is still dropped", () => {
  const services = { services: [{ name: "Store API", via: ["storeclient"], evidence: [{ file: "lib/store.ts", line: 4 }] }], programs: [{ name: "pm2", sites: [{ file: "scripts/ops/restart.sh", line: 7 }] }] };
  const node = derived.nodes.find((n) => n.kind !== "tool") ?? derived.nodes[0];
  const text = JSON.stringify({ groups: [{ id: "g-ops", kind: "host", label: "Ops host", wraps: [node.id],
    evidence: ["lib/store.ts:4", "restart.sh:7", "./docker-compose.yml:2", "docker-compose.yml:7-9", "app/nowhere.ts:9"] }] });
  const p = parseProposal(text, derived, facts, docs, { model: "stub", services }).proposal;
  assert.deepEqual(p.groups[0].evidence, ["lib/store.ts:4", "scripts/ops/restart.sh:7", "docker-compose.yml:2", "docker-compose.yml:7"]);
  assert.match(p.refused.map((r) => r.reason).join("\n"), /not among what was shown, dropped: app\/nowhere\.ts:9/);
});

test("a reply with no JSON is an error, never an empty proposal; an unknown kind is refused", () => {
  assert.equal(parseProposal("I think it runs on a server.", derived, facts, docs, { model: "x" }).proposal, null);
  const r = parseProposal(JSON.stringify({ groups: [{ id: "g1", kind: "planet", label: "Earth", wraps: ["cluster:web:."] }] }), derived, facts, docs, { model: "x" });
  assert.equal(r.proposal.groups.length, 0);
  assert.match(r.proposal.refused[0].reason, /kind "planet"/);
});

test("a process group holds this project's code: libraries loaded in process are not a process of their own", () => {
  // the live setup run: "In-process client libraries (drizzle-orm, fetch)" proposed as a process
  const tools = derived.nodes.filter((n) => n.kind === "tool").map((n) => n.id).slice(0, 2);
  assert.ok(tools.length, "the fixture has tool nodes");
  const ask = (wraps) => parseProposal(JSON.stringify({ groups: [{ id: "g-libs", kind: "process", label: "In-process libraries", wraps }] }), derived, facts, docs, { model: "x" }).proposal;
  const only = ask(tools);
  assert.equal(only.groups.length, 0);
  assert.match(only.refused[0].reason, /g-libs: a process group runs this project's code, and it holds only tool:/);
  assert.equal(ask(["cluster:web:.", ...tools]).groups.length, 1, "the web process with the libraries it loads is one");
  assert.equal(processGroupRefusal("g", "zone", tools), null, "a zone of services is fine");
  assert.equal(processGroupRefusal("g", "process", ["hub:scripts/run.sh:run"]), null, "a dispatcher is the project's code");
});

test("the applied model keeps every element's source, and still validates", () => {
  const store = { ...emptyStore(), proposal: parsed.proposal };
  const m = applyArchStore(derived, store);
  assert.ok(m.groups.every((x) => x.source === "proposed"));
  assert.deepEqual(m.groups.map((x) => x.id).sort(), ["g-private", "g-public", "g-wave"]);
  const scripts = m.nodes.find((n) => n.id === "cluster:scripts:.");
  assert.equal(scripts.label, "Wave host scripts");
  assert.equal(scripts.labelSource, "proposed");
  assert.equal(scripts.derivedLabel, derived.nodes.find((n) => n.id === "cluster:scripts:.").label);
  assert.equal(m.primaryPath.source, "proposed");
  assert.equal(m.proposal.model, "stub");
  // The model never adds a node or an edge.
  assert.equal(m.nodes.length, derived.nodes.length);
  assert.equal(m.edges.length, derived.edges.length);
  const schema = JSON.parse(readFileSync(join(ROOT, "schemas/arch_model.schema.json"), "utf-8"));
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  assert.ok(validate(m), JSON.stringify(validate.errors?.slice(0, 3)));
});

test("ratify makes the proposal stated (evidence kept as a note); reject drops it; a stale wrap is dropped", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-arch-store-"));
  try {
    saveArchStore(tmp, { ...emptyStore(), proposal: parsed.proposal });
    const loaded = loadArchStore(tmp);
    assert.equal(loaded.proposal.groups.length, 3, "a saved proposal round-trips");
    const ratified = ratifyProposal(loaded);
    assert.equal(ratified.proposal, undefined);
    assert.equal(ratified.names["cluster:scripts:."], "Wave host scripts");
    assert.deepEqual(ratified.primaryPath, ["app/dashboard/page.tsx:DashboardPage"]);
    assert.match(ratified.groups.find((g) => g.id === "g-wave").note, /INFERRED — no evidence cited/);
    assert.match(ratified.groups.find((g) => g.id === "g-public").note, /evidence: docker-compose\.yml:2/);
    const m = applyArchStore(derived, ratified);
    assert.ok(m.groups.every((g) => g.source === "stated"));
    assert.equal(m.nodes.find((n) => n.id === "cluster:scripts:.").labelSource, "stated");
    assert.equal(m.proposal, undefined);
    assert.equal(rejectProposal(loaded).proposal, undefined);
    assert.equal(applyArchStore(derived, rejectProposal(loaded)).groups.length, 0);
    // A stated group whose members left the code is dropped, not drawn empty.
    const stale = { ...emptyStore(), groups: [{ id: "g-old", kind: "host", label: "old box", wraps: ["cluster:gone:."] }] };
    assert.equal(applyArchStore(derived, stale).groups.length, 0);
    // A mangled file loads as empty, never half-loaded.
    writeFileSync(join(tmp, ".vibegraph", "architecture.json"), "{ not json");
    assert.deepEqual(loadArchStore(tmp), emptyStore());
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("the envelope path applies the stated file when one exists", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-arch-env-"));
  try {
    cpSync(NEXT, tmp, { recursive: true });
    saveArchStore(tmp, { ...emptyStore(), names: { "cluster:web:.": "Operator console" } });
    const env = buildPolyglotEnvelope(tmp).envelope;
    const m = archModelForEnvelope(env, buildStackIndex(env, tmp), buildCrossingIndex(env), tmp);
    const web = m.nodes.find((n) => n.id === "cluster:web:.");
    assert.equal(web.label, "Operator console");
    assert.equal(web.labelSource, "stated");
    assert.equal(web.derivedLabel, "Next.js app");
    assert.ok(existsSync(join(tmp, ".vibegraph", "architecture.json")));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("a proposed label is bounded at a word, with an ellipsis, never cut mid-word", async () => {
  const { boundLabel, LABEL_MAX } = await import("../src/server/arch_propose.ts");
  assert.equal(boundLabel("  pm2 app host  "), "pm2 app host");
  const long = "Offline scraping / ingest tooling (ingest, classification, discovery and the nightly a public registry pull)";
  const b = boundLabel(long);
  assert.ok(b.length <= LABEL_MAX, b);
  assert.ok(b.endsWith("…"), b);
  assert.ok(long.startsWith(b.slice(0, -1)), "a prefix of the words, not a rewrite");
  assert.equal(long.charAt(b.length - 1), " ", `cut at a word boundary: ${b}`);
});

test("a statement about a box the code no longer yields is SAID in the notes, not dropped in silence", () => {
  const derived = { version: "1", nodes: [{ id: "cluster:a:.", kind: "cluster", label: "A", sublabel: "", category: "backend", source: "derived", threads: [], refs: [] }], edges: [], groups: [], unplaced: { tests: 0, unmatchedHops: 0, toolsPresentNotCalled: [], unattributedBoundaries: 0 }, notes: [] };
  const m = applyArchStore(derived, { ...emptyStore(),
    groups: [
      { id: "g1", kind: "host", label: "partly gone", wraps: ["cluster:a:.", "tool:gone"] },
      { id: "g2", kind: "zone", label: "all gone", wraps: ["tool:x", "tool:y"] },
    ],
    names: { "tool:vanished": "Vanished DB" },
  });
  assert.deepEqual(m.groups.map((g) => g.id), ["g1"]);
  assert.ok(m.notes.some((n) => n.includes('"partly gone"') && n.includes("tool:gone") && n.includes("drawn without it")));
  assert.ok(m.notes.some((n) => n.includes('"all gone"') && n.includes("is not drawn")));
  assert.ok(m.notes.some((n) => n.includes('"Vanished DB"') && n.includes("tool:vanished")));
});

// 2026-09-28 — "the propose groups button still appears after clicked". Once
// a person ratifies, the groups are settled: one gate (proposalGate) refuses
// every path that would spawn another proposal, unless a person forces it.
test("the proposal gate: ratified groups refuse a new proposal unless forced; reject and pending behave", async () => {
  const { proposalGate, ratifiedAt } = await import("../src/server/arch_store.ts");
  const tmp = mkdtempSync(join(tmpdir(), "vg-arch-gate-"));
  try {
    const fresh = emptyStore();
    assert.deepEqual(proposalGate(fresh), { allowed: true }, "nothing decided yet: propose");
    assert.equal(proposalGate(fresh, { modify: true }).allowed, false, "nothing pending to modify");

    const pending = { ...emptyStore(), proposal: parsed.proposal };
    assert.equal(proposalGate(pending).allowed, false, "a pending draft is revised, not replaced");
    assert.deepEqual(proposalGate(pending, { modify: true }), { allowed: true });

    assert.deepEqual(proposalGate(rejectProposal(pending)), { allowed: true }, "a rejected draft can be asked for again");

    const ratified = ratifyProposal(pending);
    assert.equal(ratified.ratified.model, parsed.proposal.model, "ratify records the flag");
    const refused = proposalGate(ratified);
    assert.equal(refused.allowed, false);
    assert.match(refused.reason, /already ratified/);
    assert.match(refused.reason, /--force/);
    assert.equal(proposalGate(ratified, { modify: true }).allowed, false, "no Modify past a ratified store");
    assert.deepEqual(proposalGate(ratified, { force: true }), { allowed: true }, "a person may force it");

    // The flag round-trips through the file and reaches the model the GUI draws.
    saveArchStore(tmp, ratified);
    const loaded = loadArchStore(tmp);
    assert.deepEqual(loaded.ratified, ratified.ratified);
    assert.deepEqual(applyArchStore(derived, loaded).ratified, ratified.ratified);
    assert.equal(applyArchStore(derived, fresh).ratified, undefined);

    // A store ratified BEFORE the flag existed still counts: every group
    // ratification made stated carries a "ratified from" note.
    const legacy = { ...ratified };
    delete legacy.ratified;
    assert.deepEqual(ratifiedAt(legacy), { at: parsed.proposal.at, model: parsed.proposal.model });
    assert.equal(proposalGate(legacy).allowed, false);
    // ...while hand-stated groups (no such note) do not.
    const handStated = { ...emptyStore(), groups: [{ id: "g-hand", kind: "host", label: "mine", wraps: ["cluster:web:."] }] };
    assert.equal(ratifiedAt(handStated), null);
    assert.deepEqual(proposalGate(handStated), { allowed: true });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
