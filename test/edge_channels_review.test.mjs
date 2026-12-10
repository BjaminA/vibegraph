// THE EDGE GRAMMAR, AFTER A FIELD REVIEW (2026-12-09): eleven findings from a
// project whose map put three APIs on one "fetch" line, read its same-origin
// calls as nothing, counted loopback as unencrypted and drew the "!" alarm
// without saying where it can fire. Fixture: test/fixtures/explain/channels_demo
// (a Worker serving a page and an API, a page and a Web Worker calling it by a
// path, a Python funnel over urllib, a shell heartbeat with curl, a local
// http.server).

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtempSync, cpSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { edgeChannels } from "../src/server/edge_channels.ts";
import { marksOf, channelLines } from "../src/shared/edge_grammar.ts";
import { edgeMarks } from "../src/shared/edge_marks.ts";
import { withTrustAlarms, unprovenOtherCrossings } from "../src/shared/arch_trust.ts";
import { applyConnection, withConnectionFacts } from "../src/server/connection_facts.ts";
import { compactArch } from "../src/server/arch_mcp_view.ts";
import { runConnection } from "../scripts/cli/connections.mjs";
import { personEnv } from "./helpers/person.mjs";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/explain/channels_demo");
let env, crossings, model;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  crossings = buildCrossingIndex(env);
  model = archModelForEnvelope(env, buildStackIndex(env, FIXTURE), crossings, FIXTURE, undefined, { applyStore: false });
});
const edge = (from, to) => model.edges.find((e) => e.from.includes(from) && e.to === to);
const listing = () => model.edges.map((x) => `${x.kind} ${x.from} -> ${x.to}`).join("\n");

test("(3) one tool line per destination: two APIs through fetch are two lines, each with its own protection and checks", () => {
  const ai = edge("api-worker", "tool:fetch@api.openai.com");
  const dns = edge("api-worker", "tool:fetch@dns.google");
  assert.ok(ai && dns, listing());
  assert.equal(ai.destination, "https://api.openai.com");
  assert.equal(ai.channels.protection.value, "tls");
  assert.deepEqual(ai.channels.checks.map((k) => k.value), ["auth"], "the credential goes to the model API only");
  assert.deepEqual(dns.channels.checks, [], "and not to the DNS lookup");
  const box = model.nodes.find((n) => n.id === "tool:fetch@api.openai.com");
  assert.equal(box.label, "api.openai.com");
  assert.match(box.sublabel, /through fetch/);
  // the call whose URL is read nowhere, and the one whose host the code builds
  // at run time, stay on the tool's own line: a built host names no destination
  const rest = edge("api-worker", "tool:fetch");
  assert.equal(rest.channels.protection.value, "unknown");
  assert.match(rest.channels.protection.evidence, /1 of 2 call sites read encrypted \(https:\/\/\$\{env\.KEYS_HOST\}\)/);
  assert.ok(!model.nodes.some((n) => /^tool:.*@.*[{}$]/.test(n.id)), "no box for a host the code builds");
});

test("(9) an input a project function checks, with an early return on its error, is allowlisted, at the sites where it is", () => {
  const rest = edge("api-worker", "tool:fetch").channels;
  const a = rest.checks.find((k) => k.value === "allowlist");
  assert.ok(a, channelLines(rest).join("\n"));
  assert.match(a.evidence, /`ok\.url` from checkPageUrl\(\) at deploy\/worker\.js:\d+, with an early return on `ok\.error`/);
  assert.deepEqual([a.of?.n, a.of?.m], [1, 2], "the access-keys fetch on the same line is not checked");
  assert.match(a.of.missing[0], /^deploy\/worker\.js:\d+$/);
});

test("(4) a funnel's URL is read at each caller, and a Request's URL through its binding", () => {
  const ch = edge("cli-python", "tool:urllib@api.company-information.service.gov.uk");
  const os = edge("cli-python", "tool:urllib@data.opensanctions.org");
  assert.ok(ch && os, listing());
  assert.equal(ch.channels.protection.value, "tls");
  assert.equal(os.channels.protection.value, "tls");
  assert.match(os.channels.protection.evidence, /\(through urlopen\)/, "read one hop up, and said so");
  const lib = edge("library", "tool:urllib").channels.protection;
  assert.equal(lib.value, "tls", "the funnel's own line is TLS from its callers' URLs, not unknown");
});

test("(6) loopback leaves the protection count; a line that is only loopback has no protection mark", () => {
  const local = edge("scripts", "tool:curl").channels;
  assert.equal(local.protection, undefined);
  assert.match(local.interaction.evidence, /every call goes to loopback \(http:\/\/127\.0\.0\.1 at deploy\/heartbeat\.sh:\d+\): this machine only/);
  assert.ok(!model.nodes.some((n) => /127\.0\.0\.1|localhost/.test(n.id)), "loopback gets no destination box");
});

