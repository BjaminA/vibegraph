// WHAT THE CANDIDATE PREVIEW SAYS IN FIXED WORDS, checked
// against the finished view: why something is shared, a start or unassigned,
// what a boundary's one line says, what a subsystem and a cycle are, and the
// printed limits. Every form is checked from the evidence, on every fixture
// project and src, for both methods, and a form not known here fails. The
// reasons of a component are checked in test/arch_candidates_report.test.mjs.
//
//   npm run test:arch-candidates
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { renderCandidates } from "../scripts/cli/architecture_candidates.mjs";
import { buildCandidates } from "../src/server/arch_candidates.ts";
import { CANDIDATE_LIMITS } from "../src/server/arch_candidates_types.ts";
import { built, everyProject, facts, op } from "./helpers/candidate_facts.mjs";

let every;
before(() => { every = everyProject(); });

const JOINS = ["call", "import"], HOPS = ["launch", "crossing"];
const NOT_COUNTED = /\. Not counted: (\d+) lines? in tests, generated code or a start, or marked as not used to join$/;
const count = (map, k) => map.set(k, (map.get(k) ?? 0) + 1);

/** The finished view read back: which components hold a piece of code. */
function reader({ view: v, evidence: ev, graph: g, partition: part }) {
  const home = new Map(), into = Map.groupBy(ev.edges, (e) => e.to), from = Map.groupBy(ev.edges, (e) => e.from);
  const put = (u, c) => (home.get(u) ?? home.set(u, new Set()).get(u)).add(c);
  for (const c of v.components) for (const m of c.modules) for (const s of m.symbols) put(s, c.id);
  // a file's top-level code is no symbol of the view: it is where the rest of its group is
  const roots = new Map();
  for (const b of g.blocks) if (!g.followers.has(b.id)) for (const r of part.also.get(b.id) ?? [part.group.get(b.id)]) (roots.get(r) ?? roots.set(r, []).get(r)).push(...b.units);
  for (const units of roots.values()) {
    const at = units.filter((u) => home.has(u)).flatMap((u) => [...home.get(u)]);
    for (const u of units) if (ev.units.get(u).kind === "remainder") for (const c of new Set(at)) if (units.every((x) => ev.units.get(x).kind === "remainder" || home.get(x)?.has(c))) put(u, c);
  }
  const shared = new Set(v.shared.flatMap((s) => s.symbols)), starting = new Set(v.wiring.flatMap((w) => w.symbols));
  // a program is module-level code that is an entry point, and one with nothing beside it can be a component alone
  for (const c of v.components) for (const e of c.entryPoints) if (ev.units.has(e)) put(e, c.id);
  return { v, ev, g, part, home, into, from, shared, starting, follower: (u) => !!ev.units.get(u)?.follower, pieceOf: (u) => g.blockOf.get(u) };
}

/** "5 pieces of code use it: 4 in 2 components, the most in one being 3, and 1 in no component", from the lines of the record itself. */
function spreadOf(r, verb, lines) {
  const counted = lines.filter((e) => !e.notJoining && !r.follower(e.from) && !r.starting.has(e.from));
  const pieces = new Set(counted.map((e) => r.pieceOf(e.from))), per = new Map();
  let outside = 0;
  for (const p of pieces) {
    const at = new Set(r.g.blocks[p].units.flatMap((u) => [...(r.home.get(u) ?? [])]));
    if (!at.size) outside++;
    for (const c of at) count(per, c);
  }
  const n = pieces.size, k = n - outside, all = n === 1 ? `1 piece of code ${verb}s it` : `${n} pieces of code ${verb} it`;
  const said = !n ? `no piece of code ${verb}s it` : !k ? `${all}, in no component`
    : `${all}: ${k} in ${per.size === 1 ? "one component" : `${per.size} components, the most in one being ${Math.max(...per.values())}`}${outside ? `, and ${outside} in no component` : ""}`;
  return { said, left: lines.length - counted.length };
}

