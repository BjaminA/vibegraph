// `promise` (2026-12-15): the universal half of a method first written for one
// project at a time (src/shared/promises.ts, scripts/cli/promise.mjs, the
// skill vibegraph-promise and its page docs/guide/PROMISES.html).
//
//   npm run test:promise
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HARMS, KINDS, blindSpots, questionsFor, readPromises, promisesFor } from "../src/shared/promises.ts";
import { runPromise } from "../scripts/cli/promise.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";

const home = process.cwd();
let tmp, fleet, bare;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-promise-"));
  process.env.VG_CACHE_DIR = join(tmp, "cache");
  fleet = join(tmp, "fleet"); bare = join(tmp, "bare");
  cpSync("examples/fleet-telemetry", fleet, { recursive: true });
  mkdirSync(bare);
  writeFileSync(join(bare, "README.md"), "# Shop\n\nA failed report is\nnever charged for.\n");
});
after(() => { process.chdir(home); delete process.env.VG_CACHE_DIR; rmSync(tmp, { recursive: true, force: true }); });
const at = (dir, ...args) => { process.chdir(dir); try { return runPromise(args, { CLAUDECODE: "1" }); } finally { process.chdir(home); } };

const x = (label, effectKind, effectOp, file = "a.py") => ({ id: label, kind: "external", label, effectKind, effectOp, preview: null, irNodeId: null, file });
const harms = (externals, asked = false) => questionsFor({ externals, interface: {} }, { asked }).map((q) => q.harm);

test("each question comes from a fact, and no fact raises none", () => {
  assert.deepEqual(harms([]), []);
  assert.deepEqual(harms([x("conn.close", "db"), x("conn.commit", "db"), x("shutil.which", "subprocess"), x("json.dumps", null)]), [], "plumbing changes nothing a person sees");
  assert.deepEqual(harms([x("conn.execute", "db", "read")]), ["wrong"]);
  assert.deepEqual(harms([x("conn.execute", "db", "read")], true), ["exposed", "wrong"], "only a request from outside can be another person's");
  assert.deepEqual(harms([x("requests.post", "http")]), ["lost", "stuck"]);
  const two = questionsFor({ externals: [x("conn.execute", "db", "write"), x("requests.post", "http")], interface: {} }, { asked: false });
  assert.equal(two[0].kind, "order");
  assert.match(two[0].ask, /in 2 places/);
  assert.deepEqual(two[0].because, ["conn.execute in a.py", "requests.post in a.py"]);
});

test("an order, a payment, a message or a paid model call is asked about by its name; finding a path is not", () => {
  const byName = (label) => ({ ...x(label, null), kind: "dynamic" });
  const act = questionsFor({ externals: [x("open", "fs", "write"), byName("broker.client.submit_order")], interface: {} }, { asked: false });
  assert.deepEqual(act.map((q) => q.harm), ["lost", "stuck"]);
  assert.deepEqual(act[0].because, ["broker.client.submit_order in a.py [read by its name]", "open in a.py"], "the order comes first, and says how it was read");
  for (const l of ["gateway.charge", "stripe.refunds.refund", "broker().notify", "mailer.sendMail", "client.messages.create", "shop.placeOrder", "bus.publish"]) assert.deepEqual(harms([byName(l)]), ["lost", "stuck"], l);
  for (const l of ["res.send", "display.show", "payload.get", "pool.submit", "cancelAnimationFrame", "sender.name"]) assert.deepEqual(harms([byName(l)]), [], l);
  assert.deepEqual(harms([x("out.mkdir", "fs", "write"), x("path.exists", "fs", "read"), x("dirname", "subprocess"), x("date", "subprocess"), x("requests.Session", "http")]), []);
});