test("(8) a credential sent by curl -H or through --config counts", () => {
  const gh = edge("scripts", "tool:curl@api.github.com").channels;
  assert.equal(gh.protection.value, "tls");
  const auth = gh.checks.find((k) => k.value === "auth");
  assert.ok(auth && !auth.of, "both curl calls send one: the check is whole");
  assert.match(auth.evidence, /deploy\/heartbeat\.sh:\d+ and 1 more/);
  // `-u` is curl's credential flag only: `runuser -u nobody` names a user
  const ru = edge("scripts", "tool:runuser");
  assert.ok(ru, listing());
  assert.deepEqual(ru.channels.checks, []);
});

test("(2) same-origin calls are http hops: by a ROOT path, by new URL(path, base), into a Worker's pathname routes", () => {
  const page = edge("cli-page", "cluster:api-worker:.");
  const worker = edge("cli-web-worker", "cluster:api-worker:.");
  assert.ok(page && worker, listing());
  for (const e of [page, worker]) {
    assert.equal(e.kind, "http");
    assert.equal(e.channels.protection.value, "unknown");
    assert.match(e.channels.protection.evidence, /same origin: the request goes over whatever the page was loaded with/);
  }
  const same = crossings.all.filter((c) => c.sameOrigin);
  assert.ok(same.length >= 2, JSON.stringify(crossings.all.map((c) => [c.from?.file, c.target?.route ?? c.route])));
  const routes = same.map((c) => JSON.stringify(c)).join("\n");
  assert.match(routes, /\/api\/lookup/);
  assert.match(routes, /\/api\/map\/interpret/, "the Web Worker's path, read at the caller of its helper");
  // a same-origin path no route serves goes to the server that serves the page (its static assets)
  const asset = same.find((c) => /sample\.txt/.test(c.path));
  assert.ok(asset, routes);
  assert.equal(asset.targets[0].route, "/*");
  assert.match(asset.note, /answers it from its static assets/);
  assert.equal(page.refs.length, 2, "the lookup and the static file, one hop");
  assert.ok(!model.edges.some((e) => e.kind === "uses" && /cli-(page|web-worker)/.test(e.from) && e.to === "tool:fetch"), "and no longer a bare fetch line");
});

test("(7) http.server is a server, not an outbound HTTP tool", () => {
  assert.ok(!model.edges.some((e) => /http\.server/.test(e.to)), listing());
});

// ── (5) a check holds for the edge only at every call site ──
const two = () => {
  const nodes = [
    { id: "module/f.fn/a.assign", type: "assignment", name: "a", line: 3, callTarget: "requests.get", args: ['"https://x.example/v1"'], argKeys: ["headers.Authorization"] },
    { id: "module/g.fn/b.assign", type: "assignment", name: "b", line: 7, callTarget: "requests.get", args: ['"https://x.example/v2"'] },
  ];
  const ctx = { nodeAt: (_f, id) => nodes.find((n) => n.id === id) ?? null, fileNodes: () => nodes, toolRole: "http-client" };
  return edgeChannels({ kind: "uses", protocol: "HTTP", from: "a", to: "tool:requests" }, nodes.map((n) => ({ file: "a.py", nodeId: n.id })), ctx);
};

test("(5) a check at some call sites only is PARTIAL: n of m, the sites without it named, a dashed badge", () => {
  const c = two();
  const auth = c.checks.find((k) => k.value === "auth");
  assert.deepEqual([auth.of.n, auth.of.m], [1, 2]);
  assert.deepEqual(auth.of.missing, ["a.py:7"]);
  assert.ok(marksOf(c).includes("checks:partial"));
  assert.ok(channelLines(c).some((l) => /PARTIAL: 1 of 2 call sites/.test(l)));
  const k = edgeMarks(c, [[0, 0], [200, 0]], { d: "M0,0 L200,0" });
  assert.match(k.markup, /data-partial="1"/);
  assert.match(k.markup, /held at some call sites only: 1 of 2/);
});

test("(5)(10) the alarm ignores a partial check, fires only between trust or zone groups, and the rest are counted", () => {
  const e = (id, from, to, channels) => ({ id, from, to, kind: "uses", protocol: "HTTP", protocolBasis: "-", count: 1, threads: [], confidence: "called", refs: [], source: "derived", channels });
  const partial = { ...two(), protection: { value: "unknown", kind: "DERIVED", evidence: "?" } };
  const m = {
    nodes: [], groups: [
      { id: "g1", kind: "trust", label: "inside", wraps: ["a"], source: "stated" },
      { id: "g2", kind: "trust", label: "outside", wraps: ["b"], source: "stated" },
      { id: "h1", kind: "deploy", label: "host one", wraps: ["c"], source: "stated" },
      { id: "h2", kind: "deploy", label: "host two", wraps: ["d"], source: "stated" },
    ],
    edges: [
      e("1", "a", "b", partial),
      e("2", "c", "d", { ...partial, checks: [] }),
      e("3", "c", "d", { ...partial, protection: { value: "tls", kind: "DERIVED", evidence: "https" } }),
      e("4", "a", "c", { ...partial, checks: [] }),
    ],
  };
  const out = withTrustAlarms(m);
  assert.match(out.edges[0].channels.alarm, /inside → outside/, "a partial check does not silence the alarm");
  assert.match(out.edges[0].channels.alarm, /only auth at 1 of 2 call sites/, "and the alarm says it saw one");
  assert.equal(out.edges[1].channels.alarm, undefined, "two hosts are not a trust boundary");
  assert.equal(out.edges[3].channels.alarm, undefined, "a trust zone to a host is not watched by the alarm");
  assert.equal(unprovenOtherCrossings(out), 2, "the unchecked host → host and trust zone → host lines are counted; the TLS one and the alarmed one are not");
});

