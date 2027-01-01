#!/usr/bin/env node
// The 1B result before and after the parser linked calls to a function defined
// further down a Python file. It reads the two saved
// reports and scores nothing itself. Offline, no model call.
//
//   npm run bench:arch:1b:compare              writes 1b-corrected.json and .md
//   npm run bench:arch:1b:compare -- --check   rebuilds both, compares, writes nothing
//
// Exit: 0 written or unchanged; 1 a saved file differs; 2 error.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { REPO } from "./pipeline.mjs";
import { HELD_OUT, filesUnder, hashHeldOut, hashMethod, protocolProblems, readProtocol } from "./protocol1b.mjs";

const SAVED = "bench/results/arch";
export const ORIGINAL = `${SAVED}/1b-original`;
/** The saved files of the original run, kept byte for byte. */
export const ORIGINAL_FILES = {
  "1b-partition.json": "af72195e8499d58926f856d01d10ab77f63bd02b058f53cdd149713b430cae84",
  "1b-partition.md": "0747a0745070c1f1a3c0501c1a429e1d5f9d3bc1826402aa6c0d6bc7f5ae4419",
  "1b-timing.json": "57136fa3bb4a2282a61d6ddb054ebaf83d61103aec8ac9848e355e641b974fce",
};
/** The 1A report as it was saved before the parser change. */
const FIRST_BASELINE = {
  "1a-baseline.json": "37a75620c7b798038e7360c524817493d51c08a24b225e0e9ea6d1629776b490",
  "1a-baseline.md": "4cef5ba23205e72eb32ef336400defc909e24d4cc368ce794b404d6514fc7c3f",
};
/** hashMethod() and hashHeldOut() on the tree of `rebuiltAt`, where the
 *  original report rebuilds byte for byte with the parser as it was. */
const BEFORE = {
  rebuiltAt: "d999bda8b8a80dc3f9b1cbb595c7ddd2972b47d6",
  method: "8031c198cc0b820f9ef89eee6175fb20c8b9304692fce669d476bbe4777ed51c",
  heldOut: "41e9734cd3a4b2766d701be8baed66ef53561dd1a39c06bf9e515c64bfa4e36b",
};
/** Filled in only in the public copy of this repository, where a label is taken
 *  out of comments in some method files: `{ files, note }`, those files and the
 *  sentence the page prints. `BEFORE.method` is then the hash after that. */
const TAKEN_AGAIN = {"files":["bench/arch/leiden.mjs","src/server/arch_candidates.ts","src/server/arch_candidates_blocks.ts","src/server/arch_candidates_evidence.ts","src/server/arch_candidates_input.ts","src/server/arch_candidates_partition.ts","src/server/arch_candidates_types.ts","src/server/arch_candidates_view.ts"],"note":"In this public copy an internal label was removed from a comment in `bench/arch/leiden.mjs`, `src/server/arch_candidates.ts`, `src/server/arch_candidates_blocks.ts`, `src/server/arch_candidates_evidence.ts`, `src/server/arch_candidates_input.ts`, `src/server/arch_candidates_partition.ts`, `src/server/arch_candidates_types.ts`, `src/server/arch_candidates_view.ts`. The method hash was taken again after that, for both runs, so it is not the hash at the commit named here. No code in those files changed."};
const PARSER_CHANGE = "00f984f8b92681f8859d928cf2b291f13183f257";
const OPENED_AT = "81b93a5a";

const SETS = [["core", "Core"], ["development", "Development"], ["heldOut", "Held out"]];
const METHODS = [["clusters", "Existing groups"], ["simple", "Simple method"], ["leiden", "Leiden"]];

const sha = (rel) => createHash("sha256").update(readFileSync(join(REPO, rel))).digest("hex");
const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), "utf-8"));

const scoreOf = (report, set, method) => {
  const s = report.sets[set].methods[method].both;
  return { precision: s.precision, recall: s.recall, right: s.correctLinks + s.correctSeparations, pairs: s.mustLink + s.mustSeparate };
};

/** What a pair is said to be when it is in no list of wrong pairs. */
const RIGHT = { "must-link": "together", "must-separate": "apart" };

/** Pairs wrong in `a` and not in `b`, with what each run did. */
function turned(a, b, described) {
  const there = new Set(b.map((p) => p.id));
  return a.filter((p) => !there.has(p.id)).map((p) => ({ ...described(p.id), label: p.label, was: p.placed, is: RIGHT[p.label] }));
}

/** The edges forward_refs.py adds to each Python file, from the parser itself:
 *  the same parse with that one step on, less what it had before the step. */
