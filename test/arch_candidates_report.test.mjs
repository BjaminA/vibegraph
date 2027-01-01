// WHAT THE CANDIDATE VIEW REPORTS, AND WHAT THE PREVIEW PRINTS.
// Every symbol, partly read file and package is named; every edge and every
// boundary has a file and a line that exist, on every fixture project and on
// this repository's src; and the preview prints them, writes nothing and says
// it is experimental. Where the units go is test/arch_candidates.test.mjs, and
// what the preview says of everything but a component is
// test/arch_candidates_prose.test.mjs.
//
//   npm run test:arch-candidates
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { leidenPartition } from "../bench/arch/leiden.mjs";
import { REPO, withCopy } from "../bench/arch/pipeline.mjs";
import { hashMethod, readProtocol } from "../bench/arch/protocol1b.mjs";
import { renderCandidates } from "../scripts/cli/architecture_candidates.mjs";
import { buildCandidates } from "../src/server/arch_candidates.ts";
import { built, everyProject, facts, op } from "./helpers/candidate_facts.mjs";

let every;
before(() => { every = everyProject(); });

// ── nothing goes unnamed ─────────────────────────────────────────────────

test("no symbol is lost, on every fixture project and on this repository's src: each is placed, shared, wiring or listed with a reason", () => {
  let listed = 0, following = 0;
  for (const [id, { runs }] of every) for (const { view: v, evidence } of runs) {
    const placed = new Set([...v.components.flatMap((c) => c.modules.flatMap((m) => m.symbols)), ...v.shared.flatMap((s) => s.symbols), ...v.wiring.flatMap((w) => w.symbols)]);
    const left = new Set(v.unassignedSymbols.map((u) => u.id));
    assert.equal(left.size, v.unassignedSymbols.length, `${id}: no symbol is listed twice`);
    for (const u of v.unassignedSymbols) assert.ok(u.reason, u.id);
    // a test or generated file is accounted for whole, by the rule the view states
    const whole = new Set([...v.components.flatMap((c) => [...c.tests, ...c.generated]), ...v.unassigned.map((u) => u.id)]);
    const symbols = [...evidence.units.values()].filter((u) => u.kind !== "remainder"), followers = symbols.filter((u) => u.follower);
    assert.equal(symbols.length, v.system.symbols);
    for (const u of symbols) {
      if (u.follower) { assert.ok(whole.has(u.file) && !left.has(u.id), `${id}: ${u.id} follows ${u.file}, which is nowhere`); continue; }
      assert.equal(placed.has(u.id), !left.has(u.id), `${id}: ${u.id} is in one of the two, and only one`);
    }
    assert.equal(v.followers?.symbols ?? 0, followers.length);
    assert.equal(v.followers?.files ?? 0, new Set(followers.map((u) => u.file)).size);
    if (v.followers) assert.match(v.followers.rule, /file is listed/);
    listed += left.size; following += followers.length;
  }
  assert.ok(listed && following, "the projects hold both kinds");
  // a function most of whose file is in a component was named nowhere before
  // The example was vet_clinic's units_needed until 2026-12-29. It is called
  // above its own def, and the parser links that call now (issue 002). This one
  // has the same form: its file is in a component and it is not. Its one call,
  // `read_sizes(path).items()`, is at the head of a chain, which is still not linked
  const { view: hostkeep } = every.get("hostkeep").runs[0];
  assert.equal(hostkeep.placements.files["tools/growth.py"].length, 1);
  const why = hostkeep.unassignedSymbols.find((u) => u.id === "tools/growth.py:read_sizes").reason;
  assert.ok(!every.get("vet_clinic").runs[0].view.unassignedSymbols.some((u) => u.id === "clinic/services/dispensing.py:units_needed"), "the old example is placed");
  assert.match(why,/no call, import or store ties it .* a call the parser could not link/);
});

test("a file read only in part is named, with what the parser's own mark says it dropped", () => {
  for (const [id, { facts: f, runs: [{ view: v }] }] of every) {
    assert.deepEqual(v.partlyRead.map((p) => p.id), Object.keys(f.files).filter((x) => f.files[x].degraded).sort(), id);
    for (const p of v.partlyRead) assert.equal(p.reason, f.files[p.id].degraded.note);
  }
  assert.deepEqual(every.get("hostkeep").runs[0].view.partlyRead.map((p) => p.id), ["sql/row_counts.sql"]);
  // a mark with a count alone, with words alone, and with neither: nothing is made up
  const f = facts({ "a.ts": { a: [] }, "b.ts": { b: [] }, "c.ts": { c: [] }, "d.ts": { d: [] } });
  Object.assign(f.files["a.ts"], { degraded: { dropped: 3 } });
  Object.assign(f.files["b.ts"], { degraded: "cut short" });
  Object.assign(f.files["c.ts"], { degraded: true });
  assert.deepEqual(built(f).partlyRead, [{ id: "a.ts", reason: "partly read, 3 construct(s) dropped" }, { id: "b.ts", reason: "cut short" }, { id: "c.ts", reason: "partly read, part of it dropped" }]);
});