// ── (1) a stated connection fact ──
const prot = (value, ev = "e") => ({ status: { value: "built", kind: "DERIVED", evidence: "e" }, interaction: { value: "call", kind: "DERIVED", evidence: "e", opener: "a" }, checks: [], protection: { value, kind: "DERIVED", evidence: ev } });
const fact = (what) => ({ entry: { id: "conn-1", status: "ratified", by: "human", what: { from: "a", to: "b", text: "the page is served over HTTPS", quote: "q", doc: "README.md", ...what } }, state: { state: "fresh", line: 4 } });

test("(1) a stated fact fills what the code leaves unknown, and is said beside what the code contradicts", () => {
  const filled = applyConnection(prot("unknown"), [fact({ channel: "protection", value: "tls" })]);
  assert.deepEqual([filled.protection.value, filled.protection.kind], ["tls", "STATED"]);
  assert.match(filled.protection.evidence, /README\.md:4; conn-1, agreed by a person/);
  const conflict = applyConnection(prot("none", "http://x"), [fact({ channel: "protection", value: "tls" })]);
  assert.equal(conflict.protection.value, "none", "the code's reading stays");
  assert.deepEqual([conflict.conflicts[0].stated, conflict.conflicts[0].derived], ["tls", "none"]);
  assert.ok(channelLines(conflict).some((l) => /^STATED and DERIVED disagree on protection/.test(l)));
  const partial = two();
  const check = applyConnection(partial, [fact({ channel: "checks", value: "auth" })]);
  assert.deepEqual(check.checks.filter((k) => k.value === "auth").map((k) => [k.kind, !!k.of]), [["STATED", false]], "a stated check replaces a partial derived one");
});

test("(1) end to end: a person's fact through the CLI reaches the map; a model's waits; a fact whose quote left its document is not applied", () => {
  const root = mkdtempSync(join(tmpdir(), "vg-conn-"));
  try {
    cpSync(FIXTURE, root, { recursive: true });
    mkdirSync(join(root, "docs"), { recursive: true });
    writeFileSync(join(root, "docs/ARCH.md"), "# Architecture\n\nThe page and its API are served over HTTPS from one origin.\n");
    const from = "cluster:cli-page:.:browser", to = "cluster:api-worker:.";
    const add = (e) => runConnection(["add", from, to, "--protection", "tls", "the page and its API share one HTTPS origin", "--doc", "docs/ARCH.md", "--quote", "served over HTTPS from one origin", "--root", root], { env: e });
    assert.match(runConnection(["list", "--root", root], { env: personEnv() }).text, /connection add <from-box>.*--check .*--doc <file> --quote/, "the empty list says the whole command");
    const agent = add(personEnv({ CLAUDECODE: "1" }));
    assert.equal(agent.exitCode, 0, agent.text);
    assert.match(agent.text, /PROPOSED/);
    assert.equal(withConnectionFacts(model, root), model, "a model's fact waits for a person");
    const rm = runConnection(["remove", "conn-1", "--root", root], { env: personEnv() });
    assert.equal(rm.exitCode, 0, rm.text);
    const person = add(personEnv());
    assert.match(person.text, /^agreed/, person.text);
    const applied = withConnectionFacts(model, root).edges.find((e) => e.from === from && e.to === to).channels.protection;
    assert.deepEqual([applied.value, applied.kind], ["tls", "STATED"]);
    const refused = runConnection(["add", from, to, "--protection", "tls", "x y z", "--doc", "docs/ARCH.md", "--quote", "words this document never says", "--root", root], { env: personEnv() });
    assert.equal(refused.exitCode, 1);
    assert.match(refused.text, /the quote is not in docs\/ARCH\.md/);
    writeFileSync(join(root, "docs/ARCH.md"), "# Architecture\n\nRewritten.\n");
    assert.equal(withConnectionFacts(model, root).edges.find((e) => e.from === from && e.to === to).channels.protection.value, "unknown", "stale: not applied");
    assert.match(runConnection(["list", "--root", root], { env: personEnv() }).text, /STALE/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("(11) the compact map: boxes, groups and each line's channels as words, no layout", () => {
  const c = compactArch(model);
  assert.ok(c.nodes.every((n) => n.id && n.kind && !("x" in n)));
  const ai = c.edges.find((e) => e.to === "tool:fetch@api.openai.com");
  assert.equal(ai.destination, "https://api.openai.com");
  assert.ok(ai.channels.some((l) => /^protection: TLS/.test(l)));
  assert.ok(JSON.stringify(c).length < JSON.stringify(model).length / 2, "compact means smaller");
});
