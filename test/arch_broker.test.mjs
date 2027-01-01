// M-BROKER.2 (2026-11-02) — a field review: "the platform is a string on an
// edge, not a node". A command a platform client hands to an out-of-process
// service now passes THROUGH that service's box: caller → broker with the
// client's wire (one service, two clients: a web one and a gRPC one), broker →
// target with the names it was handed. Fixture test/fixtures/arch/broker_demo.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { archBaseline, archDrift } from "../src/server/arch_drift.ts";
import { buildSystemMap } from "../src/server/system_map.ts";
import { renderSystemMapMd } from "../src/server/system_map_md.ts";
import { lensSelection } from "../src/webview/system/arch_lens.ts";
import { nodeIO } from "../src/shared/node_io.ts";
import { commandName } from "../src/server/arch_brokers.ts";

const ROOT = "test/fixtures/arch/broker_demo";
const env = buildPolyglotEnvelope(ROOT).envelope;
const model = archModelForEnvelope(env, buildStackIndex(env, ROOT), buildCrossingIndex(env), ROOT);
const B = "broker:@acme";
const cmd = (from, to) => model.edges.filter((e) => e.kind === "command" && e.from === from && e.to === to);

test("one box for the service both clients reach, with each client's wire and every name handed to it", () => {
  const b = model.nodes.find((n) => n.id === B);
  assert.equal(b?.kind, "broker");
  // M-BROKER.5: the digest page's helper, the cache list no reading reaches;
  // 2026-11-03 (M-BINDINGS): the count says how many sites it was read at, and
  // the service's third client is counted
  assert.equal(b.sublabel, "command broker · 2 callers · 3 commands at 5 of 6 sites · 1 helper · 3 clients");
  // the gRPC client is loaded with `await import` (M-BROKER.1); no table knows
  // any wire, so each names its client. The store client hands no command and
  // is still the service's client, imported by server code only.
  assert.deepEqual(b.carriers.map((c) => [c.tool, c.wire, c.commands, c.runsIn ?? null]), [
    ["@acme/relay-grpc", "platform API (@acme/relay-grpc)", 1, "server"],
    ["@acme/relay-store", "platform API (@acme/relay-store)", 0, "server"],
    ["@acme/relay-web", "platform API (@acme/relay-web)", 5, "server"],
  ]);
  assert.deepEqual(b.carriers.find((c) => c.tool === "@acme/relay-store").placed, { server: 1 });
  assert.deepEqual(b.commands, ["bash", "tool-metered", "tool-public"]);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(JSON.parse(readFileSync("schemas/arch_model.schema.json", "utf8")));
  assert.ok(validate(model), JSON.stringify(validate.errors?.slice(0, 3)));
});

test("the hops pass through it: callers in with their transport, the dispatcher out with the names it runs as", () => {
  assert.deepEqual(cmd("cluster:web:web", B).map((e) => e.protocol), ["platform API (@acme/relay-web)"]);
  assert.deepEqual(cmd("cluster:scripts:jobs", B).map((e) => e.protocol), ["platform API (@acme/relay-grpc)"]);
  const toHub = cmd(B, "hub:bin/tool:module");
  assert.deepEqual(toHub.map((e) => [e.protocol, e.details]), [["command", ["as tool-metered", "as tool-public"]]]);
  assert.equal(cmd(B, "cluster:scripts:.").length, 1, "the page that hands it `bash` reaches the script bash runs");
  assert.equal(model.edges.filter((e) => e.kind === "command" && (e.from === "cluster:web:web" || e.from === "cluster:scripts:jobs") && e.to !== B).length, 0, "no command skips the box");
});

test("the name handed to the service, only where the code shows it: the `as` name, the call's first literal, else unread", () => {
  assert.equal(commandName("scripts/cleanup.sh", '"bash"'), "bash", "the script is bash's argument");
  assert.equal(commandName("x.sh", '["bash", "x.sh"]'), "bash", "an argv array's first element");
  assert.equal(commandName("orders/x.sh", '["orders/x.sh", region]'), "x.sh", "the literal is the command");
  assert.equal(commandName("tool-metered", '"tool-metered"'), "tool-metered");
  assert.equal(commandName("/opt/acme/bin/run-tool", null, "tool-public"), "tool-public", "the name the dispatcher's $0 case declares");
  // M-BROKER.4, measured: a script path held in a constant is an ARGUMENT to
  // the dispatcher the service is handed, not the command; read as the
  // command it named 35 scripts and a rule read 43 false violations
  assert.equal(commandName("company/get_profile.sh", undefined), null);
  assert.equal(commandName("/opt/acme/bin/tool-public", "{ command: CMD }"), null);
});

test("the inspector: IN with each transport, OUT to what it starts, and the one word its evidence allows", () => {
  const io = nodeIO(model, B);
  assert.deepEqual(io.in.map((r) => r.via).sort(), ["platform API (@acme/relay-grpc)", "platform API (@acme/relay-web)"]);
  assert.deepEqual(io.out.map((r) => r.node).sort(), ["cluster:scripts:.", "hub:bin/tool:module"]);
  const words = io.process.map((p) => p.word);
  assert.ok(words.includes("mediate") && words.includes("run"), words.join(","));
});

test("every lens that draws hops keeps it; the Tools lens, which draws calls, does not", () => {
  for (const lens of ["overview", "flows", "birdseye"]) assert.ok(lensSelection(model, lens).nodes.some((n) => n.id === B), lens);
  assert.ok(!lensSelection(model, "tools").nodes.some((n) => n.id === B));
});

test("a broker is not drift: groups ratified before it existed stay settled", () => {
  const before = { ...model, nodes: model.nodes.filter((n) => n.kind !== "broker") };
  const store = { groups: [], names: {}, ratified: { at: "2026-11-01T00:00:00.000Z", model: "test" }, baseline: archBaseline(before, [], null) };
  assert.equal(archDrift(model, store, [], null)?.level, "none");
});

test("architecture.md says what crosses it, and that its checks are not in the code", () => {
  const md = renderSystemMapMd(buildSystemMap(model, { title: "broker_demo", entryPoints: env.entryPoints, tool: "test" }));
  assert.match(md, /## Brokers \(the services commands pass through\)/);
  assert.match(md, /- carried by `@acme\/relay-grpc` over `platform API \(@acme\/relay-grpc\)`/);
  assert.match(md, /- commands handed to it: `bash`, `tool-metered`, `tool-public`/);
  assert.match(md, /a stated `broker-allows` rule says what may pass/);
});
