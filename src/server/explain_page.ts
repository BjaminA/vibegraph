// E8 (PLAN-M-EXPLAIN.md, 2026-12-08; proposal §2 and §3.8): the EXPLAIN page,
// "how is this set up?" for a person who has not seen the code. Built with no
// model, from slices VibeGraph already holds: the plan's objective, the
// ratified Brief and the stated facts (1, 7), the system map with the plan on
// it (2, 3), functional subsystems by folder (4), schedules (5), model calls
// (6), dated observations (8), the open plan (9). Every line says its kind
// (DERIVED read from the code, STATED said or agreed by a person, PLANNED the
// plan, OBSERVED a dated check, PROPOSED waiting for a person), where it comes
// from, and STALE / OLD where its source moved on. A section with nothing to
// say says so; nothing is filled in.
//
// Every word that DESCRIBES is a term of describe-vocabulary.json (said with
// `say`, which refuses a term it does not hold), and every line carries its
// terms as `facet:id`, so two systems' pages compare term by term
// (src/shared/describe_profile.ts). Names, files and evidence are quoted.
// Each thing carries its terms ONCE, so a profile's count is a number of
// things: a process its place and part on the map's place lines, a hop its
// channels and its target's part, a schedule its cadence and source, a model
// call its binding, a subsystem its entry kinds; a line that only sums or
// repeats them (where each part runs, the model calls' head) carries its kind.

import type { ArchModelRecord, ArchNodeRecord } from "../shared/protocol";
import type { Plan, PlanReconcile } from "../shared/plan_types";
import type { BriefRecord, BriefLine } from "../shared/brief_types";
import { MARK_WORDS, channelTerms } from "../shared/edge_grammar.ts";
import { unprovenOtherCrossings } from "../shared/arch_trust.ts";
import { defineTerm, isTerm, say, term, VOCAB_VERSION } from "../shared/describe_vocab.ts";
import { deriveSubsystems, type Subsystem } from "./explain_subsystems.ts";
import { type FactLine } from "./stated_facts.ts";
import { ageOf, type ObservedFile } from "./observed_store.ts";
import { scheduleLine, scheduleTerms, type DerivedSchedule } from "./derived_schedules.ts";
import { modelCallLine, type ModelCall } from "./model_calls.ts";

export type ExplainKind = "DERIVED" | "STATED" | "PLANNED" | "OBSERVED" | "PROPOSED";
/** `terms`: the line's terms of describe-vocabulary.json, its kind first. */
export interface ExplainLine { text: string; kind: ExplainKind; terms: string[]; cite?: string; stale?: string; old?: boolean }
export interface ExplainBlock { title: string; lines: ExplainLine[] }
export interface ExplainSection { n: number; id: string; term: string; title: string; from: string; lines: ExplainLine[]; blocks?: ExplainBlock[]; empty?: string }
export interface ExplainPage { title: string; subsystem: string | null; at: string; vocabulary: string; sections: ExplainSection[]; counts: Record<ExplainKind, number>; subsystems: string[] }

/** The kind's term, then the rest, each once. */
const tagged = (kind: ExplainKind, ...rest: Array<string | false | null | undefined>): string[] =>
  [...new Set([term("kind", kind.toLowerCase()), ...rest.filter((t): t is string => !!t)])];
const partTerms = (ns: ArchNodeRecord[]) => ns.map((n) => n.category).filter((c): c is NonNullable<typeof c> => !!c).map((c) => term("part", c));

export interface ExplainInputs {
  title: string;
  files: readonly string[];
  entryPoints: ReadonlyArray<{ id: string; kind: string; label: string; file: string }>;
  /** the map: the store applied, and the plan on it when one is open (plan_map_md.ts) */
  model: ArchModelRecord;
  plan: Plan | null;
  rec: PlanReconcile | null;
  brief: BriefRecord["ratified"] | null;
  facts: FactLine[];
  observed: ObservedFile;
  schedules: DerivedSchedule[];
  modelCalls: ModelCall[];
  constraints: ReadonlyArray<{ id: string; text: string; scope?: { all?: boolean; files?: string[]; entryPointIds?: string[] }; status?: string }>;
}