function checkShared(id, r, seen) {
  for (const s of r.v.shared) {
    const said = `${id}, ${s.symbols}: ${s.reason}`, store = s.kind === "store";
    const { said: right, left } = spreadOf(r, store ? "write" : "use", s.evidence);
    assert.equal(Number(NOT_COUNTED.exec(s.reason)?.[1] ?? 0), left, said);
    const clauses = s.reason.replace(NOT_COUNTED, "").split("; ");
    assert.equal(clauses.pop(), right, said);
    count(seen, right.replace(/\d+/g, "N"));
    const blocks = [...new Set(s.symbols.map(r.pieceOf))], names = (b) => { const us = r.g.blocks[b].units; return blocks.length === 1 ? "it" : us.length === 1 ? us[0] : `${us.slice(0, 3).join(", ")}${us.length > 3 ? ` and ${us.length - 3} more` : ""} (one piece of code)`; };
    for (const clause of clauses) {
      const wraps = /^(.+) is in a file that wraps an outside tool, and touches no store itself$/.exec(clause);
      const most = /^(\d+) of the (\d+) pieces of code that use any other use (.+), starts counted, and the evidence shows it reaching no store$/.exec(clause);
      assert.ok(wraps || most, `${said}\n  a clause this test does not check: ${clause}`);
      const b = blocks.find((x) => names(x) === (wraps?.[1] ?? most[3]));
      assert.notEqual(b, undefined, said);
      if (wraps) {
        count(seen, "wraps");
        assert.ok(r.g.blocks[b].files.every((f) => r.ev.wrappers.has(f)), said);
        assert.ok(!r.ev.edges.some((e) => r.g.blocks[b].units.includes(e.from) && r.ev.stores.has(e.to)), said);
      } else {
        count(seen, "most use it");
        const uses = r.ev.edges.filter((e) => !e.notJoining && r.ev.units.has(e.to) && !r.follower(e.from) && !r.follower(e.to) && r.pieceOf(e.from) !== r.pieceOf(e.to));
        assert.deepEqual([Number(most[1]), Number(most[2])], [new Set(uses.filter((e) => r.pieceOf(e.to) === b).map((e) => r.pieceOf(e.from))).size, new Set(uses.map((e) => r.pieceOf(e.from))).size], said);
        const reach = new Set([b]);
        for (const x of reach) for (const e of uses) if (r.pieceOf(e.from) === x) reach.add(r.pieceOf(e.to));
        assert.ok(![...r.ev.stores.values()].some((st) => [...st.writers, ...st.readers].some((u) => reach.has(r.pieceOf(u)))), said);
      }
    }
  }
}

function checkStarts(id, r, seen) {
  for (const w of r.v.wiring) {
    const said = `${id}, ${w.symbols}: ${w.reason}`, right = [];
    const files = new Set(w.evidence.filter((e) => e.notJoining?.startsWith("it hooks up") && !r.follower(e.to)).map((e) => r.ev.units.get(e.to).file));
    for (const f of files) assert.ok([...r.ev.units.values()].some((u) => u.file === f && u.entry), `${said}: ${f} has an entry point`);
    if (files.size) right.push(files.size === 1 ? "it imports or calls code in 1 file that has entry points of its own" : `it imports or calls code in ${files.size} files that have entry points of their own`);
    const own = new Set(w.symbols.map(r.pieceOf)), used = new Set(w.evidence.filter((e) => !e.notJoining && r.ev.units.has(e.to) && !r.follower(e.to)).map((e) => r.pieceOf(e.to)));
    const only = [...used].filter((b) => r.g.blocks[b].units.flatMap((u) => r.into.get(u) ?? []).every((e) => e.notJoining || r.follower(e.from) || own.has(r.pieceOf(e.from)) || r.pieceOf(e.from) === b));
    if (only.length) right.push(`by the lines that can join code, it is the only user of ${only.length} piece${only.length === 1 ? "" : "s"} of code kept apart from it`);
    assert.equal(w.reason, right.join("; "), said);
    for (const x of right) count(seen, x.replace(/\d+/g, "N"));
  }
}

