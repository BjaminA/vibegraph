// `vibegraph architecture --candidates`: candidate components,
// each a guess at one responsibility, however it is deployed. Zero tokens, and
// it writes NOTHING: no group, no map, no export. A preview for a person.
//
// The only shipping code that reads src/server/arch_candidates*.ts.
import { resolve } from "node:path";
import { buildCandidates } from "../../src/server/arch_candidates.ts";
import { candidateFacts } from "../../src/server/arch_candidates_input.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { buildStackIndex } from "../../src/server/stack.ts";
import { loadEnvelope } from "../quality_check.mjs";
import { cliPath } from "./winpath.mjs";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const edgeLine = (e) => `${e.type.padEnd(12)} ${e.from} -> ${e.to}  (${e.at})${e.notJoining ? `  [not used to join: ${e.notJoining}]` : ""}`;

/** The counts of bench/results/arch/1b-partition.json, held-out set, both unit
 *  kinds. bench/ does not ship, so they are written here, and
 *  test/arch_candidates_report.test.mjs fails when the two differ. The set was
 *  opened before the parser linked calls to a function further down a Python
 *  file, so `originalRun` keeps what the candidates scored then (1b-original/). */
export const HELD_OUT = {
  projects: 4,
  openedBeforeParserCorrection: true,
  candidates: { joinsRight: 45, joins: 49, linksFound: 45, links: 70 },
  existingGroups: { joinsRight: 59, joins: 112, linksFound: 59, links: 70 },
  originalRun: { joinsRight: 46, joins: 47, linksFound: 46, links: 70 },
};
const { candidates: ours, existingGroups: theirs, originalRun: first } = HELD_OUT;
/** Why the preview is experimental: it missed the bar set before it was scored. */
export const EXPERIMENTAL = {
  value: true,
  reason: `it missed its accuracy bar. On ${HELD_OUT.projects} small test projects it was not built for, it kept ${ours.joinsRight} of ${ours.joins} joins right but found only ${ours.linksFound} of ${ours.links} links, where the existing groups find ${theirs.linksFound}. Those projects had been opened before the parser was corrected, and the original run scored ${first.joinsRight} of ${first.joins} and ${first.linksFound} of ${first.links}. One responsibility is often split into several candidates`,
  heldOut: HELD_OUT,
};

/** The whole view as text: every member and every piece of evidence. A boundary
 *  lists every line that crosses it. It refers to each shared service, shared
 *  store and start its two sides meet in, with one line of code for each side;
 *  the symbols and the other lines are in that record's own section. A label
 *  and a "why" are summaries of a full list. */