const KINDS: ExplainKind[] = ["DERIVED", "STATED", "PLANNED", "OBSERVED", "PROPOSED"];
const nodeKind = (n: ArchNodeRecord): ExplainKind => (n.source === "planned" ? "PLANNED" : n.source === "proposed" ? "PROPOSED" : n.source === "stated" || n.labelSource === "stated" ? "STATED" : "DERIVED");
const firstRef = (n: { refs?: Array<{ file: string }> }) => n.refs?.[0]?.file;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const inFolder = (folder: string | null) => (f: string | undefined) => folder === null || (!!f && (folder === "" ? !f.includes("/") : f.startsWith(folder)));

export function buildExplain(x: ExplainInputs, opts: { subsystem?: string | null; now?: Date } = {}): ExplainPage | { error: string } {
  const now = opts.now ?? new Date();
  const subsystems = deriveSubsystems({ files: x.files, entryPoints: x.entryPoints, model: x.model });
  const want = opts.subsystem === undefined || opts.subsystem === null ? null : opts.subsystem.replace(/^\.?\/?/, "").replace(/([^/])$/, "$1/");
  const sub = want === null ? null : subsystems.find((s) => s.id === want || s.id === `${want}` || s.label === opts.subsystem);
  if (want !== null && !sub) return { error: `no subsystem ${opts.subsystem}: the subsystems are ${subsystems.map((s) => s.label).join(", ")}` };
  const here = inFolder(sub ? sub.id : null);
  const subEps = new Set((sub ? sub.entryPoints : x.entryPoints).map((e) => e.id));
  const m = x.model;
  const nodes = m.nodes.filter((n) => !sub || n.source === "planned" || (n.entryPoints ?? []).some((ep) => subEps.has(ep)));
  const shown = new Set(nodes.map((n) => n.id));
  const label = (id: string) => m.nodes.find((n) => n.id === id)?.label ?? id;
  const scope = sub ? ` (subsystem ${sub.label})` : "";

  // 1. what it is for
  // a Brief word is a term only when it is a core word: a project's own word would not compare
  const brief = (l: BriefLine): ExplainLine => ({
    text: l.text, kind: "STATED", terms: tagged("STATED", ...l.words.map((w) => `function:${w}`).filter(isTerm), term("freshness", l.stale?.length ? "stale" : "fresh")),
    cite: l.cites.slice(0, 3).join(", ") || "INFERRED: cites nothing", ...(l.stale?.length ? { stale: `${say("freshness", "stale")}: ${(l.staleWhy ?? ["a line it cites changed"])[0]}` } : {}),
  });
  const factOut = (f: FactLine): ExplainLine => {
    const kind: ExplainKind = f.entry.status === "ratified" ? "STATED" : "PROPOSED";
    return {
      text: f.entry.what.text, kind, terms: tagged(kind, term("fact-topic", f.entry.what.topic), term("freshness", f.state.state)),
      cite: `"${f.entry.what.quote}" (${f.state.line ? `${f.entry.what.doc}:${f.state.line}` : f.entry.what.doc})`,
      ...(f.state.state !== "fresh" ? { stale: `${say("freshness", f.state.state)}: ${f.state.why}` } : {}),
    };
  };
  const s1: ExplainLine[] = [
    ...(x.plan?.objective ? [{ text: `Objective: ${x.plan.objective}`, kind: "STATED" as const, terms: tagged("STATED"), cite: `.vibegraph/plan.json, revision ${x.plan.revision}` }] : []),
    ...x.facts.filter((f) => f.entry.what.topic === "goal").map(factOut),
    ...(x.brief?.spec?.function ?? []).map(brief),
  ];

  // 2. the system map: places as zones, the processes inside, the hops between them
  const stated = m.groups.filter((g) => g.source === "stated" || g.source === "planned");
  const groupOf = (n: ArchNodeRecord) => { const ids = new Set<string>(); for (let g = n.group; g && !ids.has(g); g = m.groups.find((k) => k.id === g)?.parent) ids.add(g); return ids; };
  const procs = nodes.filter((n) => n.kind === "cluster" || n.kind === "broker");
  const zoneLines: ExplainLine[] = [];
  const placed = new Set<string>();
  for (const g of stated) {
    const inside = procs.filter((n) => groupOf(n).has(g.id) || g.wraps.includes(n.id));
    if (!inside.length) continue;
    inside.forEach((n) => placed.add(n.id));
    const kind: ExplainKind = g.source === "planned" ? "PLANNED" : "STATED";
    zoneLines.push({ text: `${g.label} (${say("place", g.kind)}): ${inside.map((n) => `${n.label}${n.source === "planned" ? ` (${say("build-status", "planned")})` : ""}`).join(", ")}`, kind, terms: tagged(kind, term("place", g.kind), ...partTerms(inside)), cite: ".vibegraph/architecture.json" });
  }
  const loose = procs.filter((n) => !placed.has(n.id));
  if (loose.length) zoneLines.push({ text: `${stated.length ? "In no stated place" : "Processes"}: ${loose.map((n) => `${n.label}${n.source === "planned" ? ` (${say("build-status", "planned")})` : ""}`).join(", ")}`, kind: "DERIVED", terms: tagged("DERIVED", ...partTerms(loose)), cite: "the map's clusters" });
  const hops = m.edges.filter((e) => shown.has(e.from) && m.nodes.find((n) => n.id === e.from)?.kind !== "tool");
  const hopLine = (e: (typeof hops)[number]): ExplainLine => {
    const c = e.channels;
    const bits = c ? [
      MARK_WORDS[`status:${c.status.value}`].words,
      ...(c.protection ? [MARK_WORDS[`protection:${c.protection.value}`].words] : []),
      MARK_WORDS[`interaction:${c.interaction.value}`].words + (c.interaction.schedule ? `, ${c.interaction.schedule}` : ""),
      ...c.checks.map((k) => MARK_WORDS[`checks:${k.value}`].words + (k.of ? ` (${MARK_WORDS["checks:partial"].words}: ${k.of.n} of ${k.of.m})` : "")),
      ...(c.conflicts ?? []).map((k) => `stated ${k.stated}, the code shows ${k.derived}`),
    ] : [];
    const kind: ExplainKind = c ? (c.status.kind === "STATED" ? "STATED" : c.status.kind) : e.source === "planned" ? "PLANNED" : "DERIVED";
    return {
      text: `${label(e.from)} → ${label(e.to)} · ${e.protocol}${bits.length ? ` (${bits.join("; ")})` : ""}${c?.alarm ? ` ! ${c.alarm}` : ""}`, kind,
      terms: tagged(kind, term("hop", e.kind), ...(c ? channelTerms(c) : [term("edge-status", e.source === "planned" ? "planned" : "built")]), ...partTerms([m.nodes.find((n) => n.id === e.to)].filter((n): n is ArchNodeRecord => !!n))),
      cite: e.planBoundary ? `plan boundary ${e.planBoundary}` : firstRef(e) ?? `${e.count} call site(s)`,
    };
  };
  const s2Blocks: ExplainBlock[] = [{ title: "Places and what runs in them", lines: zoneLines }, { title: "Hops", lines: hops.slice(0, 60).map(hopLine) }];
  if (hops.length > 60) s2Blocks[1].lines.push({ text: `${hops.length - 60} more hops (architecture.md lists every one)`, kind: "DERIVED", terms: tagged("DERIVED") });
  // 2026-12-09 (a field review): where the alarm fires, said; the crossings it does not mark, counted
  if (m.groups.some((g) => g.source !== "proposed")) {
    const other = unprovenOtherCrossings(m);
    s2Blocks[1].lines.push({ text: `The "!" alarm marks only a line between two stated groups of kind trust or zone that shows no check at every call site and no proven encryption.${other ? ` ${plural(other, "other line")} cross a stated group the alarm does not watch (a host, an account, a process, or a trust zone to one of those) and show neither: no alarm, only this count.` : ""}`, kind: "DERIVED", terms: tagged("DERIVED", term("place", "trust"), term("place", "zone")), cite: ".vibegraph/architecture.json" });
  }

  // 3. where each part runs
  const s3: ExplainLine[] = [];
  const epFile = new Map(x.entryPoints.map((e) => [e.id, e.file]));
  const folderOf = (f: string) => (f.includes("/") ? `${f.slice(0, f.lastIndexOf("/"))}/` : f);
  const rowFor = (title: string, members: ArchNodeRecord[], kind: ExplainKind, cite: string) => {
    if (!members.length) return;
    const built = members.every((n) => n.source === "planned") ? "planned"
      : members.some((n) => n.plannedAs?.verdict === "drifted") ? "drifted"
      : members.some((n) => n.source === "planned") ? "partly-built" : "built";
    const status = say("build-status", built);
    const roots = [...new Set(members.filter((n) => n.source !== "planned").flatMap((n) => (n.entryPoints ?? []).map((ep) => epFile.get(ep)).filter((f): f is string => !!f).map(folderOf)))].sort();
    const files = members.reduce((k, n) => k + (n.files ?? 0), 0);
    const what = members.length === 1 && members[0].label === title ? "" : `${members.map((n) => n.label).join(", ")} — `;
    s3.push({ text: `${title}: ${what}${status}${roots.length ? `; starts from ${roots.slice(0, 6).join(", ")}${roots.length > 6 ? ", …" : ""}${files ? ` (${plural(files, "file")} its threads reach)` : ""}` : ""}`, kind, terms: tagged(kind, term("build-status", built)), cite });
  };
  for (const g of stated) rowFor(g.label, procs.filter((n) => groupOf(n).has(g.id) || g.wraps.includes(n.id)), g.source === "planned" ? "PLANNED" : "STATED", ".vibegraph/architecture.json");
  if (!stated.length) for (const n of procs) rowFor(n.label, [n], nodeKind(n), "the map's clusters");
  else if (loose.length) rowFor("In no stated place", loose, "DERIVED", "the map's clusters");

  // 4. the subsystems, by folder
  const subsShown = sub ? [sub] : subsystems;
  const ruleFor = (s: Subsystem) => x.constraints.filter((c) => (c.scope?.files ?? []).some((f) => f.replace(/[*?].*$/, "").startsWith(s.id) || (s.id && s.id.startsWith(f.replace(/[*?].*$/, "")) && f.replace(/[*?].*$/, "") !== "")) || (c.scope?.entryPointIds ?? []).some((ep) => s.entryPoints.some((e) => e.id === ep)));
  const s4Blocks: ExplainBlock[] = subsShown.map((s) => {
    const kinds = s.entryPoints.reduce<Record<string, number>>((a, e) => ({ ...a, [e.kind]: (a[e.kind] ?? 0) + 1 }), {});
    const byKind = Object.entries(kinds).map(([k, n]) => `${n} ${say("entry", k)}`).join(", ");
    const entryTerms = Object.keys(kinds).map((k) => term("entry", k));
    const myCalls = x.modelCalls.filter((c) => inFolder(s.id)(c.file));
    const mySch = x.schedules.filter((c) => inFolder(s.id)(c.entry ?? c.cite.split(":")[0]));
    const calls = myCalls.length, sch = mySch.length;
    const rules = ruleFor(s);
    return { title: s.label, lines: [
      { text: `${plural(s.files.length, "file")}, ${plural(s.entryPoints.length, "entry point")}${byKind ? ` (${byKind})` : ""}, ${plural(s.tests, "test file")}${calls ? `, ${plural(calls, "model call")}` : ""}${sch ? `, ${plural(sch, "schedule")}` : ""}`, kind: "DERIVED" as const,
        terms: tagged("DERIVED", ...entryTerms), cite: `${s.id || "the project root"}` },
      ...(s.entryPoints.length ? [{ text: `Entry points: ${s.entryPoints.filter((e) => e.kind !== "test").slice(0, 8).map((e) => e.label).join(", ")}${s.entryPoints.filter((e) => e.kind !== "test").length > 8 ? ", …" : ""}`, kind: "DERIVED" as const, terms: tagged("DERIVED") }] : []),
      ...(s.groups.length ? [{ text: `In the stated places: ${s.groups.join(", ")}`, kind: "STATED" as const, terms: tagged("STATED"), cite: ".vibegraph/architecture.json" }] : []),
      ...rules.map((c) => { const kind: ExplainKind = c.status === "proposed" ? "PROPOSED" : "STATED"; return { text: `Rule: ${c.text}`, kind, terms: tagged(kind), cite: `.vibegraph/constraints.json ${c.id}` }; }),
    ] };
  });

  // 5. schedules; 6. model calls
  const s5 = x.schedules.filter((s) => here(s.entry ?? s.cite.split(":")[0])).map((s): ExplainLine => ({ text: scheduleLine(s).replace(/, (DERIVED|STATED) \([^()]*\)$/, ""), kind: s.kind, terms: tagged(s.kind, ...scheduleTerms(s)), cite: s.cite }));
  const calls = x.modelCalls.filter((c) => here(c.file));
  const s6 = calls.map((c): ExplainLine => ({ text: modelCallLine(c).replace(/ \([^()]*:\d+\):/, ":"), kind: "DERIVED", terms: tagged("DERIVED", term("model-binding", c.binding)), cite: `${c.file}:${c.line}` }));
  // one use can be called from two places (a Python tool and a Worker): a
  // schema or tool NAME a literal says at more than one site is said once; a
  // computed name is never matched, since two spellings prove nothing
  const byName = new Map<string, string[]>();
  for (const c of calls) if (c.name) byName.set(c.name, [...(byName.get(c.name) ?? []), c.file]);
  const shared = [...byName].filter(([, fs]) => fs.length > 1).map(([n, fs]) => `\`${n}\` at ${fs.length} sites (${[...new Set(fs)].join(", ")})`);
  const callsHead = `${calls.length} model call(s) bind their reply${shared.length ? `; the same named schema or tool is bound at more than one site: ${shared.join("; ")}` : ""}`;

  // 7. who decides what; 8. live state; 9. what is planned
  const s7 = x.facts.filter((f) => f.entry.what.topic !== "goal").map((f) => ({ ...factOut(f), text: `${f.entry.what.topic === "governance" ? "" : `${say("fact-topic", f.entry.what.topic)}: `}${f.entry.what.text}` }));
  const s8 = [...x.observed.observations].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((o): ExplainLine => {
    const a = ageOf(o, now);
    return {
      text: `${o.fact}: \`${o.command}\` → ${o.result}`, kind: "OBSERVED", terms: tagged("OBSERVED", term("actor", o.by), term("freshness", a.old ? "old" : "fresh")),
      cite: `${o.id}, ${o.at.slice(0, 16).replace("T", " ")} UTC (${a.words}), by ${say("actor", o.by)}`,
      ...(a.old ? { old: true, stale: `${say("freshness", "old")}: past its ${o.lifetimeHours % 24 ? `${o.lifetimeHours}-hour` : `${o.lifetimeHours / 24}-day`} lifetime, not current` } : {}),
    };
  });
  const s9: ExplainLine[] = [];
  if (x.plan && !x.plan.closed) {
    const name = (sec: string, id: string) => {
      const p = x.plan!;
      if (sec === "processes") return p.processes.find((i) => i.id === id)?.label ?? id;
      if (sec === "boundaries") { const b = p.boundaries.find((i) => i.id === id); return b ? `${b.id} ${b.from} → ${b.to}` : id; }
      return id;
    };
    for (const f of x.rec?.findings ?? []) {
      if (f.verdict === "realised" || f.verdict === "unverified") continue;
      s9.push({ text: `${say("plan-item", f.section)} ${name(f.section, f.id)}: ${say("plan-verdict", f.verdict)}${f.detail ? ` (${f.detail})` : ""}`, kind: "PLANNED", terms: tagged("PLANNED", term("plan-item", f.section), term("plan-verdict", f.verdict)), cite: `.vibegraph/plan.json ${f.section}:${f.id}` });
    }
    for (const q of x.plan.open) s9.push({ text: `${say("plan-item", "open")}: ${q.text}`, kind: "PLANNED", terms: tagged("PLANNED", term("plan-item", "open")), cite: `.vibegraph/plan.json open:${q.id}` });
    const waiting = (["processes", "boundaries", "threads", "policies", "stack"] as const).reduce((k, sec) => k + ((x.plan as any)[sec] ?? []).filter((i: { status?: string }) => i.status === "proposed").length, 0);
    if (waiting) s9.push({ text: `${waiting} planned item(s) proposed, not yet agreed`, kind: "PROPOSED", terms: tagged("PROPOSED"), cite: ".vibegraph/plan.json" });
  }

  // a section's title and where it reads from are the `section` facet's words
  const sec = (n: number, id: string, rest: Omit<ExplainSection, "n" | "id" | "term" | "title" | "from">, fromExtra = ""): ExplainSection =>
    ({ n, id, term: term("section", id), title: say("section", id), from: `${DESCRIBE_SECTION_FROM(id)}${fromExtra}`, ...rest });
  const sections: ExplainSection[] = [
    sec(1, "for", { lines: s1, empty: "Nothing states it yet: a plan objective, a goal fact (`fact add --topic goal`) or a ratified Brief." }),
    sec(2, "map", { lines: [], blocks: s2Blocks, empty: "No processes found." }, scope),
    sec(3, "where", { lines: s3, empty: "No processes found." }, scope),
    sec(4, "subsystems", { lines: [], blocks: s4Blocks, empty: "No code files." }),
    sec(5, "schedules", { lines: s5, empty: "No schedule is written in the project or agreed." }, scope),
    sec(6, "models", { lines: [...(calls.length ? [{ text: callsHead, kind: "DERIVED" as const, terms: tagged("DERIVED") }] : []), ...s6], empty: "No request body that binds a model's reply was found." }, scope),
    sec(7, "decides", { lines: s7, empty: "Nothing stated (`fact add --topic governance`)." }),
    sec(8, "live", { lines: s8, empty: "No observations recorded: nothing here says what is running now." }),
    sec(9, "planned", { lines: s9, empty: x.plan ? "Everything planned is realised; no open question." : "No plan." }),
  ];
  const counts = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<ExplainKind, number>;
  for (const s of sections) for (const l of [...s.lines, ...(s.blocks ?? []).flatMap((b) => b.lines)]) counts[l.kind]++;
  return { title: x.title, subsystem: sub ? sub.label : null, at: now.toISOString(), vocabulary: VOCAB_VERSION, sections, counts, subsystems: subsystems.map((s) => s.label) };
}

