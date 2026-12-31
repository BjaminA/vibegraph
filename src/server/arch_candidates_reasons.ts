// WHY A CANDIDATE COMPONENT IS ONE PART, and what the code says about a shared
// service, a start and unassigned code (RoadmapV2 1B), in words that can be
// checked against the finished view. Read AFTER every placement is made:
// nothing here is handed to the evidence, the blocks or the partition.
//
// The partition records a reason for many joins, in words that held when it
// joined, and names a piece of code by its first function. Here the same
// reasons are counted again on the finished components, with the functions the
// evidence is about, and one that no longer holds is left out. Two kinds of
// join record none: what stands together inside one file, and pieces that share
// most of what they use. For a component left with no reason, one is derived
// from what ties its members, or from what a single member is tied to.
//
// What the partition recorded for a shared service or a start is not printed:
// it counted parts as they were at that moment. Here the pieces of code that
// use one are counted in the components they ended in.

import { Groups } from "./arch_candidates_blocks.ts";
import type { BlockGraph, CandidateParameters, EvidenceEdge, EvidenceGraph, Partition, Unit } from "./arch_candidates_types.ts";

export type Standing = "shared" | "starting" | "component" | "unassigned";
interface Input {
  ev: EvidenceGraph;
  g: BlockGraph;
  part: Partition;
  parameters: CandidateParameters;
  from: Map<string, EvidenceEdge[]>;
  into: Map<string, EvidenceEdge[]>;
  /** where a unit outside the component ended up */
  standing: (unit: string) => Standing;
  /** the ids of the components that hold a unit */
  homes: (unit: string) => string[];
}
interface Members { blocks: number[]; units: Unit[]; stores: string[] }
export interface Reasons {
  component: (m: Members) => string[];
  sharedCode: (m: Members) => string;
  sharedStore: (store: string) => string;
  start: (m: Members) => string;
  /** a function, class or entry point that nothing above holds */
  alone: (u: Unit) => string;
  /** a file most of whose code is in no component; `defines` counts who keeps the tables it defines */
  file: (units: Unit[], named: Unit[], defines: number) => string;
  /** a test or generated file; `tied` says whether the evidence ties it to code in a component */
  follower: (kind: NonNullable<Unit["follower"]>, tied: boolean) => string;
}

export const some = (names: string[], n = 3) => `${names.slice(0, n).join(", ")}${names.length > n ? ` and ${names.length - n} more` : ""}`;
const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();
/** Several functions the partition moved as one are said to be one. */
const asOne = (names: string[]) => `${some(names)}${names.length > 1 ? " (one piece of code)" : ""}`;
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const ASIDE = "tests and generated code aside";
const HOPS = new Set(["launch", "crossing"]);
const WHERE: Record<Standing, string> = { shared: "shared code", starting: "starting code", component: "code of another candidate", unassigned: "unassigned code" };
const TIES = [...Object.values(WHERE), "tests or generated code", "a start or a call between programs"];

/** How many pieces of code use or write a thing, and how many of those are in
 *  this component. Counted when all is placed: what the partition recorded
 *  held when it joined, and a later join can make it untrue. */
function shareOf(verb: "use" | "write", users: number[], here: Set<number>): string {
  const n = users.length, k = users.filter((u) => here.has(u)).length;
  if (n < 2) return n ? `1 piece of code ${verb}s it, which is ${k ? "here" : "elsewhere"}` : `no piece of code ${verb}s it`;
  return `${n} pieces of code ${verb} it, ${k === n ? "all" : k || "none"} of them here`;
}

const notCounted = (n: number) => (n ? `. Not counted: ${n} line${n === 1 ? "" : "s"} in tests, generated code or a start, or marked as not used to join` : "");
const FOLLOWER = { test: "a test file", generated: "generated code" };