const PROBE = `
import json, sys
sys.path.insert(0, "scripts")
import parse_cst
step, found = parse_cst.link_forward_references, []
def watched(wrapper, nodes, edges):
    out = step(wrapper, nodes, edges)
    by_id = {n["id"]: n for n in nodes}
    had = {json.dumps(e, sort_keys=True) for e in edges}
    for e in out:
        if json.dumps(e, sort_keys=True) in had:
            continue
        at = by_id[e["source"]]
        owner = at
        while owner.get("type") != "function_def" and owner.get("parentId"):
            owner = by_id[owner["parentId"]]
        found.append({"line": at["line"], "caller": owner.get("name") or "module", "target": by_id[e["target"]]["name"], "targetLine": by_id[e["target"]]["line"]})
    return out
parse_cst.link_forward_references = watched
out = {}
for path in sys.argv[1:]:
    del found[:]
    parse_cst.parse_file(path)
    out[path] = sorted(found, key=lambda e: (e["line"], e["target"]))
print(json.dumps(out))
`;

export function addedEdges(cases) {
  const files = cases.flatMap((c) => filesUnder(c.root).filter((f) => f.endsWith(".py")));
  const r = spawnSync("python3", ["-c", PROBE, ...files], { cwd: REPO, encoding: "utf-8", env: { ...process.env, PYTHONPATH: join(REPO, ".pydeps"), PYTHONDONTWRITEBYTECODE: "1" } });
  if (r.status !== 0) throw new Error(`the parser failed: ${r.stderr}`);
  const found = JSON.parse(r.stdout);
  return cases.map((c) => ({
    project: c.id, pythonFiles: files.filter((f) => f.startsWith(`${c.root}/`)).length,
    edges: files.filter((f) => f.startsWith(`${c.root}/`)).flatMap((f) => found[f].map((e) => ({ file: f.slice(c.root.length + 1), ...e }))),
  }));
}

/** The whole comparison, as data. `heldOut` is the answer key as saved. */
export function buildCompare({ original, corrected, heldOut, edges, runs, firstBaseline }) {
  const pairs = new Map(heldOut.cases.flatMap((c) => c.pairs.map((p) => {
    // a unit is a file or an entry point, and the key names both by a word
    const name = (k) => { const x = c.files?.[k] ?? c.entryPoints?.[k] ?? k; return typeof x === "string" ? x : k; };
    return [p.id, { id: p.id, project: c.id, units: [name(p.a), name(p.b)] }];
  })));
  const described = (id) => pairs.get(id) ?? { id };
  const wrong = (report, set, method) => report.sets[set].methods[method].wrong;
  const missed = wrong(original, "heldOut", "simple").filter((p) => p.label === "must-link");
  const still = new Map(wrong(corrected, "heldOut", "simple").map((p) => [p.id, p.placed]));
  const list = missed.map((p) => ({ ...described(p.id), was: p.placed, is: still.get(p.id) ?? RIGHT["must-link"] }));
  const recovered = list.filter((p) => p.is === "together").length;
  const moves = (from, to) => SETS.flatMap(([set]) => METHODS.flatMap(([method]) => turned(wrong(from, set, method), wrong(to, set, method), described).map((p) => ({ set, method, ...p }))));
  const s = scoreOf(corrected, "heldOut", "simple"), was = scoreOf(original, "heldOut", "simple");
  const same = (id) => JSON.stringify(original.cases.find((c) => c.id === id)) === JSON.stringify(corrected.cases.find((c) => c.id === id));
  return {
    format: "vibegraph.arch-bench-compare", version: 1, milestone: "1B",
    runs,
    casesMoved: corrected.cases.map((c) => c.id).filter((id) => !same(id)),
    sensitivityMoved: JSON.stringify(original.sensitivity) !== JSON.stringify(corrected.sensitivity),
    scores: Object.fromEntries(SETS.map(([set]) => [set, Object.fromEntries(METHODS.map(([m]) => [m, { original: scoreOf(original, set, m), corrected: scoreOf(corrected, set, m) }]))])),
    heldOutMissed: {
      count: list.length, recovered, stillMissed: list.length - recovered,
      newlyMissed: s.recall.denominator - s.recall.numerator - (list.length - recovered),
      netLinksFound: s.recall.numerator - was.recall.numerator,
      pairs: list,
    },
    better: moves(original, corrected),
    // read the other way round: right in the original, wrong in the corrected run
    worse: moves(corrected, original).map((p) => ({ ...p, was: p.is, is: p.was })),
    edges,
    choice: {
      original: { chosen: original.choice.chosen, reason: original.choice.reason, bar: original.choice.heldOut },
      corrected: { chosen: corrected.choice.chosen, reason: corrected.choice.reason, bar: corrected.choice.heldOut, tests: corrected.choice.tests },
    },
    firstBaseline,
  };
}