test("each file is in the package whose manifest is nearest above it, and a file under none is in no package", () => {
  const MANIFEST = ["package.json", "pyproject.toml", "setup.py", "Cargo.toml", "go.mod", "requirements.txt"];
  const nearest = (root, file) => {
    for (let dir = dirname(file); ; dir = dirname(dir)) {
      if (MANIFEST.some((m) => existsSync(join(REPO, root, dir, m)))) return dir;
      if (dir === ".") return null;
    }
  };
  for (const [id, { root, runs: [{ view: v }] }] of every) {
    const of = new Map(v.packages.flatMap((p) => p.files.map((f) => [f, p.id])));
    assert.equal(of.size, v.packages.reduce((n, p) => n + p.files.length, 0), `${id}: a file is in one package`);
    for (const f of Object.keys(v.placements.files)) assert.equal(of.get(f) ?? null, nearest(root, f), `${id}: ${f}`);
    for (const c of v.components) assert.deepEqual(c.packages, [...new Set(c.modules.flatMap((m) => of.get(m.file) ?? []))].sort());
  }
  const two = every.get("two_programs").runs[0].view;
  assert.deepEqual(two.packages.map((p) => p.id), ["web", "worker"]);
  assert.ok(two.components.some((c) => c.packages.length === 2), "one responsibility over two packages, which they did not split");
  assert.equal(every.get("parcels").runs[0].view.packages.length, 5);
  assert.deepEqual(every.get("hostkeep").runs[0].view.packages, []);
});

test("what is reported moves nothing: without the packages and the marks, every other field is the same", () => {
  const { unassignedSymbols: _s, followers: _f, partlyRead: _p, packages: _k, ...blank } = built(facts({}));
  const earlier = (v) => ({ ...Object.fromEntries(Object.keys({ ...blank, subsystems: 1, boundariesNotListed: 1 }).map((k) => [k, v[k]])), components: v.components.map(({ packages: _, ...c }) => c) });
  for (const [id, { facts: f, runs }] of every) {
    const { packages: _, ...bare } = f;
    const files = Object.fromEntries(Object.entries(f.files).map(([k, { degraded: _d, ...ir }]) => [k, ir]));
    [undefined, leidenPartition()].forEach((partition, i) => assert.deepEqual(earlier(built({ ...bare, files }, { partition })), earlier(runs[i].view), id));
  }
  // and the files that decide where a unit goes are the frozen ones, not declared changes
  const { freeze, laterChanges } = readProtocol(), now = hashMethod().files;
  const deciding = ["src/server/arch_candidates_evidence.ts", "src/server/arch_candidates_blocks.ts", "src/server/arch_candidates_partition.ts", "bench/arch/leiden.mjs", "bench/arch/methods1b.mjs", "bench/arch/score.mjs"];
  for (const file of deciding) {
    assert.equal(now[file], freeze.method.files[file], file);
    assert.ok(!laterChanges.some((c) => c.file === file), file);
  }
  // the other four method files did change after the freeze, and each says why.
  // The boundaries are built from finished placements, so that file places nothing
  const changed = Object.keys(freeze.method.files).filter((f) => now[f] !== freeze.method.files[f]).sort();
  assert.deepEqual(changed, ["src/server/arch_candidates.ts", "src/server/arch_candidates_input.ts", "src/server/arch_candidates_types.ts", "src/server/arch_candidates_view.ts"]);
  assert.deepEqual(laterChanges.map((c) => c.file).sort(), changed);
});

// ── evidence, with a file and a line ─────────────────────────────────────

/** Does this side hold the unit? A file's module-level code has no symbol of its own. */
const holds = (c, id) => c.entryPoints.includes(id) || c.modules.some((m) => m.symbols.includes(id) || id === `${m.file}:module`);
const printed = (e) => `${e.from} -> ${e.to}  (${e.at})`;
const KIND = { code: "shared service", store: "shared store", start: "start" };
/** How a shared service or a start begins in its own section: what a boundary refers to, and every symbol. */
const sectionLine = (kind, r) => (kind === "start" ? `  ${r.symbols.join(", ")}` : `  ${r.id}: ${r.symbols.join(", ")}`);
/** The text of each boundary, by its two sides. */
function boundaryBlocks(lines) {
  const from = lines.findIndex((l) => l.startsWith("Boundaries: ")), out = new Map();
  let block;
  for (const l of lines.slice(from + 1)) {
    const sides = /^ {2}(component:\S+) .* \| (component:\S+) /.exec(l);
    if (sides) out.set(`${sides[1]} ${sides[2]}`, block = []);
    else if (!l) break;
    block?.push(l);
  }
  return new Map([...out].map(([k, ls]) => [k, ls.join("\n")]));
}