const DESCRIBE_SECTION_FROM = (id: string) => defineTerm(term("section", id)) ?? "";

const lineMd = (l: ExplainLine) => `- ${l.text} — ${l.kind}${l.cite ? ` · ${l.cite}` : ""}${l.stale ? ` **[${l.stale}]**` : ""}`;

export function explainMarkdown(p: ExplainPage): string {
  const out = [
    `# How ${p.title}${p.subsystem ? ` · ${p.subsystem}` : ""} is set up`, "",
    `> Written by VibeGraph from the code and the project's stated files, with no model, in the words of its describing vocabulary (version ${p.vocabulary}). Every line says its kind: ${KINDS.map((k) => `${k} (${defineTerm(term("kind", k.toLowerCase()))})`).join(", ")}. A line in brackets says its source moved on: ${(["stale", "gone", "old"] as const).map((f) => say("freshness", f)).join(", ")}.`, "",
    `Lines: ${KINDS.filter((k) => p.counts[k]).map((k) => `${p.counts[k]} ${k}`).join(", ")}. Written ${p.at.slice(0, 16).replace("T", " ")} UTC.`, "",
  ];
  for (const s of p.sections) {
    out.push(`## ${s.n}. ${s.title}`, "", `_From: ${s.from}._`, "");
    const any = s.lines.length || (s.blocks ?? []).some((b) => b.lines.length);
    if (!any) { out.push(s.empty ?? "Nothing.", ""); continue; }
    out.push(...s.lines.map(lineMd));
    if (s.lines.length) out.push("");
    for (const b of s.blocks ?? []) if (b.lines.length) out.push(`### ${b.title}`, "", ...b.lines.map(lineMd), "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
