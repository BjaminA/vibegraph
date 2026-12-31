// vg-readme Phase 1: the facts `readme sync` writes, read from the code and the
// stated rules. Zero tokens; the same tree gives the same facts, every list
// sorted with a plain comparison (never locale-dependent).
//
// What goes where (bench/results/vg-readme-phase0.md and
// vg-readme-nested-loading.md):
// - The TOP-LEVEL file carries what every session must see: the stated rules
//   with the places their words name, the objective, the architecture groups,
//   the boundaries and the single writers. Codex reads no nested file below the
//   folder it starts in, so a rule is never placed only in a nested file.
// - A NESTED file per architecture group, in the folder the group's code sits
//   in, carries the group's entry points with their purposes, its boundaries,
//   what is not resolved statically on its threads, and the rules whose places
//   fall in that folder. Entry points and purposes are too large and change too
//   often for the top-level file (28.5 KB here, 141 KB on the field project).
// - Uncertainty is said where it belongs: under a rule, the calls to the rule's
//   names that could not be resolved; under a group, per file, on its threads.

import { join } from "node:path";
import { existsSync } from "node:fs";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { dataZonesWithPlacement } from "../../src/server/data_zones.ts";
import { loadConstraints, statedRules, rulesMayBlock, statedScopeFiles } from "../../src/server/constraint_store.ts";
import { rulePlaces, anchorNames } from "../../src/server/rule_anchors.ts";
import { loadPlan } from "../../src/server/plan_store.ts";

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** c2 before c10: the id prefix, then its number. */
const idCmp = (a, b) => {
  const [, pa = a, na = ""] = /^(.*?)(\d*)$/.exec(a) ?? [];
  const [, pb = b, nb = ""] = /^(.*?)(\d*)$/.exec(b) ?? [];
  return cmp(pa, pb) || (Number(na || 0) - Number(nb || 0)) || cmp(a, b);
};
const uniqSorted = (xs) => [...new Set(xs)].sort(cmp);
const firstLine = (s) => String(s ?? "").split("\n")[0].trim();
const dirOf = (file) => file.split("/").slice(0, -1).join("/");
const under = (file, dir) => dir === "" || file === dir || file.startsWith(`${dir}/`);

/** The folder a group governs: its manifest root, else the deepest folder all its entry points share. */
export function groupDir(root, entryFiles) {
  const r = String(root ?? "").replace(/^\.\/?/, "").replace(/\/+$/, "");
  if (r) return r;
  const dirs = entryFiles.map((f) => dirOf(f).split("/").filter(Boolean));
  if (!dirs.length) return "";
  const common = [];
  for (let i = 0; ; i++) {
    const seg = dirs[0][i];
    if (seg === undefined || dirs.some((d) => d[i] !== seg)) break;
    common.push(seg);
  }
  return common.join("/");
}