test("every edge and every boundary carries evidence with a file and a line of that project", () => {
  let alone = 0, mounted = 0;
  for (const [id, { root, runs }] of every) for (const { view: v } of runs) {
    const length = new Map();
    const linesOf = (file) => length.get(file) ?? length.set(file, existsSync(join(REPO, root, file)) ? readFileSync(join(REPO, root, file), "utf-8").replace(/\n$/, "").split("\n").length : 0).get(file);
    const check = (e) => {
      const [, file, line] = /^(.+):(\d+)$/.exec(e.at) ?? [];
      assert.ok(file && Number(line) >= 1 && Number(line) <= linesOf(file), `${id}: ${e.type} ${e.from} at ${e.at}, which is no line of the project`);
    };
    v.edges.forEach(check);
    v.components.forEach((c) => { c.evidence.forEach(check); assert.ok(c.reasons.length, `${c.id} says why`); });
    const component = new Map(v.components.map((c) => [c.id, c])), text = renderCandidates(v), all = new Set(text), blocks = boundaryBlocks(text);
    assert.equal(blocks.size, v.boundaries.length, `${id}: every boundary is printed`);
    for (const b of v.boundaries) {
      const where = `${id}: ${b.a} | ${b.b}`, block = blocks.get(`${b.a} ${b.b}`);
      b.crossing.forEach(check);
      if (!b.crossing.length) {
        alone++;
        for (const side of ["a", "b"]) assert.ok(b.shared.some((m) => m[side]?.at), `${where} rests only on ${JSON.stringify(b.shared)}, with no file and line for side ${side}`);
      }
      assert.ok(b.reason && Number.isInteger(b.inside.a) && Number.isInteger(b.inside.b));
      for (const e of b.crossing) assert.ok(block.includes(printed(e)), `${where} prints ${e.at}`);
      // everything both sides meet in, each a record of the view
      const met = [...v.shared.filter((s) => s.usedBy.includes(b.a) && s.usedBy.includes(b.b)).map((s) => s.id), ...v.wiring.filter((w) => w.starts.includes(b.a) && w.starts.includes(b.b)).map((w) => w.symbols[0])];
      assert.deepEqual(b.shared.map((m) => m.ref).sort(), met.sort(), `${where} refers to each record both sides meet in`);
      for (const m of b.shared) {
        const record = m.kind === "start" ? v.wiring.find((w) => w.symbols[0] === m.ref) : v.shared.find((s) => s.id === m.ref);
        assert.ok(block.includes(`\n      ${KIND[m.kind]} ${m.ref}\n`), `${where} prints the reference ${m.ref}`);
        assert.ok(all.has(sectionLine(m.kind, record)), `${m.ref} is found by that name above, with all its symbols`);
        for (const [side, c] of [[m.a, component.get(b.a)], [m.b, component.get(b.b)]]) {
          check(side);
          const { of, mounts, ...line } = side;
          assert.ok(record.evidence.some((e) => JSON.stringify(e) === JSON.stringify(line)), `${where}: ${side.at} is a line of ${m.ref}`);
          assert.ok(of >= 1 && of <= record.evidence.length);
          assert.ok(block.includes(printed(side)), `${where} prints ${side.at}`);
          if (mounts) {
            mounted++;
            assert.ok(m.kind === "start" && mounts.length && mounts.every((x) => holds(c, x)), `${where}: ${side.at} hooks up ${mounts}`);
            assert.ok(block.includes(`${side.at})  [not used to join: ${side.notJoining}]  [of this side, that file holds ${mounts.join(", ")}]`), `${where} says that ${mounts} are hooked up`);
          } else assert.ok(holds(c, m.kind === "start" ? side.to : side.from), `${where}: ${side.at} is on the side of ${c.id}`);
        }
      }
    }
  }
  assert.ok(alone > 100, `boundaries with nothing crossing: ${alone}`);
  assert.ok(mounted, "a start that reaches a side only through a file it hooks up");
});

test("a pair that meets in five things or more has every one printed, with all its symbols", () => {
  // three parts that each keep a table, and six services all three use; one service is three functions in a circle
  const files = { "ring.ts": { r0: ["ring.ts:r1"], r1: ["ring.ts:r2"], r2: ["ring.ts:r0"] } };
  for (let s = 0; s < 5; s++) files[`help${s}.ts`] = { [`h${s}`]: [] };
  for (const p of ["a", "b", "c"]) files[`${p}.ts`] = { [p]: ["ring.ts:r0", "ring.ts:r1", ...[0, 1, 2, 3, 4].map((s) => `help${s}.ts:h${s}`)] };
  const v = built(facts(files, { tables: ["a", "b", "c"].map((p) => ({ table: `t_${p}`, writers: [op(`${p}.ts`, p)], readers: [], migrations: [] })) }));
  assert.equal(v.boundaries.length, 3);
  const [b] = v.boundaries, text = renderCandidates(v), block = boundaryBlocks(text).get(`${b.a} ${b.b}`);
  assert.deepEqual([b.crossing.length, b.shared.length], [0, 6]);
  const record = (m) => v.shared.find((s) => s.id === m.ref);
  for (const name of ["ring.ts:r0", ...[0, 1, 2, 3, 4].map((s) => `help${s}.ts:h${s}`)]) assert.ok(b.shared.some((m) => record(m).symbols.includes(name)), name);
  for (const m of b.shared) {
    assert.ok(block.includes(`\n      shared service ${m.ref}\n`) && block.includes(printed(m.a)) && block.includes(printed(m.b)), `${m.ref} in\n${block}`);
    assert.ok(text.includes(sectionLine("code", record(m))));
  }
  assert.match(b.reason, /; and 2 more, each listed with this boundary/, "the reason is a summary, and the list is whole");
  const ring = b.shared.find((m) => record(m).symbols.includes("ring.ts:r0"));
  for (const x of ["ring.ts:r0", "ring.ts:r1", "ring.ts:r2"]) assert.ok(record(ring).symbols.includes(x), "a service of three functions names all three");
  assert.deepEqual([ring.a.of, ring.b.of], [2, 2], "two calls from each side: one is shown and both are counted");
  assert.match(block, /, one of its 2 lines: call /);
  // and on a fixture project, where the test above holds each to the same
  assert.ok(every.get("vet_clinic").runs[0].view.boundaries.some((x) => x.shared.length >= 5));
});