const fmt = (r) => (r.value === null ? `unavailable (${r.numerator}/${r.denominator})` : `${r.value.toFixed(2)} (${r.numerator}/${r.denominator})`);
const code = (x) => `\`${x}\``;
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`), ""];
const title = (list, id) => list.find(([k]) => k === id)[1];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const verdict = (b) => `precision ${b.precision ? "met" : "not met"}, recall ${b.recall ? "met" : "not met"}`;

export function renderCompare(r) {
  const { original: was, corrected: now } = r.scores.heldOut.simple, m = r.heldOutMissed;
  const added = r.edges.reduce((n, p) => n + p.edges.length, 0), total = r.scores.heldOut.simple.original.recall.denominator;
  const word = (a, b) => (b > a ? "rose" : b < a ? "fell" : "stayed the same");
  const moved = (list, none) => (list.length ? table(["Set", "Method", "Pair", "Should be", "Original", "Corrected"], list.map((p) => [title(SETS, p.set), title(METHODS, p.method), `${code(p.id)}${p.units ? ` ${p.units.map(code).join(" and ")}` : ""}`, p.label === "must-link" ? "together" : "apart", p.was, p.is])) : [none, ""]);
  const lines = [
    "# Candidate components (1B), before and after the parser was corrected", "",
    "Generated by `npm run bench:arch:1b:compare` from the two saved reports. Do not edit. Terms are defined in [bench/arch/README.md](../../arch/README.md).", "",
    `**With the missing links added, the simple method's recall on the held-out set ${word(was.recall.value, now.recall.value)} from ${was.recall.numerator} to ${now.recall.numerator} of ${total}, and its precision ${word(was.precision.value, now.precision.value)} from ${fmt(was.precision)} to ${fmt(now.precision)}.** `
      + `It had missed ${m.count} links. ${m.recovered} of them ${m.recovered === 1 ? "is" : "are"} found now, ${m.stillMissed} are still missed, and ${m.newlyMissed} it had found ${m.newlyMissed === 1 ? "is" : "are"} missed now.`, "",
    "## What differs between the two runs", "",
    ...table(["", "Original", "Corrected"], [
      ["Report", "[1b-original/1b-partition.md](1b-original/1b-partition.md)", "[1b-partition.md](1b-partition.md)"],
      ["Parser", "links a call only to a function already read", `also links a call to a function further down the same Python file (${code(r.runs.parserChange.slice(0, 8))}, issue 002)`],
      ["Method hash", code(r.runs.original.method.slice(0, 16)), code(r.runs.corrected.method.slice(0, 16))],
      ["Held-out hash", code(r.runs.original.heldOut.slice(0, 16)), code(r.runs.corrected.heldOut.slice(0, 16))],
    ]),
    `The parser is the only difference. At ${code(r.runs.original.rebuiltAt.slice(0, 8))}, the commit before the parser change was merged, the original report still rebuilt byte for byte. The method hash is the same in both runs. It is not the hash of the freeze, because four method files changed after the freeze and [the protocol](../../arch/1b-protocol.json) declares each one. The held-out hash is the hash of the freeze.${r.runs.methodTakenAgain ? ` ${r.runs.methodTakenAgain.note}` : ""}`, "",
    `The build times and peak memory were not measured again. The choice rule reads the original ones in both runs.`, "",
    "## What the corrected figures are", "",
    `The held-out set was opened at ${code(r.runs.openedAt)}, before the parser was corrected. The corrected figures are a baseline to compare later work with. They are not evidence on unseen projects.`, "",
    "The two objectives of 1B that were not met, B51 and B52, are judged on the original run. They stay unmet.", "",
    "## Scores", "",
    "Entry points and files together.", "",
    ...table(["Set", "Method", "Precision, original", "Precision, corrected", "Recall, original", "Recall, corrected", "Pairs right, original", "Pairs right, corrected"], SETS.flatMap(([set, name]) => METHODS.map(([id, label]) => {
      const { original: a, corrected: b } = r.scores[set][id];
      return [name, label, fmt(a.precision), fmt(b.precision), fmt(a.recall), fmt(b.recall), `${a.right} of ${a.pairs}`, `${b.right} of ${b.pairs}`];
    }))),
    `Projects with any difference in the whole report: ${r.casesMoved.map(code).join(", ") || "none"}. The sensitivity tables ${r.sensitivityMoved ? "moved" : "did not move"}.`, "",
    `## The ${m.count} links the simple method missed on the held-out set`, "",
    `Recovered: ${m.recovered} of ${m.count}. That is the share of the missed links that the missing parser links explain. Still missed: ${m.stillMissed}. Links found, all told: ${m.netLinksFound >= 0 ? `${m.netLinksFound} more` : `${-m.netLinksFound} fewer`} than in the original run.`, "",
    ...table(["Pair", "Project", "Units", "Placed then", "Placed now"], m.pairs.map((p) => [code(p.id), p.project, p.units.map(code).join(" and "), p.was, p.is === "together" ? "**together**" : p.is])),
    "## Pairs that got worse", "", "Right in the original run and wrong in the corrected one, for each method and set.", "",
    ...moved(r.worse, "None."),
    "## Pairs that got better", "", "Wrong in the original run and right in the corrected one.", "",
    ...moved(r.better, "None."),
    "## The links the parser added in the held-out projects", "",
    `${plural(added, "link")}. Only Python files can gain one.`, "",
    ...r.edges.flatMap((p) => [
      `**${p.project}**: ${p.edges.length || "none"}${p.pythonFiles ? `, in ${plural(p.pythonFiles, "Python file")}` : ", it has no Python file"}.`, "",
      ...(p.edges.length ? [...p.edges.map((e) => `- ${code(`${e.file}:${e.line}`)} ${code(e.caller)} -> ${code(e.target)} (defined at line ${e.targetLine})`), ""] : []),
    ]),
    "## What the frozen rules read now", "", "Reported, not decided again. The product keeps the simple method.", "",
    ...table(["", "Original", "Corrected"], [
      ["The choice rule", r.choice.original.reason, r.choice.corrected.reason],
      ["The success bar", verdict(r.choice.original.bar), verdict(r.choice.corrected.bar)],
    ]),
    "## The 1A baseline", "",
    r.firstBaseline.moved ? "The 1A report moved. Its original is kept beside it." : "It did not move. The 1A report rebuilds byte for byte with the corrected parser, so there is no second copy.", "",
    "## Limits", "",
    `- ${plural(r.edges.length, "small project")}, written for this benchmark. The figures say nothing about how often a real project is divided well.`,
    "- The labels were written by Claude sessions, not by engineers who know the projects.",
    `- Every link the parser added is in ${r.edges.filter((p) => p.edges.length).map((p) => p.project).join(", ") || "no project"}, so what the correction does to a score is seen on that project alone.`,
    "- The set has been read since it was opened. A change made because of these figures would need a new set to be tested on.", "",
  ];
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

