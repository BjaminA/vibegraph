// The report as a page a person reads. Rendered from the JSON alone: every
// number below is in it, and nothing here is measured or decided.

import { AXES, KINDS } from "./answers.mjs";

const KIND_WORD = { "entry-point": "entry points", module: "files" };
const fmt = (r) => (r.value === null ? `unavailable (${r.numerator}/${r.denominator})` : `${r.value.toFixed(2)} (${r.numerator}/${r.denominator})`);
// an id can hold a backtick (a call on a template literal) or a pipe
const code = (id) => (id.includes("`") ? `\`\` ${id} \`\`` : `\`${id}\``).replaceAll("|", "\\|");
const list = (ids) => (ids.length ? ids.map(code).join(", ") : "none");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`), ""];
const sizeOf = (x) => (Array.isArray(x) ? x.length : x);

const SCORE_HEAD = ["Method", "Axis", "Units", "Placed", "Precision", "Recall", "Abstained (must-link, must-separate)", "Unsupported"];

/** The labelled pairs a method leaves open because it claims nothing on their axis. */
function unclaimedLines(methods, scores) {
  return methods.flatMap((m) => {
    const open = AXES.filter((a) => !Object.hasOwn(m.claims, a)).map((a) => [a, KINDS.reduce((n, k) => n + sizeOf(scores[m.id].axes[a][k].unresolved), 0)]).filter(([, n]) => n);
    return open.length ? [`- ${m.title} claims nothing on: ${open.map(([a, n]) => `${a} (labelled pairs unresolved: ${n})`).join(", ")}`] : [];
  });
}

function scoreRows(methods, scores, { unclaimed = true } = {}) {
  const rows = [];
  for (const m of methods) {
    for (const axis of AXES) {
      for (const kind of KINDS) {
        const s = scores[m.id].axes[axis][kind];
        if (!s.claimed) {
          if (unclaimed && sizeOf(s.unresolved)) rows.push([m.title, axis, KIND_WORD[kind], "not claimed", "not claimed", "not claimed", `labelled pairs unresolved: ${sizeOf(s.unresolved)}`, "not claimed"]);
          continue;
        }
        if (!s.mustLink && !s.mustSeparate && !s.ambiguous) continue;
        rows.push([m.title, axis, KIND_WORD[kind], fmt(s.coverage), fmt(s.precision), fmt(s.recall), `${s.abstentions.mustLink}, ${s.abstentions.mustSeparate}`, String(sizeOf(s.unsupported))]);
      }
    }
  }
  return rows;
}

const diagnosticRows = (methods, scores) => methods.filter((m) => scores[m.id].diagnostic).flatMap((m) => KINDS.map((kind) => {
  const s = scores[m.id].diagnostic.logical[kind];
  return [m.title, KIND_WORD[kind], fmt(s.precision), fmt(s.recall), `${s.abstentions.mustLink}, ${s.abstentions.mustSeparate}`, String(sizeOf(s.unsupported))];
}));
const DIAGNOSTIC_HEAD = ["Method", "Units", "Precision", "Recall", "Abstained (must-link, must-separate)", "Unsupported"];

/** Every claimed pair a method got wrong, by id, across the given cases. */
function wrongPairs(r, ids) {
  const rows = [];
  for (const m of r.methods) {
    for (const axis of Object.keys(m.claims)) {
      const out = r.cases.filter((c) => ids.includes(c.id)).flatMap((c) => KINDS.flatMap((k) => c.methods[m.id].axes[axis][k].outcomes));
      const pick = (label, placed) => list(out.filter((o) => o.label === label && o.placed === placed).map((o) => o.id));
      rows.push([m.title, axis, pick("must-separate", "together"), pick("must-link", "apart"), pick("must-link", "abstained"), pick("must-separate", "abstained")]);
    }
  }
  return table(["Method", "Axis", "Joined, should be apart", "Split, should be together", "Must-link, no answer", "Must-separate, no answer"], rows);
}

function finding(r) {
  const e = r.example;
  const d = r.headline.methods.clusters.diagnostic.logical["entry-point"];
  const rt = r.headline.methods.clusters.axes.runtime["entry-point"];
  const claims = r.methods.filter((m) => m.claims.logical).map((m) => m.title);
  return [
    claims.length ? `**Logical ownership is claimed by: ${claims.join(", ")}.**` : "**Neither existing grouping says which component owns a piece of code.** Both describe where code runs and who runs it.",
    "",
    ...(e ? [
      `The concrete case is \`${e.case}\`. \`${e.a}\` and \`${e.b}\` sit in one box, ${list(e.group)}.`,
      "",
      `- Runtime: ${e.runtime.placed === "together" ? "correct" : "wrong"}. ${e.runtime.rationale} (\`${e.runtime.pair}\`)`,
      `- Logical: ${e.logical.claimedBy.length ? `claimed by ${e.logical.claimedBy.join(", ")}` : "unresolved. No method claims it"}. ${e.logical.rationale} (\`${e.logical.pair}\`)`,
      "",
    ] : []),
    `On the axis it does claim, the cluster method is not perfect either: runtime precision ${fmt(rt.precision)} and recall ${fmt(rt.recall)} over labelled pairs of entry points. If its boxes were read as components, which nothing in the code claims, logical precision would be ${fmt(d.precision)} and recall ${fmt(d.recall)}. That precision is the number 1B has to beat without losing the recall.`,
    "",
    "These are results on authored fixtures. They say nothing about how often a real project is grouped well.",
    "",
  ];
}