test("a start's line is a direct one where there is one, else the line that hooks the file up", () => {
  const { view: v } = every.get("reporting_app").runs[0];
  const starts = v.boundaries.flatMap((b) => b.shared).filter((m) => m.kind === "start").flatMap((m) => [m.a, m.b]);
  assert.ok(starts.length && starts.every((e) => e.at.startsWith("src/server.ts:")));
  assert.ok(starts.every((e) => !e.mounts), "each line there names code of its side");
  // api.py imports exports.py, whose module-level code is in no component and whose two entry points are in two
  const hooked = every.get("one_file_api").runs[0].view.boundaries.flatMap((b) => b.shared).flatMap((m) => [m.a, m.b]).filter((e) => e.mounts);
  assert.deepEqual([...new Set(hooked.map((e) => `${e.at} ${e.to} ${e.mounts}`))].sort(), ["climate_csv", "objects_csv"].map((f) => `museum/api.py:7 museum/exports.py:module museum/exports.py:${f}`));
  for (const { runs } of every.values()) for (const { view: w } of runs) {
    // by symbol: a file's module-level code can be in no component when its functions are in one
    const homed = (c, id) => { const x = w.components.find((y) => y.id === c); return x.entryPoints.includes(id) || x.modules.some((m) => m.symbols.includes(id)); };
    for (const b of w.boundaries) for (const m of b.shared) if (m.kind === "start") {
      const { evidence } = w.wiring.find((x) => x.symbols[0] === m.ref);
      for (const [c, e] of [[b.a, m.a], [b.b, m.b]]) if (e.mounts) assert.ok(!evidence.some((x) => homed(c, x.to)), `${m.ref} has a direct line to ${c}`);
    }
  }
});

// ── a reason says only what the facts say ────────────────────────────────

const NOT_COUNTED = /\. Not counted: (\d+) lines? in tests, generated code or a start, or marked as not used to join$/;
/** "a, b, c and 2 more (one piece of code)" against the names it stands for. */
const names = (said, list) => {
  const all = [...new Set(list)].sort(), few = `${all.slice(0, 3).join(", ")}${all.length > 3 ? ` and ${all.length - 3} more` : ""}`;
  return said === few || said === `${few} (one piece of code)`;
};
/** Is each reason of a run true of the run's own evidence? Every form is
 *  checked here from the edges and stores, and a form not known here fails. */