const TIED = /^the evidence ties it to nothing but (.+)$/;
/** Everything the evidence ties these units to, in the words the view uses. */
function tiesOf(r, units) {
  const own = new Set(units), out = new Set();
  for (const e of units.flatMap((u) => [...(r.from.get(u) ?? []), ...(r.into.get(u) ?? [])])) {
    const other = own.has(e.from) ? e.to : e.from;
    if (own.has(other)) continue;
    out.add(e.type === "read" ? "what it reads" : e.type === "shared-write" ? "what it writes with other code" : HOPS.includes(e.type) ? "a start or a call between programs"
      : r.follower(other) ? "tests or generated code" : r.home.has(other) ? "code in a component" : r.shared.has(other) ? "shared code" : r.starting.has(other) ? "starting code" : "unassigned code");
  }
  return out;
}
function checkUnassigned(id, r, seen) {
  const listed = new Set(r.v.unassigned.map((u) => u.id));
  const check = ({ id: what, reason }, units, aside) => {
    const said = `${id}, ${what}: ${reason}`, ties = tiesOf(r, units), told = TIED.exec(reason)?.[1];
    count(seen, reason.replace(/\d+/g, "N").replace(/ \([^)]*\)/g, ""));
    if (!told) { assert.equal(reason, `no call, import or store ties it to any other code the parsers read. Not counted: ${aside}`, said); return assert.equal(ties.size, 0, said); }
    assert.deepEqual(told.replace(/ \([^)]*\)/g, "").split(/, | and /).sort(), [...ties].sort(), said);
  };
  const SYMBOL = "a use by its own file's top-level code, and a call the parser could not link";
  for (const u of r.v.unassignedSymbols) check(u, [u.id], SYMBOL);
  for (const u of r.v.unassigned) {
    const said = `${id}, ${u.id}: ${u.reason}`, units = [...r.ev.units.values()].filter((x) => x.file === u.id);
    if (!units.length) {
      const unit = r.ev.unitOfEntry.get(u.id), at = r.ev.units.get(unit);
      if (!at) assert.equal(u.reason, "no file the parsers read holds it", said);
      else if (at.follower) { assert.equal(u.reason, `it is in ${at.follower === "test" ? "a test file" : "generated code"} that is in no component`, said); assert.ok(listed.has(at.file), said); }
      else check(u, [unit], SYMBOL);
      continue;
    }
    const named = units.filter((x) => x.kind !== "remainder"), ids = units.map((x) => x.id);
    const inside = /^(\d+) of its (\d+) functions and classes (?:is|are) in a component, which is not most of them$/.exec(u.reason);
    if (units[0].follower) {
      const near = new Set(ids.flatMap((x) => [...(r.from.get(x) ?? []).map((e) => e.to), ...(r.into.get(x) ?? []).map((e) => e.from)]).filter((x) => r.home.has(x))), per = new Map();
      for (const x of near) for (const c of r.home.get(x)) count(per, c);
      const kind = units[0].follower === "test" ? "a test file" : "generated code";
      assert.equal(u.reason, `${kind}: ${near.size ? "no one component holds more than half of the code in components that it is tied to" : "the evidence ties it to no code in a component"}`, said);
      assert.ok([...per.values()].every((n) => n <= near.size / 2), said);
      count(seen, u.reason);
    } else if (u.reason === "it defines tables that no one component keeps all of") {
      const tables = [...r.ev.stores].filter(([, s]) => s.definedBy.has(u.id)).map(([s]) => s);
      assert.ok(tables.length && !r.v.components.some((c) => tables.every((t) => c.stores.includes(t))), said);
      count(seen, u.reason);
    } else if (inside) {
      assert.deepEqual([Number(inside[1]), Number(inside[2])], [named.filter((x) => r.home.has(x.id)).length, named.length], said);
      assert.ok(inside[1] > 0 && inside[1] <= named.length / 2, said);
      count(seen, "some of its symbols");
    } else { assert.ok(!named.some((x) => r.home.has(x.id)), said); check(u, ids, "a call the parser could not link"); }
  }
}