/** Everything the comparison reads, checked first. */
export function readCompare() {
  for (const [name, want] of Object.entries(ORIGINAL_FILES)) if (sha(`${ORIGINAL}/${name}`) !== want) throw new Error(`${ORIGINAL}/${name} is not the original file`);
  const problems = protocolProblems(readProtocol());
  if (problems.length) throw new Error(problems.join("\n  "));
  const heldOut = readJson(HELD_OUT), now = { method: hashMethod().sha256, heldOut: hashHeldOut().sha256 };
  for (const k of ["method", "heldOut"]) if (now[k] !== BEFORE[k]) throw new Error(`the ${k} hash changed between the two runs, so the parser is not the only difference`);
  return {
    original: readJson(`${ORIGINAL}/1b-partition.json`), corrected: readJson(`${SAVED}/1b-partition.json`), heldOut,
    edges: addedEdges(heldOut.cases),
    runs: { parserChange: PARSER_CHANGE, openedAt: OPENED_AT, original: BEFORE, corrected: now, ...(TAKEN_AGAIN ? { methodTakenAgain: TAKEN_AGAIN } : {}) },
    firstBaseline: { moved: Object.entries(FIRST_BASELINE).some(([name, want]) => sha(`${SAVED}/${name}`) !== want), sha256: FIRST_BASELINE },
  };
}

function main(argv) {
  const { values } = parseArgs({ args: argv, options: { check: { type: "boolean" } }, strict: true, allowPositionals: false });
  const result = buildCompare(readCompare());
  const files = { "1b-corrected.json": `${JSON.stringify(result, null, 1)}\n`, "1b-corrected.md": renderCompare(result) };
  if (values.check) {
    const differ = Object.entries(files).filter(([name, text]) => !existsSync(join(REPO, SAVED, name)) || readFileSync(join(REPO, SAVED, name), "utf-8") !== text).map(([name]) => name);
    console.log(differ.length ? `not what the two reports give now: ${differ.join(", ")}` : "the rebuilt comparison equals the saved one, byte for byte");
    return differ.length ? 1 : 0;
  }
  for (const [name, text] of Object.entries(files)) writeFileSync(join(REPO, SAVED, name), text);
  console.log(`written: ${Object.keys(files).join(", ")} in ${SAVED}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    process.stderr.write(`bench:arch:1b:compare: ${e.message}\n`);
    process.exitCode = 2;
  }
}