export function reasonsOf({ ev, g, part, parameters, from, into, standing, homes }: Input): Reasons {
  const storeNames = [...g.writers.keys()].sort(); // numbered after the blocks, as the partition does
  const follows = (u: string) => !!ev.units.get(u)?.follower;
  const first = (b: number) => g.blocks[b].units[0];

  /** A reason that names no code speaks of a whole group (Leiden gives one). */
  const ofGroup = (b: number) => part.reasons.has(b) && !part.reasons.get(b)!.startsWith(first(b));

  function recordedForBlock(b: number, here: Set<number>): string[] {
    const said = part.reasons.get(b);
    if (!said || ofGroup(b)) return [];
    const uses = g.blocks[b].units.flatMap((u) => into.get(u) ?? []).filter((e) => g.blockOf.get(e.from) !== b);
    const counted = uses.filter((e) => !e.notJoining && !follows(e.from));
    const name = asOne(sorted(counted.length ? counted.map((e) => e.to) : g.blocks[b].units));
    const users = [...(g.usedBy.get(b) ?? [])], isStart = (u: number) => part.wiring.has(u);
    const larger = said.endsWith("and it holds more code of its own than that");
    const starts = / (\d+) other parts are started by it/.exec(said);
    let text: string, left = uses.filter((e) => !counted.includes(e));
    if (users.length === 1 && said === `${first(b)} is used only by ${first(users[0])}`) text = `${name} is used only by ${asOne(sorted(counted.map((e) => e.from)))}`;
    else if (starts) return [`${name} starts or hooks up ${starts[1]} other files or parts of the code, and this component holds more pieces of code than that`];
    else if (larger) text = `${name}: ${shareOf("use", users, here)}. This component holds more pieces of code than use it`;
    else {
      // the partition leaves starts out of this count
      const plain = users.filter((u) => !isStart(u));
      if (!plain.some((u) => here.has(u))) return []; // no reason to be here
      left = uses.filter((e) => !counted.includes(e) || isStart(g.blockOf.get(e.from)!));
      text = `${name}: ${shareOf("use", plain, here)}`;
    }
    return [`${text}${notCounted(left.length)}`];
  }
  function recordedForStore(s: string, here: Set<number>): string[] {
    if (!part.reasons.get(g.blocks.length + storeNames.indexOf(s))?.startsWith(s)) return [];
    const writers = [...g.writers.get(s)!];
    if (writers.length > 1) return [`${s}: ${shareOf("write", writers, here)}`];
    return [`${s} is written only by ${asOne(sorted([...ev.stores.get(s)!.writers].filter((u) => !follows(u))))}, ${ASIDE}`];
  }

  // ── derived, where the partition recorded nothing ─────────────────────
  /** Every kind of tie these units have to anything but themselves and the stores given. */
  function tiesOf(units: Unit[], stores: string[]): string[] {
    const own = new Set(units.map((x) => x.id));
    const to = new Set<string>(), reads = new Set<string>(), writes = new Set<string>();
    for (const x of units) {
      for (const e of [...(from.get(x.id) ?? []), ...(into.get(x.id) ?? [])]) {
        const other = own.has(e.from) ? e.to : e.from;
        if (own.has(other)) continue;
        if (e.type === "read") reads.add(e.to);
        else if (e.type === "shared-write") { if (!stores.includes(e.to)) writes.add(e.to); }
        else if (HOPS.has(e.type)) to.add("a start or a call between programs");
        else if (follows(other)) to.add("tests or generated code");
        else to.add(WHERE[standing(other)]);
      }
    }
    return [...TIES.filter((x) => to.has(x)), ...(reads.size ? [`what it reads (${some(sorted(reads))})`] : []), ...(writes.size ? [`what it writes with other code (${some(sorted(writes))})`] : [])];
  }
  /** One function, class or program: what it is, and every kind of tie it has. */
  function single({ units, stores }: Members, u: Unit): string {
    const what = u.entry ? "an entry point the outside starts" : u.kind === "remainder" ? "the top-level code of one file" : `a single ${u.kind}`;
    const beside = units.length > 1 ? `, with the top-level code of its file` : "";
    const ties = tiesOf(units, stores);
    const keeps = stores.length ? ` It keeps ${some(stores)}.` : "";
    return `${what}${beside}.${keeps} The evidence ties it to ${ties.length ? `nothing ${stores.length ? "else " : ""}but ${and(ties)}` : "no other code"}`;
  }

  /** One piece in one file: do its calls connect it, and if not, the stores it works on? */
  function insideOneFile(units: Unit[], named: Unit[]): string | null {
    const ids = new Set(named.map((u) => u.id)), t = new Groups<string>();
    const whole = () => new Set(named.map((u) => t.find(u.id))).size === 1;
    let calls = false;
    for (const u of named) for (const e of from.get(u.id) ?? []) if (e.type === "call" && !e.notJoining && ids.has(e.to)) { t.join(e.from, e.to); calls = true; }
    const on: string[] = [];
    if (!whole()) for (const [s, { writers, readers }] of [...ev.stores].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const here = named.filter((u) => writers.has(u.id) || readers.has(u.id));
      if (new Set(here.map((u) => t.find(u.id))).size < 2) continue;
      for (const u of here) t.join(here[0].id, u.id);
      on.push(s);
    }
    if (!whole()) return null;
    const how = [...(calls ? ["calls inside that file"] : []), ...(on.length ? [`work on the same store (${some(on)})`] : [])];
    return `all of it is in one file, ${named[0].file}, connected by ${and(how)}${units.length > named.length ? ". The top-level code of that file is kept with it" : ""}`;
  }

  /** Pieces no call ties: is most of what each uses, and others use too, used by another piece here? */
  function sharing(blocks: number[], files: number): string {
    const pieces = `${blocks.length} pieces of code in ${files === 1 ? "one file" : `${files} files`}`;
    const tied = blocks.some((b) => blocks.some((c) => g.uses.get(b)?.has(c)));
    const usesOf = new Map(blocks.map((b) => [b, new Set<number | string>([
      ...[...(g.uses.get(b) ?? [])].filter((h) => g.usedBy.get(h)!.size > 1),
      ...storeNames.filter((s) => g.writers.get(s)!.size > 1 && g.writers.get(s)!.has(b)),
    ])]));
    const t = new Groups<number>(), common = new Set<number | string>(), covered = new Set<number>();
    for (const b of blocks) for (const c of blocks) {
      if (b === c) continue;
      const mine = usesOf.get(b)!, both = [...mine].filter((h) => usesOf.get(c)!.has(h));
      if (both.length <= mine.size * parameters.majority) continue;
      t.join(b, c);
      covered.add(b);
      for (const h of both) common.add(h);
    }
    const whole = covered.size === blocks.length && new Set(blocks.map((b) => t.find(b))).size === 1;
    if (!whole || tied) return `${pieces}. No reason can be given here for keeping them together`;
    const own = new Set(blocks);
    const nameOf = (h: number | string) => (typeof h === "string" ? h : asOne(sorted(g.blocks[h].units.flatMap((u) => into.get(u) ?? []).filter((e) => !e.notJoining && own.has(g.blockOf.get(e.from)!)).map((e) => e.to))));
    const list = sorted([...common].map(nameOf));
    return `${pieces}, with no call or import between them. Of the things each one uses that other code uses too, most are used by another piece here: ${list.slice(0, 3).join("; ")}${list.length > 3 ? `; and ${list.length - 3} more` : ""}`;
  }

  /** Pieces a search put together as a group: do their own lines connect them? */
  function grouped({ blocks }: Members, files: number): string {
    const t = new Groups<number>(), own = new Set(blocks);
    for (const b of blocks) for (const c of g.uses.get(b) ?? []) if (own.has(c)) t.join(b, c);
    for (const ws of g.writers.values()) { const [w, ...more] = [...ws].filter((b) => own.has(b)); for (const x of more) t.join(w, x); }
    const whole = new Set(blocks.map((b) => t.find(b))).size === 1;
    return `${blocks.length} pieces of code in ${files === 1 ? "one file" : `${files} files`}, put together by a search over the whole graph, which gives no reason for each join. Calls, imports and writes to one store ${whole ? "connect all of them" : "do not connect all of them"}`;
  }

  // ── what stands outside the components ────────────────────────────────
  /** How many pieces of code use or write a thing, starts aside, and in how many components they ended. */
  function spread(verb: "use" | "write", users: Iterable<number>): string {
    const per = new Map<string, number>();
    let n = 0, outside = 0;
    for (const b of users) {
      const units = g.blocks[b].units;
      if (units.some((u) => standing(u) === "starting")) continue;
      n++;
      const at = new Set(units.flatMap(homes));
      if (!at.size) outside++;
      for (const c of at) per.set(c, (per.get(c) ?? 0) + 1);
    }
    if (!n) return `no piece of code ${verb}s it`;
    const all = n === 1 ? `1 piece of code ${verb}s it` : `${n} pieces of code ${verb} it`, k = n - outside;
    if (!k) return `${all}, in no component`;
    const where = per.size === 1 ? "in one component" : `in ${per.size} components, the most in one being ${Math.max(...per.values())}`;
    return `${all}: ${k} ${where}${outside ? `, and ${outside} in no component` : ""}`;
  }
  /** The lines a count leaves out. */
  const leftOut = (lines: EvidenceEdge[]) => notCounted(lines.filter((e) => e.notJoining || follows(e.from) || standing(e.from) === "starting").length);

  function sharedCode({ blocks, units }: Members): string {
    const own = new Set(blocks), ids = new Set(units.map((u) => u.id));
    const users = new Set(blocks.flatMap((b) => [...(g.usedBy.get(b) ?? [])]).filter((u) => !own.has(u)));
    const nameOf = (b: number) => (blocks.length > 1 ? asOne(sorted(g.blocks[b].units)) : "it");
    const what = blocks.flatMap((b) => (g.wrapperBlocks.has(b) ? [`${nameOf(b)} is in a file that wraps an outside tool, and touches no store itself`]
      : g.ubiquitous.has(b) ? [`${g.usedBy.get(b)!.size} of the ${g.uses.size} pieces of code that use any other use ${nameOf(b)}, starts counted, and the evidence shows it reaching no store`] : []));
    return `${[...what, spread("use", users)].join("; ")}${leftOut(units.flatMap((u) => into.get(u.id) ?? []).filter((e) => !ids.has(e.from)))}`;
  }
  const sharedStore = (s: string) => `${spread("write", g.writers.get(s) ?? [])}${leftOut(into.get(s) ?? [])}`;

  function start({ blocks }: Members): string {
    const own = new Set(blocks), files = new Set(blocks.flatMap((b) => [...(g.mounts.get(b) ?? [])]));
    const only = blocks.flatMap((b) => [...(g.uses.get(b) ?? [])]).filter((h) => !own.has(h) && [...g.usedBy.get(h)!].every((u) => own.has(u)));
    const said = [
      ...(files.size ? [`it imports or calls code in ${files.size} file${files.size === 1 ? " that has entry points of its" : "s that have entry points of their"} own`] : []),
      ...(only.length ? [`by the lines that can join code, it is the only user of ${new Set(only).size} piece${new Set(only).size === 1 ? "" : "s"} of code kept apart from it`] : []),
    ];
    return said.join("; ") || "no reason can be given here for calling it a start";
  }

  // ── what nothing holds ────────────────────────────────────────────────
  function tied(units: Unit[], aside: string): string {
    const ties = tiesOf(units, []).map((t) => (t === WHERE.component ? "code in a component" : t));
    return ties.length ? `the evidence ties it to nothing but ${and(ties)}` : `no call, import or store ties it to any other code the parsers read. Not counted: ${aside}`;
  }
  const alone = (u: Unit) => (u.follower ? `it is in ${FOLLOWER[u.follower]} that is in no component`
    : tied([u], "a use by its own file's top-level code, and a call the parser could not link"));
  function file(units: Unit[], named: Unit[], defines: number): string {
    if (defines) return "it defines tables that no one component keeps all of";
    const k = named.filter((u) => homes(u.id).length).length;
    if (k) return `${k} of its ${named.length} functions and classes ${k === 1 ? "is" : "are"} in a component, which is not most of them`;
    return tied(units, "a call the parser could not link");
  }
  const follower: Reasons["follower"] = (kind, isTied) => `${FOLLOWER[kind]}: ${isTied ? "no one component holds more than half of the code in components that it is tied to" : "the evidence ties it to no code in a component"}`;

  const component = (m: Members): string[] => {
    const here = new Set(m.blocks);
    const recorded = sorted([...m.blocks.flatMap((b) => recordedForBlock(b, here)), ...m.stores.flatMap((s) => recordedForStore(s, here))]);
    if (recorded.length) return recorded;
    const named = m.units.filter((u) => u.kind !== "remainder"), files = new Set(m.units.map((u) => u.file)).size;
    if (named.length < 2 && files === 1) return [single(m, named[0] ?? m.units[0])];
    if (m.blocks.length > 1) return [m.blocks.some(ofGroup) ? grouped(m, files) : sharing(m.blocks, files)];
    const inFile = files === 1 ? insideOneFile(m.units, named) : null;
    if (inFile) return [inFile];
    const members = m.units.map((u) => u.id).sort().join("\n");
    if (g.cycles.some((c) => c.keptWhole && c.members.join("\n") === members)) return ["its members depend on one another in a circle, which is listed under the cycles"];
    return [`one piece of code in ${files === 1 ? "one file" : `${files} files`}. No reason can be given here for keeping it together`];
  };
  return { component, sharedCode, sharedStore, start, alone, file, follower };
}