function checkBoundaries(id, r, seen) {
  const component = new Map(r.v.components.map((c) => [c.id, c])), record = new Map([...r.v.shared.map((s) => [s.id, s]), ...r.v.wiring.map((w) => [w.symbols[0], w])]);
  for (const b of r.v.boundaries) {
    const said = `${id}, ${b.a} | ${b.b}: ${b.reason}`, [a, z] = [component.get(b.a), component.get(b.b)];
    const lines = (types) => b.crossing.filter((e) => types.includes(e.type)), works = lines(["read", "shared-write"]), stores = [...new Set(works.map((e) => e.to))].sort();
    for (const e of works) assert.ok([a, z].some((c) => c.stores.includes(e.to)), `${said}: ${e.to} is kept by a side`);
    assert.equal(lines([...JOINS, ...HOPS]).length + works.length, b.crossing.length, said);
    const some = (n, one, many) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
    const crosses = [...some(lines(JOINS).length, "call or import", "calls or imports"), ...some(works.length, `read or write of a store the other side keeps (${stores.join(", ")})`, `reads or writes of a store the other side keeps (${stores.join(", ")})`), ...some(lines(HOPS).length, "start, HTTP call or tool call", "starts, HTTP calls or tool calls")];
    let rest = b.reason;
    const take = (x) => { assert.ok(rest.startsWith(x), `${said}\n  expected next: ${x}\n  found: ${rest}`); rest = rest.slice(x.length); };
    take(crosses.length ? `What crosses: ${crosses.join("; ")}. ` : "No line of evidence crosses. ");
    const both = a.overlapping.filter((u) => z.overlapping.includes(u) && r.home.get(u).has(b.b));
    if (both.length) take(`Both sides hold ${both.join(", ")}, and a line between that and either side is not counted as crossing. `);
    if (b.shared.length) {
      const names = b.shared.map((m) => { const x = record.get(m.ref); return m.kind === "start" ? `the start ${m.ref}` : `${x.symbols.slice(0, 2).join(", ")}${x.symbols.length > 2 ? ` and ${x.symbols.length - 2} more` : ""}`; });
      take(`Both sides meet in ${names.slice(0, 4).join("; ")}${names.length > 4 ? `; and ${names.length - 4} more, each listed with this boundary` : ""}. `);
    }
    const inside = (c) => c.evidence.filter((e) => !e.notJoining).length;
    take(`Lines inside that can join code: ${inside(a)} in the first, ${inside(z)} in the second`);
    assert.equal(rest, "", said);
    for (const x of crosses) count(seen, x.replace(/^\d+ /, "").replace(/ \(.*/, ""));
    if (!crosses.length) count(seen, "nothing crosses");
  }
}

/** Subsystems and cycles: each printed sentence against the lines it is about. */
function checkGroups(id, r, seen) {
  for (const s of r.v.subsystems ?? []) {
    assert.equal(s.reason, "calls or imports link each of them to at least one other here");
    for (const c of s.components) assert.ok(r.v.boundaries.some((b) => [b.a, b.b].includes(c) && s.components.includes(b.a) && s.components.includes(b.b) && b.crossing.some((e) => JOINS.includes(e.type) && !e.notJoining)), `${id}: ${c} in ${s.id}`);
    count(seen, "a subsystem");
  }
  for (const c of r.v.cycles) {
    // the lines lead from each member's piece to every other
    const next = Map.groupBy(c.evidence, (e) => e.from.split(":")[0]), files = new Set(c.members.map((m) => m.split(":")[0]));
    const start = c.evidence[0].from.split(":")[0], reach = new Set([start]);
    if (files.size > 1) { for (const f of reach) for (const e of next.get(f) ?? []) reach.add(e.to.split(":")[0]); assert.deepEqual([...reach].sort(), [...files].sort(), `${id}: a circle`); }
    count(seen, "a cycle");
  }
  const rule = r.v.followers?.rule;
  if (rule) {
    assert.equal(rule, "a test or generated file is accounted for whole, so its functions and classes are not listed here: the file is listed with a component's tests or generated code, or under unassigned with the reason");
    assert.ok(!r.v.unassignedSymbols.some((u) => r.follower(u.id)), id);
  }
}
function checkAll(id, run, seen = new Map()) {
  const r = reader(run);
  for (const check of [checkShared, checkStarts, checkUnassigned, checkBoundaries, checkGroups]) check(id, r, seen);
  return { v: run.view, text: renderCandidates(run.view) };
}

test("what is said of a shared service, a start, a boundary, a subsystem and unassigned code is true of the finished view, on every fixture project and src, for both methods", (t) => {
  for (const method of [0, 1]) {
    const seen = new Map();
    for (const [id, { runs }] of every) checkAll(id, runs[method], seen);
    t.diagnostic(`${["simple", "Leiden"][method]}: ${[...seen].map(([k, n]) => `${k} ${n}`).join(" | ")}`);
    for (const form of ["wraps", "most use it", "nothing crosses", "call or import", "calls or imports", "start, HTTP call or tool call", "read or write of a store the other side keeps", "a subsystem", "a cycle", "some of its symbols"]) assert.ok(seen.get(form), `${method}: ${form}`);
    if (method) assert.ok([...seen.keys()].some((k) => / write it: /.test(k)), "a shared store");
  }
});

// ── forms the projects do not hold, on hand-made code ────────────────────

const entry = (file, fn, kind = "http") => ({ id: `${file}:${fn}`, kind, file, irNodeId: `module/${fn}.fn` });
const writes = (...names) => names.map((p) => ({ table: `t_${p}`, writers: [op(`${p}.ts`, p)], readers: [], migrations: [] }));
const home = (v, file) => v.placements.files[file];

test("a start that hands over to three parts says how many it alone uses, and a shared store says who writes it", () => {
  const start = checkAll("hands over", buildCandidates(facts({ "main.ts": { main: ["a.ts:a", "b.ts:b", "c.ts:c"] }, "a.ts": { a: [] }, "b.ts": { b: [] }, "c.ts": { c: [] } }, { tables: writes("a", "b", "c") })));
  assert.equal(start.v.wiring[0].reason, "by the lines that can join code, it is the only user of 3 pieces of code kept apart from it");
  // two parts that each keep a table of their own write a third
  const tables = [...writes("a", "b"), { table: "both", writers: [op("a.ts", "a"), op("b.ts", "b")], readers: [op("r.ts", "r")], migrations: [] }];
  const store = checkAll("shared store", buildCandidates(facts({ "a.ts": { a: [] }, "b.ts": { b: [] }, "r.ts": { r: [] } }, { tables })));
  assert.equal(store.v.shared.find((s) => s.kind === "store").reason, "2 pieces of code write it: 2 in 2 components, the most in one being 1. Not counted: 1 line in tests, generated code or a start, or marked as not used to join");
});

test("a service that is shared although one part holds most of its users says how many that part holds", () => {
  // three standing parts use it, and one of them from three files
  const files = { "a.ts": { a: ["h.ts:h", "a1.ts:x", "a2.ts:y"] }, "a1.ts": { x: ["h.ts:h"] }, "a2.ts": { y: ["h.ts:h"] }, "b.ts": { b: ["h.ts:h"] }, "c.ts": { c: ["h.ts:h"] }, "h.ts": { h: [] } };
  const { v } = checkAll("one uses it most", buildCandidates(facts(files, { tables: writes("a", "b", "c") })));
  assert.match(v.shared.find((s) => s.files.includes("h.ts")).reason, /; 5 pieces of code use it: 5 in 3 components, the most in one being 3$/);
});

test("unassigned code says what it is tied to, for a test, generated code, table definitions and an entry point no file holds", () => {
  const files = { "a.ts": { a: ["h.ts:h"] }, "b.ts": { b: ["h.ts:h"] }, "c.ts": { c: ["h.ts:h"] }, "h.ts": { h: [] }, "gen.ts": { g: [] }, "lone.test.ts": { t: [] }, "two.test.ts": { t2: ["a.ts:a", "b.ts:b"] }, "schema.ts": { s: [] }, "only.ts": { o: ["h.ts:h"] } };
  const tables = writes("a", "b", "c").map((t) => ({ ...t, migrations: [{ file: "schema.ts", nodeId: "module", line: 1, store: null }] }));
  const { v } = checkAll("unassigned", buildCandidates(facts(files, { tables, generated: ["gen.ts"], entryPoints: [{ id: "lost", kind: "http", file: "gone.ts", irNodeId: "module" }, entry("two.test.ts", "t2", "test")] })));
  const why = Object.fromEntries([...v.unassigned, ...v.unassignedSymbols].map((u) => [u.id, u.reason]));
  assert.equal(why.lost, "no file the parsers read holds it");
  assert.equal(why["two.test.ts:t2"], "it is in a test file that is in no component");
  assert.match(why["two.test.ts"], /^a test file: no one component holds more than half/);
  assert.equal(why["lone.test.ts"], "a test file: the evidence ties it to no code in a component");
  assert.equal(why["gen.ts"], "generated code: the evidence ties it to no code in a component");
  assert.equal(why["schema.ts"], "it defines tables that no one component keeps all of");
  assert.equal(why["only.ts:o"], "the evidence ties it to nothing but shared code");
});

test("two sides that hold the same code say so, since a line of it is not counted as crossing", () => {
  // d writes one table with a and another with b, and each of those keeps a table of its own: d is claimed by both
  const files = { "a.ts": { a: ["log.ts:log"] }, "b.ts": { b: ["log.ts:log"] }, "c.ts": { c: ["log.ts:log"] }, "d.ts": { d: [] }, "log.ts": { log: [] } };
  const tables = [...writes("a", "b", "c"), ...["a", "b"].map((p) => ({ table: `with_${p}`, writers: [op(`${p}.ts`, p), op("d.ts", "d")], readers: [], migrations: [] }))];
  const { v } = checkAll("overlap", buildCandidates(facts(files, { tables })));
  const [a, b] = v.components.filter((c) => c.overlapping.length);
  assert.ok(a.overlapping.includes("d.ts:d") && b.overlapping.includes("d.ts:d"));
  const pair = v.boundaries.find((x) => [x.a, x.b].includes(a.id) && [x.a, x.b].includes(b.id));
  assert.match(pair.reason, /Both sides hold d\.ts:d, d\.ts:module, and a line between that and either side is not counted as crossing/);
});

test("a cycle not joined and a walk that stopped are printed with what is known", () => {
  const ring = Object.fromEntries([0, 1, 2, 3].map((i) => [`r${i}.ts`, { [`f${i}`]: [`r${(i + 1) % 4}.ts:f${(i + 1) % 4}`] }]));
  const circle = checkAll("ring", buildCandidates(facts(ring)));
  assert.equal(circle.v.cycles[0].keptWhole, false);
  assert.ok(circle.text.includes("    it holds more than half of the parts the files were first read as, so it was not joined as one"));
  const chain = { "a.ts": { a: ["b.ts:b"] }, "b.ts": { b: ["c.ts:c"] }, "c.ts": { c: [] } };
  const stopped = renderCandidates(built(facts(chain, { entryPoints: [entry("a.ts", "a")] }), { parameters: { walkUnits: 2 } }));
  assert.ok(stopped.includes("  a.ts:a reaches no other component in the part that was followed  [the walk stopped at its limit]"), stopped.join("\n"));
});

test("each printed limit is true of the method", () => {
  assert.equal(CANDIDATE_LIMITS.length, 6);
  const limit = (i, re) => assert.match(CANDIDATE_LIMITS[i], re);
  limit(1, /each write a store of their own, and share only a helper, can stay apart/);
  const helper = built(facts({ "a.ts": { a: ["h.ts:h"] }, "b.ts": { b: ["h.ts:h"] }, "h.ts": { h: [] } }, { tables: writes("a", "b") }));
  assert.notDeepEqual(home(helper, "a.ts"), home(helper, "b.ts"));
  limit(2, /between files, a read of a store is listed and is not used to join/);
  const tables = [{ table: "t", writers: [op("w.ts", "w")], readers: [op("r.ts", "r")], migrations: [] }];
  const read = built(facts({ "w.ts": { w: [] }, "r.ts": { r: [] } }, { tables }));
  assert.notDeepEqual(home(read, "w.ts"), home(read, "r.ts"));
  assert.ok(read.edges.some((e) => e.type === "read" && e.notJoining));
  // and in one file it is used: hence "between files"
  const here = built(facts({ "w.ts": { w: [], r: [] } }, { tables: [{ ...tables[0], readers: [op("w.ts", "r")] }] }));
  assert.equal(here.components.length, 1);
  assert.deepEqual(here.components[0].modules[0].symbols, ["w.ts:r", "w.ts:w"]);
  limit(3, /a class is one unit, apart from a method that is an entry point/);
  const shop = facts({});
  const method = (n, line) => ({ id: `module/Shop.class/${n}.fn`, type: "function_def", name: n, line, parentId: "module/Shop.class" });
  shop.files["shop.ts"] = { language: "typescript", edges: [], nodes: [{ id: "module/Shop.class", type: "class_def", name: "Shop", line: 1, parentId: null }, method("sell", 2), method("count", 3), method("serve", 4)] };
  shop.entryPoints = [{ id: "shop.ts:serve", kind: "http", file: "shop.ts", irNodeId: "module/Shop.class/serve.fn" }];
  assert.deepEqual([...buildCandidates(shop).evidence.units.keys()].sort(), ["shop.ts:Shop", "shop.ts:module", "shop.ts:serve"]);
  limit(4, /is not in the evidence as a call/);
  const unlinked = facts({ "a.ts": { a: ["b.ts:b"] }, "b.ts": { b: [] } });
  unlinked.files["a.ts"].edges = [];
  assert.deepEqual(built(unlinked).edges, []);
  limit(5, /listed as a launch or a crossing, tests and generated code aside, and by itself it does not join or split/);
  const hop = (file, kind) => ({ kind, entryPointId: "x", file, nodeId: "module/a.fn", line: 1, targets: [{ entryPointId: "b.ts:b" }] });
  const files = { "a.ts": { a: [] }, "b.ts": { b: [] }, "a.test.ts": { a: [] }, "g.ts": { a: [] } }, more = { entryPoints: [entry("b.ts", "b"), entry("a.ts", "a")], generated: ["g.ts"] };
  const plain = built(facts(files, more)), hops = built(facts(files, { ...more, crossings: { all: [hop("a.ts", "http"), hop("a.ts", "command"), hop("a.test.ts", "http"), hop("g.ts", "tool")] } }));
  assert.deepEqual(hops.edges.map((e) => [e.type, e.from]), [["crossing", "a.ts:a"], ["launch", "a.ts:a"]]);
  assert.deepEqual(hops.placements, plain.placements);
});