test("where the facts stop is said, not passed over", () => {
  const d = (label, how) => ({ ...x(label, null), kind: "dynamic", tool: how ? { tool: "t", how } : null });
  const b = blindSpots({ externals: [d("fn"), d("log"), d("getattr", "builtin"), d("desk.settle_all"), d("desk.settle_all"), d("row.get"), d("frame.reset_index"), d("gateway.charge")] },
    { at: (y) => y.label, ours: (m) => ["settle_all", "get"].includes(m) });
  assert.deepEqual(b, { chosen: ["fn"], untyped: ["desk.settle_all"], methods: ["settle_all"] });

  const shop = join(tmp, "shop"); mkdirSync(shop);
  writeFileSync(join(shop, "orders.py"), "class Desk:\n    def __init__(self, gateway):\n        self.gateway = gateway\n\n    def settle_all(self):\n        self.gateway.charge(1)\n\n\ndef buy(desk, item):\n    open('orders.log', 'a').write(item)\n    desk.gateway.submit_order(item)\n");
  writeFileSync(join(shop, "main.py"), "import sys\n\n\ndef cmd_buy(a):\n    from orders import buy\n    return buy(None, a)\n\n\ndef main():\n    fn = {'buy': cmd_buy}[sys.argv[1]]\n    return fn(sys.argv[2])\n\n\nif __name__ == '__main__':\n    main()\n");
  const r = at(shop, "ask", "main.py:main");
  assert.equal(r.exitCode, 0, r.text);
  assert.match(r.text, /no question raised[\s\S]*does not mean nothing can go wrong/);
  assert.match(r.text, /runs something chosen while running: fn \(main\.py:\d+\)/);
  assert.match(r.text, /Ask about these too[^\n]*: orders\.py/);
  assert.match(at(shop, "ask", "orders.py").text, /because it calls desk\.gateway\.submit_order \(orders\.py:11\) \[read by its name\]/);
});

test("ask on real code: what a person starts comes first, each question names its call and line", () => {
  const r = at(fleet, "ask", "telemetry/storage.py");
  assert.equal(r.exitCode, 0, r.text);
  assert.match(r.text.split("\n")[0], /\(route\)$/);
  assert.match(r.text, /because it calls conn\.\S+ \(telemetry\/storage\.py:\d+\)/);
  assert.match(r.text, /more entry points run this/);
  assert.match(r.text, /questions, not findings/);
  assert.equal(at(fleet, "ask", "telemetry/nothing_here.py").exitCode, 1);
  assert.ok(!existsSync(join(fleet, ".vibegraph", "promises.json")), "asking writes nothing");
});

test("a promise about a route is found from the helper file it runs", () => {
  const add = at(fleet, "add", "--entry", "telemetry/app.py:ingest_route", "--kind", "completeness", "--harm", "lost", "--text", "Every reading sent is stored, or named as refused.", "--wrong", "A batch is half stored and answers 202.");
  assert.equal(add.exitCode, 0, add.text);
  assert.match(add.text, /guess until a person confirms/);
  assert.match(at(fleet, "list", "--for", "telemetry/storage.py").text, /p1 {2}Every reading sent/);
  assert.match(at(fleet, "list", "--for", "codec/main.cpp").text, /No promise names/);
  assert.match(at(fleet, "ask", "telemetry/storage.py").text, /Promises already made here:\n {2}p1/);
});

test("a person owns the intent and the confirming; a quote must be in the file", () => {
  for (const s of ["intent", "confirm", "drop"]) assert.equal(personOnlyStep("promise", [s]), `promise ${s}`);
  for (const s of ["ask", "add", "pick", "owes", "gaps", "rulings", "wide", "match", "close", "report"]) assert.equal(personOnlyStep("promise", [s]), null);
  const base = ["add", "--kind", "condition", "--harm", "lost", "--text", "A failed report costs nothing.", "--wrong", "Charged, no report.", "--ref", "README.md:3"];
  assert.match(at(bare, ...base, "--quote", "Reports are free").text, /the quote is not in README\.md:3/);
  assert.equal(at(bare, ...base, "--quote", "A failed report is never charged for.").exitCode, 0, "a line break in the document does not matter");
  const p = JSON.parse(readFileSync(join(bare, ".vibegraph", "promises.json"), "utf8")).promises;
  assert.deepEqual(p.map((y) => [y.id, y.decision, y.by, y.origin]), [["p1", "proposed", "agent", "forward"]]);
  assert.match(at(bare, "add", "--kind", "speed", "--harm", "lost", "--text", "a", "--wrong", "b").text, /--kind must be one of/);
});