function checkReasons(id, { view: v, evidence: ev, graph: g, partition: part }, seen) {
  const unit = (u) => ev.units.get(u), blockOf = (u) => g.blockOf.get(u);
  const into = Map.groupBy(ev.edges, (e) => e.to), from = Map.groupBy(ev.edges, (e) => e.from);
  const roots = new Map();
  for (const b of g.blocks) if (!g.followers.has(b.id)) for (const r of part.also.get(b.id) ?? [part.group.get(b.id)]) (roots.get(r) ?? roots.set(r, []).get(r)).push(b.id);
  const key = (symbols, stores) => [...symbols].sort().join() + "|" + [...stores].sort().join();
  const symbolsIn = (bs) => bs.flatMap((b) => g.blocks[b].units).filter((u) => unit(u).kind !== "remainder");
  const members = Map.groupBy([...roots], ([r, bs]) => key(symbolsIn(bs), [...part.keeps].filter(([, x]) => x === r).map(([s]) => s)));
  const home = new Set(v.components.flatMap((c) => c.modules.flatMap((m) => m.symbols))), shared = new Set(v.shared.flatMap((s) => s.symbols)), starting = new Set(v.wiring.flatMap((w) => w.symbols));
  const joined = (xs, pairs) => { const up = new Map(xs.map((x) => [x, x])), find = (x) => (up.get(x) === x ? x : find(up.get(x))); for (const [a, b] of pairs) up.set(find(a), find(b)); return new Set(xs.map(find)).size === 1; };
  for (const c of v.components) for (const reason of c.reasons) {
    const said = `${id}, ${c.label}: ${reason}`, [[, blocks]] = members.get(key(c.modules.flatMap((m) => m.symbols), c.stores)) ?? [[0, []]];
    const units = blocks.flatMap((b) => g.blocks[b].units), own = new Set(units), files = new Set(units.map((u) => unit(u).file)), symbols = symbolsIn(blocks);
    const text = reason.replace(NOT_COUNTED, ""), left = Number(NOT_COUNTED.exec(reason)?.[1] ?? 0);
    const is = (re, form, check) => { const m = re.exec(text); if (m) { seen.set(form, (seen.get(form) ?? 0) + 1); check(...m.slice(1)); } return !!m; };
    const ok = (x, why) => assert.ok(x, `${said}\n  not so: ${why}`);
    /** the piece of this component that a recorded reason names, its counted users and the lines left out */
    const piece = (name, check) => {
      const hit = blocks.some((b) => {
        const all = g.blocks[b].units.flatMap((u) => into.get(u) ?? []).filter((e) => blockOf(e.from) !== b), used = all.filter((e) => !e.notJoining && !unit(e.from).follower);
        if (!names(name, used.length ? used.map((e) => e.to) : g.blocks[b].units)) return false;
        const users = [...new Set(used.map((e) => blockOf(e.from)))], starts = used.filter((e) => part.wiring.has(blockOf(e.from)));
        return check({ b, used, users, plain: users.filter((x) => !part.wiring.has(x)), out: all.length - used.length, outNoStarts: all.length - used.length + starts.length });
      });
      ok(hit, `no piece here is ${name} with those uses`);
    };
    /** "3 pieces of code use it, 2 of them here", against who does */
    const counts = (how, verb, users) => {
      const n = users.length, k = users.filter((x) => blocks.includes(x)).length;
      const right = n > 1 ? [`${n} pieces of code ${verb} it, ${k === n ? "all" : k === 0 ? "none" : k} of them here`] : n ? [`1 piece of code ${verb}s it, which is ${k ? "here" : "elsewhere"}`] : [`no piece of code ${verb}s it`];
      return right[0] === how;
    };
    const size = (n, m) => { assert.equal(blocks.length, Number(n), said); assert.equal(files.size, m === "one file" ? 1 : Number.parseInt(m, 10), said); };
    const calls = (a, b) => ev.edges.filter((e) => !e.notJoining && a(e.from) && b(e.to)).map((e) => [e.from, e.to]);
    const known =
      is(/^(\S+:.+) is written only by (.+), tests and generated code aside$/, "written only", (s, by) => ok(names(by, [...ev.stores.get(s).writers].filter((u) => !unit(u).follower)) && c.stores.includes(s), "its writers"))
      || is(/^(.+) is used only by (.+)$/, "used only", (name, by) => piece(name, (p) => p.users.length === 1 && names(by, p.used.map((e) => e.from)) && p.out === left && p.used.every((e) => own.has(e.from))))
      || is(/^(.+): ([^:]+)\. This component holds more pieces of code than use it$/, "more code than users", (name, how) => piece(name, (p) => counts(how, "use", p.users) && blocks.length > p.users.length && p.out === left))
      || is(/^(.+): ([^:]+ of code uses? it, [^:]+)$/, "used by several", (name, how) => piece(name, (p) => counts(how, "use", p.plain) && p.plain.some((x) => blocks.includes(x)) && p.outNoStarts === left))
      || is(/^(.+) starts or hooks up (\d+) other files or parts of the code, and this component holds more pieces of code than that$/, "more code than it starts", (name, n) => ok(blocks.length > n && blocks.some((b) => g.blocks[b].units.some((u) => name.includes(u)) && (g.mounts.get(b)?.size === Number(n) || (g.uses.get(b)?.size ?? 0) >= n)), "it holds more"))
      || is(/^(\S+:.+): ([^:]+ of code write it, [^:]+)$/, "written by several", (s, how) => ok(c.stores.includes(s) && counts(how, "write", [...g.writers.get(s)]), "its writers"))
      || is(/^(an entry point the outside starts|a single function|a single class|the top-level code of one file)(, with the top-level code of its file)?\.(?: It keeps (.+)\.)? The evidence ties it to (?:no other code|nothing (?:else )?but (.+))$/, "one member", (what, beside, keeps, ties) => {
        assert.equal(units.length, beside ? 2 : 1, said);
        assert.ok(symbols.length <= 1 && files.size === 1, said);
        ok(what === "the top-level code of one file" ? !symbols.length : unit(symbols[0]).kind === { "a single function": "function", "a single class": "class" }[what] || (what.startsWith("an entry") && unit(symbols[0]).entry), "what it is");
        ok(keeps ? names(keeps, c.stores) : !c.stores.length, "what it keeps");
        const where = (u) => (home.has(u) ? "code of another candidate" : shared.has(u) ? "shared code" : starting.has(u) ? "starting code" : null);
        const got = new Set(units.flatMap((u) => [...(from.get(u) ?? []), ...(into.get(u) ?? [])]).filter((e) => !(own.has(e.from) && (own.has(e.to) || c.stores.includes(e.to)))).map((e) => {
          const other = own.has(e.from) ? e.to : e.from;
          return e.type === "read" ? "what it reads" : e.type === "shared-write" ? "what it writes" : e.type === "launch" || e.type === "crossing" ? "between programs" : unit(other).follower ? "tests or generated" : where(other) ?? (unit(other).kind === "remainder" ? "a file's top-level code" : "unassigned code");
        }));
        // a file's top-level code is no symbol of the view, so the text may call it by any standing
        if (got.delete("a file's top-level code")) ok(/shared code|starting code|another candidate|unassigned code/.test(ties ?? ""), "the top-level code it is tied to");
        else for (const t of ["shared code", "starting code", "code of another candidate", "unassigned code"]) assert.equal((ties ?? "").includes(t), got.has(t), `${said}: ${t}`);
        for (const t of got) ok((ties ?? "").includes(t), `it is tied to ${t}`);
        ok(got.size || !ties || /code/.test(ties), "a tie that is not there");
      })
      || is(/^all of it is in one file, (.+), connected by (calls inside that file)?(?: and )?(?:work on the same store \((.+)\))?(\. The top-level code of that file is kept with it)?$/, "one file", (file, byCalls, stores, rest) => {
        assert.deepEqual([[...files], blocks.length, symbols.length > 1, units.length > symbols.length], [[file], 1, true, !!rest], said);
        const pairs = byCalls ? calls((u) => symbols.includes(u), (u) => symbols.includes(u)) : [];
        ok(!byCalls || pairs.length, "calls");
        const on = [...ev.stores].filter(([s]) => stores?.includes(s)).flatMap(([, s]) => { const [a, ...more] = symbols.filter((u) => s.writers.has(u) || s.readers.has(u)); return more.map((b) => [a, b]); });
        ok(joined(symbols, [...pairs, ...on]), "they connect it");
      })
      || is(/^(\d+) pieces of code in (one file|\d+ files), with no call or import between them\. Of the things each one uses that other code uses too, most are used by another piece here: (.+)$/, "sharing", (n, m, list) => {
        size(n, m);
        const things = (b) => new Set([...ev.edges.filter((e) => !e.notJoining && e.type !== "shared-write" && blockOf(e.from) === b && blockOf(e.to) !== b).map((e) => blockOf(e.to)).filter((h) => g.usedBy.get(h).size > 1), ...[...g.writers].filter(([, w]) => w.size > 1 && w.has(b)).map(([s]) => s)]);
        const of = blocks.map(things);
        for (const [i, mine] of of.entries()) ok(of.some((theirs, j) => j !== i && [...mine].filter((h) => theirs.has(h)).length > mine.size / 2), `piece ${i} shares most`);
        for (const [a, b] of calls((u) => own.has(u), (u) => own.has(u))) assert.equal(blockOf(a), blockOf(b), said);
        ok([...ev.units.keys(), ...ev.stores.keys()].some((x) => list.includes(x)), "it names what they share");
      })
      || is(/^(\d+) pieces of code in (one file|\d+ files), put together by a search over the whole graph, which gives no reason for each join\. Calls, imports and writes to one store (do not )?connect all of them$/, "by a search", (n, m, not) => {
        size(n, m);
        const writers = [...g.writers.values()].flatMap((w) => { const [a, ...more] = [...w].filter((b) => blocks.includes(b)); return more.map((b) => [a, b]); });
        assert.equal(joined(blocks, [...calls((u) => own.has(u), (u) => own.has(u)).map((p) => p.map(blockOf)), ...writers]), !not, said);
      })
      || is(/^its members depend on one another in a circle, which is listed under the cycles$/, "a circle", () => ok(v.cycles.some((x) => x.keptWhole && x.members.join() === [...units].sort().join()), "the cycle"))
      || is(/^(\d+) pieces? of code in (.+)\. No reason can be given here for keeping (?:them|it) together$/, "no reason", size);
    assert.ok(known, `${said}\n  a form of reason this test does not check`);
    if (left) assert.match(text, / is used only by | uses? it/);
  }
}