export function renderCandidates(v) {
  const label = new Map(v.components.map((c) => [c.id, c.label]));
  const named = (id) => `${id} (${label.get(id) ?? "?"})`;
  const out = [];
  const section = (title, items, lines) => { out.push("", `${title}: ${items.length || "none"}`); for (const x of items) out.push(...lines(x)); };
  const evidence = (list, at = "      ") => list.map((e) => `${at}${edgeLine(e)}`);

  out.push(`EXPERIMENTAL: ${EXPERIMENTAL.reason}.`, "", "CANDIDATE COMPONENTS. " + v.notice, "",
    `${plural(v.system.files, "file")}, ${plural(v.system.entryPoints, "entry point")}, ${plural(v.system.symbols, "symbol")}: ${plural(v.system.components, "candidate component")}`);
  if (v.subsystems) section("Subsystems", v.subsystems, (s) => [`  ${s.id}: ${s.reason}`, ...s.components.map((c) => `    ${named(c)}`)]);
  section("Components", v.components, (c) => [
    "", `  ${c.id}  ${c.label}`,
    ...(c.entryPoints.length ? ["    entry points:", ...c.entryPoints.map((e) => `      ${e}`)] : []),
    "    modules and symbols:",
    ...c.modules.map((m) => `      ${m.file}${m.symbols.length ? `: ${m.symbols.map((s) => s.slice(m.file.length + 1)).join(", ")}` : ""}${m.basis === "location" ? "  [WEAK: placed only by where it is kept]" : ""}`),
    ...(c.stores.length ? [`    keeps: ${c.stores.join(", ")}`] : []),
    ...(c.tests.length ? [`    tests: ${c.tests.join(", ")}`] : []),
    ...(c.generated.length ? [`    generated: ${c.generated.join(", ")}`] : []),
    ...(c.packages.length ? [`    ${c.packages.length === 1 ? "package" : "packages"}: ${c.packages.join(", ")}`] : []),
    ...(c.overlapping.length ? [`    also in another component: ${c.overlapping.join(", ")}`] : []),
    "    why:", ...c.reasons.map((r) => `      ${r}`),
    ...(c.evidence.length ? ["    evidence inside:", ...evidence(c.evidence)] : []),
  ]);
  section("Shared services and shared stores, outside the tree", v.shared, (s) => [`  ${s.id}: ${s.symbols.join(", ")}`, `    why: ${s.reason}`, `    used by: ${s.usedBy.map(named).join(", ") || "no component"}`, ...evidence(s.evidence)]);
  section("Starts and wiring, outside the tree", v.wiring, (w) => [`  ${w.symbols.join(", ")}`, `    why: ${w.reason}`, `    starts, uses or hooks up: ${w.starts.map(named).join(", ") || "no component"}`, ...evidence(w.evidence)]);
  // a boundary refers to a shared service or a start by what its section above
  // begins with. Every symbol again on every boundary would double the page
  const KIND = { code: "shared service", store: "shared store", start: "start" };
  const sideLine = (id, e) => `        ${id}, ${e.of === 1 ? "its one line" : `one of its ${e.of} lines`}: ${edgeLine(e)}${e.mounts ? `  [of this side, that file holds ${e.mounts.join(", ")}]` : ""}`;
  const meeting = (b, m) => [`      ${KIND[m.kind]} ${m.ref}`, sideLine(b.a, m.a), sideLine(b.b, m.b)];
  section("Boundaries", v.boundaries, (b) => [
    `  ${named(b.a)} | ${named(b.b)}`, `    why: ${b.reason}`,
    ...(b.crossing.length ? ["    evidence that crosses:", ...evidence(b.crossing)] : []),
    ...(b.shared.length ? ["    both meet in, with one line for each side (every symbol and every line is in its section above):", ...b.shared.flatMap((m) => meeting(b, m))] : []),
  ]);
  if (v.boundariesNotListed) out.push(`  and ${plural(v.boundariesNotListed, "more pair that meets", "more pairs that meet")} only in a shared service, a shared store or a start`);
  section("Workflows that reach another component, or were not followed to the end", v.overlaps.filter((o) => o.reaches.length || o.stopped), (o) => [`  ${o.entryPoint} reaches ${o.reaches.map(named).join(", ") || "no other component in the part that was followed"}${o.stopped ? "  [the walk stopped at its limit]" : ""}`, ...evidence(o.evidence)]);
  // a circle inside one part of one file is not among them: it is one part already
  section("Cycles between parts of the code", v.cycles, (c) => [`  ${c.members.join(", ")}`, ...(c.keptWhole ? [] : ["    it holds more than half of the parts the files were first read as, so it was not joined as one"]), ...evidence(c.evidence)]);
  // what no section above printed: a test's calls, a use by unassigned code
  const said = new Set(out.map((l) => l.trim()));
  section("Other evidence, not listed above", v.edges.filter((e) => !said.has(edgeLine(e))), (e) => evidence([e], "  "));
  section("Unassigned files and entry points", v.unassigned, (u) => [`  ${u.id}: ${u.reason}`]);
  section("Unassigned functions and classes", v.unassignedSymbols, (u) => [`  ${u.id}: ${u.reason}`]);
  if (v.followers) out.push(`  and ${plural(v.followers.symbols, "function or class", "functions and classes")} in ${plural(v.followers.files, "test or generated file")}: ${v.followers.rule}`);
  section("Not covered", v.notCovered, (u) => [`  ${u.id}: ${u.reason}`]);
  section("Partly read", v.partlyRead, (u) => [`  ${u.id}: ${u.reason}`]);
  section("Packages, which join and split nothing", v.packages, (p) => [`  ${p.id} (${plural(p.files.length, "file")}): ${p.files.join(", ")}`]);
  const loose = v.system.files - v.packages.reduce((n, p) => n + p.files.length, 0);
  if (loose) out.push(`  ${plural(loose, "file")} in no package: no folder above holds a manifest`);
  out.push("", "Limits:", ...v.limits.map((l) => `  ${l}`));
  return out;
}

export function runArchitectureCandidates({ root, envelope, pipeline, json = false }) {
  const absRoot = resolve(cliPath(root));
  // the envelope cache is a file too: this command writes none
  const loaded = loadEnvelope(absRoot, envelope, pipeline ?? {});
  const env = loaded.envelope, messages = [];
  const failed = Object.keys(loaded.parseErrors ?? {});
  if (failed.length) messages.push(`parse errors (those files carry no IR): ${failed.join(", ")}`);
  const facts = candidateFacts(absRoot, env, { stack: buildStackIndex(env, absRoot), crossings: buildCrossingIndex(env), ledger: loaded.ledger ?? null });
  const { view } = buildCandidates(facts);
  return { lines: json ? [JSON.stringify({ experimental: EXPERIMENTAL, ...view }, null, 2)] : renderCandidates(view), messages, exitCode: 0 };
}