test("the record is made before the fix and never rewritten", () => {
  const m = at(bare, "match", "--bug", "charged for a failed report", "--verdict", "named", "--promise", "p1");
  assert.equal(m.exitCode, 0, m.text);
  const { id } = JSON.parse(m.text.split("\n")[0]);
  assert.equal(at(bare, "match", "--bug", "b", "--verdict", "named", "--promise", "p9").exitCode, 2);
  assert.equal(at(bare, "match", "--bug", "b", "--verdict", "missed", "--promise", "p1").exitCode, 2);
  assert.equal(at(bare, "close", "--id", id, "--commit", "abc", "--siblings", "-1").exitCode, 2);
  assert.equal(at(bare, "close", "--id", id, "--commit", "abc", "--siblings", "2").exitCode, 0);
  assert.match(at(bare, "close", "--id", id, "--commit", "abc", "--siblings", "2").text, /already closed/);
  assert.match(at(bare, "report").text, /1 bugs recorded, 1 closed\nnamed beforehand: 1 \(0 by a confirmed promise, 1 by one written before any bug\)/);
});

test("a session chooses a few, and works from those and the decisions near them", () => {
  const dir = join(tmp, "shelf"); mkdirSync(join(dir, ".vibegraph"), { recursive: true });
  const p = (id, text, wrong = null) => ({ id, text, wrong, entry: null, kind: "value", harm: "wrong", where: [], origin: "forward", decision: "confirmed" });
  writeFileSync(join(dir, ".vibegraph", "promises.json"), JSON.stringify({ version: "1", intent: "Lend books.", promises: [
    p("p1", "A book past its return date is never listed as available.", "It is offered while overdue."), p("p2", "Nobody sees another reader's loans."), p("p3", "A fine is charged once."), p("p4", "A notice names the right branch.")] }));
  writeFileSync(join(dir, "decisions.md"), "# Notes\n\nThe logo is blue.\n\nRuled 2026-01-05: a reference book past its return date stays listed as available, because it never leaves the building.\n\nWe agreed the lift is slow.\n");
  const pick = at(dir, "pick").text;
  assert.match(pick, /Lend books\.\n\nChoose at most 3[\s\S]*p1 {2}A book past/);
  assert.ok(!pick.includes("overdue"), "one line each");
  assert.match(pick, /Often none fits[\s\S]*p4/);
  const m = at(dir, "match", "--bug", "an overdue book is offered", "--verdict", "named", "--promise", "p1,p4");
  const [row, ...brief] = m.text.split("\n");
  assert.deepEqual([JSON.parse(row).direction, JSON.parse(row).also], ["p1", ["p4"]]);
  assert.match(brief.join("\n"), /by every route[\s\S]*p1 {2}A book[\s\S]*It is offered while overdue[\s\S]*p4/);
  assert.match(brief.join("\n"), /the decision stands[\s\S]*decisions\.md:5 {2}Ruled 2026-01-05/);
  assert.ok(!brief.join("\n").includes("another reader"), "what was not chosen is left out");
  assert.ok(!brief.join("\n").includes("the lift"), "a decision about something else is left out");
  assert.equal(at(dir, "match", "--bug", "b", "--verdict", "near", "--promise", "p1,p2,p3,p4").exitCode, 2);
  // a feature: the same choosing, and what it prints is about what the request leaves out
  assert.match(at(dir, "pick", "--feature").text, /about to build could break[\s\S]*Next: promise owes[\s\S]*p4 {2}A notice/);
  const owes = at(dir, "owes", "p1,p3").text;
  assert.match(owes, /request does not say this[\s\S]*p1 {2}A book[\s\S]*It is offered while overdue[\s\S]*p3 {2}A fine[\s\S]*decisions\.md:5[\s\S]*test that case/);
  assert.ok(!owes.includes("another reader") && !owes.includes("every other place"));
  assert.equal(at(dir, "owes").exitCode, 2);
  assert.equal(at(dir, "owes", "p9").exitCode, 2);
  assert.equal(at(dir, "owes", "p1,p2,p3,p4").exitCode, 2);
  assert.equal(at(dir, "match", "--bug", "b", "--verdict", "near", "--promise", "p1,p9").exitCode, 2);
  assert.equal(at(dir, "match", "--bug", "b", "--verdict", "missed").text.trim().split("\n").length, 1, "missed gives no promise to work from");
  assert.match(at(dir, "rulings", "p1").text, /decisions\.md:5/);
  assert.match(at(dir, "rulings", "the weather in spring").text, /not proof that nobody decided it/);
  assert.match(at(dir, "add", "--text", "A book past its return date is never offered.", "--wrong", "w", "--kind", "value", "--harm", "wrong").text, /wide enough\?[\s\S]*decisions\.md:5/);
});