test("every reason a component prints is true of its own facts, on every fixture project and src, for both methods", (t) => {
  for (const method of [0, 1]) {
    const seen = new Map();
    for (const [id, { runs }] of every) checkReasons(id, runs[method], seen);
    t.diagnostic(`${["simple", "Leiden"][method]}: ${[...seen].map(([k, n]) => `${k} ${n}`).join(", ")}`);
    for (const form of ["one member", "one file", ...(method ? ["by a search"] : ["used only", "sharing"])]) assert.ok(seen.get(form), form);
  }
});

test("a component whose joins recorded no reason gets one from its own facts", () => {
  const entry = (file, fn, kind = "http") => ({ id: `${file}:${fn}`, kind, file, irNodeId: `module/${fn}.fn` });
  const run = (files, extra) => { const r = buildCandidates(facts(files, extra)); checkReasons("hand-made", r, new Map()); return (file) => r.view.components.find((c) => c.modules.some((m) => m.file === file && m.symbols.length)).reasons; };
  // three handlers that stand by themselves share a helper; a fourth uses nothing; a fifth reads a table
  const tables = [...["a", "b", "c"].map((p) => ({ table: `t_${p}`, writers: [op(`${p}.ts`, p)], readers: p === "a" ? [op("reader.ts", "look")] : [], migrations: [] }))];
  const of = run({ "a.ts": { a: ["log.ts:log"] }, "b.ts": { b: ["log.ts:log"] }, "c.ts": { c: ["log.ts:log"] }, "log.ts": { log: [] }, "ping.ts": { ping: ["log.ts:log"] }, "alone.ts": { alone: [] }, "reader.ts": { look: [] } },
    { tables, entryPoints: [entry("ping.ts", "ping"), entry("alone.ts", "alone"), entry("reader.ts", "look")] });
  assert.deepEqual(of("ping.ts"), ["an entry point the outside starts, with the top-level code of its file. The evidence ties it to nothing but shared code"]);
  assert.deepEqual(of("alone.ts"), ["an entry point the outside starts, with the top-level code of its file. The evidence ties it to no other code"]);
  assert.deepEqual(of("reader.ts"), ["an entry point the outside starts, with the top-level code of its file. The evidence ties it to nothing but what it reads (table:t_a)"]);
  assert.deepEqual(of("a.ts"), ["table:t_a is written only by a.ts:a, tests and generated code aside"]);
  // one file joined by its own calls, or by the one table two functions read, is no entry point
  const calls = run({ "lib.ts": { f: ["lib.ts:g"], g: [] }, "x.ts": { x: [] } });
  assert.deepEqual(calls("lib.ts"), ["all of it is in one file, lib.ts, connected by calls inside that file. The top-level code of that file is kept with it"]);
  const reads = run({ "q.ts": { one: [], two: [] } }, { tables: [{ table: "t", writers: [], readers: [op("q.ts", "one"), op("q.ts", "two")], migrations: [] }] });
  assert.deepEqual(reads("q.ts"), ["all of it is in one file, q.ts, connected by work on the same store (table:t). The top-level code of that file is kept with it"]);
  // two files that use each other
  const circle = run({ "p.ts": { p: ["q.ts:q"] }, "q.ts": { q: ["p.ts:p"] }, "o.ts": { o: [] }, "n.ts": { n: [] } });
  assert.deepEqual(circle("p.ts"), ["its members depend on one another in a circle, which is listed under the cycles"]);
});