function caseSection(c, methods) {
  const e = c.eligible;
  const lines = [
    `### ${c.id}`, "",
    `\`${c.root}\`: ${e.entryPoints} eligible entry points${e.testEntryPointsLeftOut ? ` (${e.testEntryPointsLeftOut} test entry points left out)` : ""}, ${e.modules} source files.${e.notParsed.length ? ` Not parsed: ${e.notParsed.map((x) => `\`${x.id}\` (${x.reason})`).join(", ")}.` : ""}`, "",
    ...table(["Method", "Groups", "Entry points placed", "Files placed", "Unassigned"], methods.map((m) => {
      const s = c.methods[m.id];
      return [m.title, String(s.groupCount), fmt(s.coverage["entry-point"]), fmt(s.coverage.module), list([...s.coverage["entry-point"].unassigned, ...s.coverage.module.unassigned])];
    })),
    ...table(SCORE_HEAD, scoreRows(methods, c.methods, { unclaimed: false })),
    ...unclaimedLines(methods, c.methods), "",
  ];
  const unsupported = methods.flatMap((m) => [
    ...Object.keys(m.claims).flatMap((a) => KINDS.flatMap((k) => c.methods[m.id].axes[a][k].unsupported.map((u) => `${m.title}, ${a}: \`${u.id}\` (${u.why})`))),
    ...(c.methods[m.id].diagnostic ? KINDS.flatMap((k) => c.methods[m.id].diagnostic.logical[k].unsupported.map((u) => `${m.title}, logical, diagnostic only: \`${u.id}\` (${u.why})`)) : []),
  ]);
  if (unsupported.length) lines.push("Unsupported placements:", "", ...unsupported.map((u) => `- ${u}`), "");
  const ambiguous = methods.flatMap((m) => Object.keys(m.claims).flatMap((a) => KINDS.flatMap((k) => c.methods[m.id].axes[a][k].outcomes.filter((o) => o.label === "ambiguous").map((o) => `${m.title}, ${a}: \`${o.id}\` ${o.placed}`))));
  if (ambiguous.length) lines.push("Ambiguous pairs, scored nowhere, and how they were placed:", "", ...ambiguous.map((a) => `- ${a}`), "");
  if (c.regroupRefused) lines.push(`The fact regrouping gave no groups: ${c.regroupRefused}.`, "");
  if (c.incomplete.length) lines.push(`The model says it is incomplete: ${c.incomplete.join("; ")}.`, "");
  return lines;
}