test("gaps are the places people start that no promise names", () => {
  const before = at(fleet, "gaps").text;
  assert.match(before, /^\d+ of \d+ things a person or a timetable starts/);
  const open = (t) => { const [, n, all] = /^(\d+) of (\d+)/.exec(t); return all - n; };
  assert.equal(at(fleet, "add", "--entry", "telemetry/app.py:ingest_route", "--kind", "value", "--harm", "stuck", "--text", "A", "--wrong", "B").exitCode, 0);
  const f = JSON.parse(readFileSync(join(fleet, ".vibegraph", "promises.json"), "utf8"));
  writeFileSync(join(fleet, ".vibegraph", "promises.json"), JSON.stringify({ ...f, promises: [] }));
  assert.ok(open(at(fleet, "gaps").text) > open(before), "taking the promises away opens gaps");
  assert.match(at(fleet, "gaps").text, /No promise says what would be: wrong .*exposed/);
  writeFileSync(join(fleet, ".vibegraph", "promises.json"), JSON.stringify({ version: "1", intent: null, promises: [{ id: "p1", text: "A" }] }));
  assert.ok(!at(fleet, "gaps").text.includes("No promise says"), "a promise that does not say how it fails is not counted as a gap");
});

test("a directions file written by hand before the command is read, and never written", () => {
  const dir = join(tmp, "earlier"); mkdirSync(join(dir, "direction-truth"), { recursive: true });
  const raw = JSON.stringify({ intent: { text: "Reports people can trust." }, threads: [{ id: "t1", entry: "app/report.py:make", directions: [{ id: "t1.d1", kind: "value", text: "Totals match.", where: ["app/sum.py:add"], failure: { wrongResult: "Off by 1,000." }, origin: "forward", decision: "confirmed" }] }] });
  const file = join(dir, "direction-truth", "directions.json"); writeFileSync(file, raw);
  assert.match(at(dir, "list").text, /Reports people can trust\.\n\nt1\.d1 {2}Totals match\.\n {6}broken looks like: Off by 1,000\./);
  assert.match(at(dir, "add", "--text", "a", "--wrong", "b", "--kind", "value", "--harm", "wrong").text, /Change it there/);
  assert.equal(at(dir, "match", "--bug", "b", "--verdict", "near", "--promise", "t1.d1").exitCode, 0);
  assert.equal(readFileSync(file, "utf8"), raw);
  assert.ok(existsSync(join(dir, "direction-truth", "fix-ledger.jsonl")));
  const f = readPromises(JSON.parse(raw));
  assert.deepEqual(promisesFor(f.promises, ["app/sum.py"], []).map((p) => p.via), ["direct"]);
  assert.throws(() => readPromises({ promises: [{ id: "p1", text: "a" }, { id: "p1", text: "b" }] }), /two promises/);
});

test("the skill and the page say what the code says, and name no project", () => {
  const skill = readFileSync("scripts/cli/claude-skills/vibegraph-promise/SKILL.md", "utf8");
  const page = readFileSync("docs/guide/PROMISES.html", "utf8");
  for (const [h, t] of Object.entries(HARMS)) if (h !== "other") { assert.ok(skill.includes(`**${h}**: ${t}`), h); assert.ok(page.includes(t), `page: ${h}`); }
  for (const t of ["is that reported, or swallowed and called done?", "is every try counted and paid for, and the result sent once?", "what was spent or changed, and not recorded?"]) { assert.ok(skill.includes(t), t); assert.ok(page.includes(t[0].toUpperCase() + t.slice(1)), `page: ${t}`); }
  for (const t of Object.values(KINDS)) assert.ok(page.includes(t), `page: ${t}`);
  const src = readFileSync("src/shared/promises.ts", "utf8");
  for (const [, q] of src.matchAll(/ask: "([^"]+)"/g)) assert.ok(page.includes(q), `page question: ${q}`);
  assert.ok(!/https?:\/\//.test(page.replaceAll("http://www.w3.org/2000/svg", "")), "the page loads nothing");
});