test("a boundary beyond the limit is counted once, however many things the pair meets in, and one that something crosses is always listed", () => {
  // four parts that each keep a table and all use three helpers: six pairs, each meeting in three things.
  // a calls b and c calls d, which the outside starts too, so neither is a private helper
  const parts = ["a", "b", "c", "d"], files = {};
  for (const h of [0, 1, 2]) files[`help${h}.ts`] = { [`h${h}`]: [] };
  for (const p of parts) files[`${p}.ts`] = { [p]: [0, 1, 2].map((h) => `help${h}.ts:h${h}`) };
  files["a.ts"].a.push("b.ts:b");
  files["c.ts"].c.push("d.ts:d");
  const f = facts(files, {
    tables: parts.map((p) => ({ table: `t_${p}`, writers: [op(`${p}.ts`, p)], readers: [], migrations: [] })),
    entryPoints: ["b", "d"].map((p) => ({ id: `${p}.ts:${p}`, kind: "http", file: `${p}.ts`, irNodeId: `module/${p}.fn` })),
  });
  const all = built(f);
  assert.deepEqual([all.components.length, all.shared.length, all.boundaries.length, all.boundariesNotListed], [4, 3, 6, undefined]);
  assert.ok(all.boundaries.every((b) => b.shared.length === 3));
  const crossed = all.boundaries.filter((b) => b.crossing.length);
  assert.equal(crossed.length, 2);
  for (const [limit, listed, left] of [[0, 2, 4], [1, 3, 3], [3, 5, 1], [4, 6, undefined], [5000, 6, undefined]]) {
    const v = built(f, { parameters: { listedBoundaries: limit } });
    assert.deepEqual([v.boundaries.length, v.boundariesNotListed], [listed, left], `limit ${limit}`);
    // the crossed pairs are there whole, with what they meet in
    for (const b of crossed) assert.deepEqual(v.boundaries.find((x) => x.a === b.a && x.b === b.b), b);
    const line = renderCandidates(v).find((l) => / more pairs? that meets? only in /.test(l));
    assert.equal(line, left && `  and ${left} more pair${left === 1 ? " that meets" : "s that meet"} only in a shared service, a shared store or a start`);
    assert.deepEqual(v.placements, all.placements);
  }
});

// ── the preview ──────────────────────────────────────────────────────────

const treeHash = (root) => {
  const h = createHash("sha256");
  const visit = (dir) => { for (const e of readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = join(dir, e.name); if (e.isDirectory()) { h.update(`${p}/`); visit(p); } else h.update(p).update(readFileSync(join(root, p))); } };
  visit("");
  return h.digest("hex");
};
const cli = (...args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(REPO, "scripts/cli/main.mjs"), "architecture", ...args], { encoding: "utf-8", cwd: REPO });