function traceSection(c) {
  const rows = (steps) => steps.map((s) => [s.stage, String(s.count), s.dropped.length > 12 ? `${s.dropped.length} ids, listed in the JSON` : list(s.dropped)]);
  const head = ["Step", "Count", "Stopped before this step"];
  const t = c.trace;
  return [
    `### ${c.id}`, "",
    "Files:", "", ...table(head, rows(t.files)),
    "Entry points:", "", ...table(head, rows(t.entryPoints)),
    "Calls to code outside the project, language built-ins included:", "", ...table(head, rows(t.edges.calls)),
    "Crossings, from one entry point's code to another entry point:", "", ...table(head, rows(t.edges.crossings)),
    `Model edges out: ${t.edges.model.edges.length}, all ${t.edges.model.inSystemMap} in the system map.`, "",
    ...t.edges.model.edges.map((e) => `- \`${e}\``), "",
    "Each file in one of three states:", "",
    `- not parsed: ${list(t.fileStates["not-parsed"].map((x) => x.id))}`,
    `- parsed but unassigned: ${list(t.fileStates["parsed-unassigned"])}`,
    `- placed: ${list(t.fileStates.placed)}`, "",
  ];
}

export function renderReport(r) {
  const inSet = (set) => r.cases.filter((c) => c.set === set);
  const pending = inSet("pending");
  const controls = Object.entries(r.controls).filter(([, v]) => v?.verdicts);
  const lines = [
    "# Architecture grouping baseline (1A)", "",
    "Generated by `npm run bench:arch` from `1a-baseline.json`. Do not edit. Terms are defined in [bench/arch/README.md](../../arch/README.md).", "",
    "## Finding", "", ...finding(r),
    "## Headline results", "",
    `Cases: ${list(r.headline.cases)}. Each rate is followed by its counts. Placed is over every eligible unit, labelled or not.`, "",
    ...table(SCORE_HEAD, scoreRows(r.methods, r.headline.methods)),
    "The pairs behind those numbers:", "", ...wrongPairs(r, r.headline.cases),
    "## Diagnostic, not a claim: the groups read as components", "",
    "No method claims the logical axis. This is what its groups would score if someone read them that way.", "",
    ...table(DIAGNOSTIC_HEAD, diagnosticRows(r.methods, r.headline.methods)),
    "## Held-out variant", "",
    `Cases: ${list(r.heldOut.cases)}. The same labels, with folders and files renamed and declarations, imports and routes in another order. Never added to the headline.`, "",
    ...table(SCORE_HEAD, scoreRows(r.methods, r.heldOut.methods)),
    "Diagnostic, not a claim:", "", ...table(DIAGNOSTIC_HEAD, diagnosticRows(r.methods, r.heldOut.methods)),
    "## Controls", "",
    `Two groupings nobody would ship, through the same scorer, over the headline cases and all four axes. The criterion is precision and recall of at least ${r.controls.criterion.precision}. It tests the scorer and is no target for a method.`, "",
    ...table(["Control", "Precision", "Verdict", "Recall", "Verdict", "Unsupported"], controls.map(([, c]) => [c.title, fmt(c.total.precision), c.verdicts.precision, fmt(c.total.recall), c.verdicts.recall, String(c.unsupported)])),
    "## Input order", "",
    `${r.shuffles.seeds.length} seeded shuffles of files, entry points and threads per case: ${r.shuffles.identical ? "every run gave the unshuffled assignments, groups, boxes and lines" : "some runs differed"}.`, "",
    ...r.cases.flatMap((c) => c.shuffles.runs.filter((x) => !x.identical).map((x) => `- ${c.id}, seed ${x.seed}: ${list(x.differences.map((d) => d.id))}`)),
    "## Case by case", "",
    ...[...inSet("headline"), ...inSet("held-out")].flatMap((c) => caseSection(c, r.methods)),
    "## Pending maintainer review", "",
    "Nobody has reviewed these labels. They are in no total above.", "",
    ...pending.flatMap((c) => [...caseSection(c, r.methods), "Diagnostic, not a claim:", "", ...table(DIAGNOSTIC_HEAD, diagnosticRows(r.methods, c.methods))]),
    "## From folder to exported map", "",
    ...r.cases.filter((c) => c.trace).flatMap(traceSection),
    "## Build time", "",
    "Timings vary by machine, so they are in `1a-timing.json` and not here.", "",
  ];
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