function scopeText(scope = {}) {
  if (scope.all) return "everywhere";
  const parts = [];
  if (scope.files?.length) parts.push(`files ${scope.files.map((f) => `\`${f}\``).join(", ")}`);
  if (scope.entryPointIds?.length) parts.push(`threads ${scope.entryPointIds.map((f) => `\`${f}\``).join(", ")}`);
  if (scope.stack?.length) parts.push(`code using ${scope.stack.map((f) => `\`${f}\``).join(", ")}`);
  return parts.join("; ") || "no scope stated";
}

/** Every dynamic or unresolved terminal on every thread, with where the call is written. */
function terminals(env) {
  const lineOf = new Map();
  for (const [file, ir] of Object.entries(env.files ?? {})) {
    for (const n of ir.nodes ?? []) if (typeof n.line === "number") lineOf.set(`${file}\0${n.id}`, n.line);
  }
  const out = [];
  for (const t of env.threads ?? []) {
    const byId = new Map((t.nodes ?? []).map((n) => [n.id, n]));
    for (const e of t.edges ?? []) {
      if (e.kind === "contains" || e.kind === "flow") continue; // a container's edge, not the call's own
      const n = byId.get(e.to);
      if (!n || (n.kind !== "dynamic" && n.kind !== "unresolved")) continue;
      const file = byId.get(e.from)?.file;
      if (!file) continue;
      out.push({ thread: t.entryPointId, kind: n.kind, label: n.label ?? n.id, file, line: lineOf.get(`${file}\0${e.irSource}`) ?? null });
    }
  }
  return out;
}

/** The facts for one tree. Throws only when the envelope cannot be built. */
export function readmeFacts(absRoot) {
  const { envelope: env } = loadEnvelope(absRoot, null, pipelineHere(absRoot), { cache: true });
  const files = env.files ?? {};
  const eps = env.entryPoints ?? [];
  const terms = terminals(env);

  // the stated rules: a person's (or ratified) are delivered; an agent's unreviewed are counted
  const all = existsSync(join(absRoot, ".vibegraph", "constraints.json")) ? statedRules(loadConstraints(absRoot)) : [];
  const delivered = all.filter((c) => rulesMayBlock(c)).sort((a, b) => idCmp(a.id, b.id));
  const places = rulePlaces(delivered, files, { max: Infinity });
  const rules = delivered.map((c) => {
    const ps = places.get(c.id) ?? [];
    const names = new Set(anchorNames(c));
    const inScope = (f) => c.scope?.all || statedScopeFiles(c, [f]).length > 0;
    const unresolved = uniqSorted(terms
      .filter((x) => names.has(x.label.split(".").pop()) && inScope(x.file))
      .map((x) => `\`${x.label}\` at ${x.file} (${x.kind})`));
    return {
      id: c.id, text: c.text.trim(), scope: scopeText(c.scope),
      // a file, never a line: a line is wrong four times as often after three months, and each one that
      // moves makes --check call a true block stale (bench h035). Two definitions in one file are one place.
      places: [...new Map(ps.map((p) => [`${p.name}\0${p.file}`, { name: p.name, file: p.file }])).values()],
      unresolved,
    };
  });

  let arch = null;
  try { arch = archModelForEnvelope(env, buildStackIndex(env, absRoot), buildCrossingIndex(env), absRoot, () => null); } catch { arch = null; }
  const label = new Map((arch?.nodes ?? []).map((n) => [n.id, n.label]));
  const epById = new Map(eps.map((e) => [e.id, e]));
  const clusters = (arch?.nodes ?? []).filter((n) => n.kind === "cluster").map((n) => {
    const own = (n.entryPoints ?? []).map((id) => epById.get(id)).filter(Boolean);
    return { id: n.id, label: n.label, dir: groupDir(n.root, own.map((e) => e.file)), entries: own };
  }).sort((a, b) => cmp(a.label, b.label) || cmp(a.id, b.id));
  const held = new Set(clusters.flatMap((c) => c.entries.map((e) => e.id)));

  const boundaryLine = (e) => `${label.get(e.from) ?? e.from} -> ${label.get(e.to) ?? e.to}: ${e.protocol}${e.payloadSummary ? ` · ${e.payloadSummary}` : ""}`;
  const boundaries = arch ? uniqSorted(arch.edges.map(boundaryLine)) : [];
  const groups = uniqSorted((arch?.groups ?? []).map((g) => `${g.label} (${g.kind}): ${(g.members ?? []).map((m) => label.get(m) ?? m).sort(cmp).join(", ")}`));

  let zones = null;
  try { zones = dataZonesWithPlacement(absRoot, env); } catch { zones = null; }
  const writersOf = (ops) => uniqSorted((ops ?? []).map((o) => o.file));
  const writers = zones ? uniqSorted([
    ...zones.files.filter((z) => writersOf(z.writers).length === 1).map((z) => `\`${z.key}\`: written only by ${writersOf(z.writers)[0]}`),
    ...zones.tables.filter((z) => writersOf(z.writers).length === 1).map((z) => `table \`${z.table}\`: written only by ${writersOf(z.writers)[0]}`),
  ]) : [];

  const plan = loadPlan(absRoot);
  const objective = firstLine(typeof plan?.objective === "string" ? plan.objective : plan?.objective?.text) || null;

  // nested: one file a folder; groups at the root have no folder of their own
  const byDir = new Map();
  for (const c of clusters) {
    if (!c.dir) continue;
    if (!byDir.has(c.dir)) byDir.set(c.dir, []);
    byDir.get(c.dir).push(c);
  }
  const threadsOf = (c) => new Set(c.entries.map((e) => e.id));
  const nested = [...byDir].sort(([a], [b]) => cmp(a, b)).map(([dir, cs]) => ({
    dir,
    sections: cs.map((c) => {
      const ts = threadsOf(c);
      const perFile = new Map();
      for (const x of terms) {
        if (!ts.has(x.thread)) continue;
        if (!perFile.has(x.file)) perFile.set(x.file, { dynamic: new Set(), unresolved: new Set() });
        perFile.get(x.file)[x.kind].add(`${x.label}@${x.line}`);
      }
      return {
        label: c.label,
        entries: uniqSorted(c.entries.map((e) => `\`${e.file}\` \`${e.label}\` (${e.kind}${e.framework ? `/${e.framework}` : ""})${e.summary ? `: ${firstLine(e.summary)}` : ""}`)),
        boundaries: arch ? uniqSorted(arch.edges.filter((e) => e.from === c.id).map(boundaryLine)) : [],
        uncertainty: [...perFile].sort(([a], [b]) => cmp(a, b)).map(([f, s]) => `\`${f}\`: ${s.dynamic.size} dynamic, ${s.unresolved.size} unresolved`),
      };
    }),
    rules: rules.flatMap((r) => {
      const here = r.places.filter((p) => under(p.file, dir));
      return here.length ? [`${r.id}: ${here.map((p) => `\`${p.name}\` at ${p.file}`).join(", ")}`] : [];
    }),
  }));

  return {
    objective,
    rules,
    pendingRules: all.length - delivered.length,
    clusters: clusters.map((c) => ({ label: c.label, dir: c.dir, entries: c.entries.length })),
    groups,
    boundaries,
    writers,
    nested,
    unplaced: {
      clusters: clusters.filter((c) => !c.dir).length,
      entries: clusters.filter((c) => !c.dir).reduce((n, c) => n + c.entries.length, 0) + eps.filter((e) => !held.has(e.id)).length,
    },
    archFailed: !arch,
    zonesFailed: !zones,
  };
}