test("the preview prints every edge's file and line and every boundary, and writes no file", () => {
  const { view } = every.get("reporting_app").runs[0];
  withCopy("test/fixtures/arch/reporting_app", (root) => {
    const before1 = treeHash(root), text = cli(root, "--candidates"), data = cli(root, "--candidates", "--json");
    assert.deepEqual([text.status, data.status], [0, 0], text.stderr + data.stderr);
    assert.equal(treeHash(root), before1, "nothing written");
    const v = JSON.parse(data.stdout);
    assert.deepEqual(v.components.map((c) => c.id), view.components.map((c) => c.id));
    assert.match(text.stdout, /Nobody has approved them/);
    assert.deepEqual(v.boundaries, JSON.parse(JSON.stringify(view.boundaries)));
    for (const b of v.boundaries) {
      assert.ok(text.stdout.includes(b.reason));
      for (const m of b.shared) for (const e of [m.a, m.b]) assert.ok(text.stdout.includes(printed(e)), e.at);
    }
    for (const e of v.edges) assert.ok(text.stdout.includes(printed(e)), `${e.from} -> ${e.to}`);
    for (const heading of ["Shared services and shared stores", "Starts and wiring", "Boundaries", "Workflows that reach another component", "Cycles between parts", "Unassigned files and entry points", "Unassigned functions and classes", "Not covered", "Partly read", "Packages", "Limits"]) assert.ok(text.stdout.includes(`\n${heading}`), heading);
    assert.deepEqual(v.packages, view.packages);
    assert.match(text.stdout, /\n {2}\. \(13 files\): src\/barcode\/digits\.ts, /);
    assert.match(text.stdout, /\n {4}package: \.\n/);
    // the case with a symbol of no component and a file read in part
    const other = cli("test/fixtures/arch/holdout/hostkeep", "--candidates"), told = JSON.parse(cli("test/fixtures/arch/holdout/hostkeep", "--candidates", "--json").stdout);
    assert.ok(told.unassignedSymbols.length && told.partlyRead.length);
    for (const u of [...told.unassignedSymbols, ...told.partlyRead]) assert.ok(other.stdout.includes(`\n  ${u.id}: ${u.reason}\n`), u.id);
    assert.match(other.stdout, /21 files in no package: no folder above holds a manifest/);
    const refused = cli(root, "--candidates", "--propose"), beside = cli(root, "--candidates", "--out", "x");
    assert.match(refused.stderr, /choose one of/);
    assert.match(beside.stderr, /writes nothing/);
    assert.ok(refused.status !== 0 && beside.status !== 0);
  });
});

test("both outputs say the preview is experimental, with the counts of the saved held-out result", () => {
  const heldOutOf = (file) => JSON.parse(readFileSync(join(REPO, "bench/results/arch", file), "utf-8")).sets.heldOut;
  const heldOut = heldOutOf("1b-partition.json"), first1b = heldOutOf("1b-original/1b-partition.json");
  const counts = ({ both: b }) => ({ joinsRight: b.precision.numerator, joins: b.precision.denominator, linksFound: b.recall.numerator, links: b.recall.denominator });
  const saved = { projects: heldOut.cases.length, openedBeforeParserCorrection: true, candidates: counts(heldOut.methods.simple), existingGroups: counts(heldOut.methods.clusters), originalRun: counts(first1b.methods.simple) };
  const { joinsRight, joins, linksFound, links } = saved.candidates, o = saved.originalRun;
  // wherever the corrected counts are quoted, so is the original run and that the set was open by then
  const said = [`${joinsRight} of ${joins} joins`, `${linksFound} of ${links} links`, `the existing groups find ${saved.existingGroups.linksFound}`,
    "opened before the parser was corrected", `the original run scored ${o.joinsRight} of ${o.joins} and ${o.linksFound} of ${o.links}`];
  withCopy("test/fixtures/arch/reporting_app", (root) => {
    const text = cli(root, "--candidates"), data = cli(root, "--candidates", "--json");
    const [first] = text.stdout.split("\n"), { experimental } = JSON.parse(data.stdout);
    assert.match(first, /^EXPERIMENTAL: it missed its accuracy bar/);
    assert.equal(experimental.value, true);
    assert.deepEqual(experimental.heldOut, saved);
    for (const s of said) for (const where of [first, experimental.reason]) assert.ok(where.includes(s), s);
  });
  // the help, the guide and the changelog quote the same counts
  const flat = (file) => readFileSync(join(REPO, file), "utf-8").replace(/\s+/g, " ");
  for (const file of ["scripts/cli/main.mjs", "docs/guide/CLI.md", "CHANGELOG.md"]) for (const s of said) assert.ok(flat(file).includes(s), `${file}: ${s}`);
});

test("only the preview command imports the candidate modules", () => {
  const found = [];
  const visit = (dir) => {
    for (const e of readdirSync(join(REPO, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== "node_modules") visit(p); } else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && /(?:from|import)\s*\(?\s*["'][^"']*arch_candidates[^"']*["']/.test(readFileSync(join(REPO, p), "utf-8"))) found.push(p);
    }
  };
  visit("src");
  visit("scripts");
  assert.ok(!/arch_candidates/.test(readFileSync(join(REPO, "server.ts"), "utf-8")));
  assert.deepEqual(found.filter((f) => !f.startsWith("src/server/arch_candidates")), ["scripts/cli/architecture_candidates.mjs"]);
});
