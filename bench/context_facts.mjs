// Phase 0 of vg-readme: which derived facts could a context file carry, how
// big is each, and how often does it change? Zero tokens, deterministic.
//
//   node --experimental-strip-types --no-warnings bench/context_facts.mjs <root> [--show]
//       each fact rendered compactly (one line an item, sorted): items, characters
//   ... bench/context_facts.mjs --history <repo> [--ref main] [--n 100] [--ignore <file>] [--subdir <folder>] [--stated <dir>]
//       the same at each of the last n first-parent commits of ref, in a scratch
//       worktree: how many commit-to-commit steps changed each fact
//
// Prints counts and sizes only, never a name, so a field session can run it
// and send the output back. --show prints the renderings, for a local look.
// The renderings are this measurement's, not a product format: a candidate's
// size is what one line an item costs, before anyone designs the wording.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvelope } from "../scripts/quality_check.mjs";
import { pipelineHere } from "../scripts/cli/pipeline.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { dataZonesWithPlacement } from "../src/server/data_zones.ts";
import { loadConstraints, statedRules } from "../src/server/constraint_store.ts";
import { loadPlan } from "../src/server/plan_store.ts";
import { contextFileBlock } from "../scripts/cli/context_file.mjs";

export const FACTS = [
  "entry_points", "thread_purposes", "arch_groups", "data_boundaries_payloads",
  "single_writers", "rule_places", "uncertainty", "objective",
];

const sorted = (lines) => [...new Set(lines)].sort();

/** fact → its lines, each fact rendered one line an item. */
export function renderFacts(absRoot) {
  const { envelope: env } = loadEnvelope(absRoot, null, pipelineHere(absRoot), { cache: true });
  const eps = env.entryPoints ?? [];
  const out = {};
  out.entry_points = sorted(eps.map((e) => `- ${e.file}:${e.label} (${e.kind}${e.framework ? `/${e.framework}` : ""})`));
  out.thread_purposes = sorted(eps.filter((e) => e.summary).map((e) => `- ${e.file}:${e.label}: ${String(e.summary).split("\n")[0]}`));

  let arch = null;
  try { arch = archModelForEnvelope(env, buildStackIndex(env, absRoot), buildCrossingIndex(env), absRoot, () => null); } catch { arch = null; }
  const label = new Map((arch?.nodes ?? []).map((n) => [n.id, n.label]));
  out.arch_groups = arch ? sorted([
    ...arch.nodes.filter((n) => n.kind === "cluster").map((n) => `- ${n.label}${n.root ? ` at ${n.root}` : ""}`),
    ...(arch.groups ?? []).map((g) => `- group ${g.label} (${g.kind}): ${(g.members ?? []).length} members`),
  ]) : ["(the architecture model failed)"];
  out.data_boundaries_payloads = arch ? sorted(arch.edges.map((e) =>
    `- ${label.get(e.from) ?? e.from} -> ${label.get(e.to) ?? e.to}: ${e.protocol}${e.payloadSummary ? ` · ${e.payloadSummary}` : ""}`)) : [];

  let zones = null;
  try { zones = dataZonesWithPlacement(absRoot, env); } catch { zones = null; }
  const one = (ops) => [...new Set((ops ?? []).map((o) => o.file))];
  out.single_writers = zones ? sorted([
    ...zones.files.filter((z) => one(z.writers).length === 1).map((z) => `- ${z.key}: written only by ${one(z.writers)[0]}`),
    ...zones.tables.filter((z) => one(z.writers).length === 1).map((z) => `- table ${z.table}: written only by ${one(z.writers)[0]}`),
  ]) : ["(the data zones failed)"];

  const rules = existsSync(join(absRoot, ".vibegraph", "constraints.json")) ? statedRules(loadConstraints(absRoot)) : [];
  const block = rules.length ? contextFileBlock(rules, env.files ?? {}) : null;
  out.rule_places = block ? block.split("\n").filter((l) => l.startsWith("- ")) : [];

  // one line a file: listing each site is ~50 characters a site, 1.1 MB on
  // this repository, so the candidate is the per-file count
  const unc = new Map();
  for (const t of env.threads ?? []) for (const n of t.nodes ?? []) {
    if (n.kind !== "dynamic" && n.kind !== "unresolved") continue;
    const f = n.file ?? t.seed?.file ?? "?";
    if (!unc.has(f)) unc.set(f, { dynamic: new Set(), unresolved: new Set() });
    unc.get(f)[n.kind].add(n.label ?? n.id);
  }
  out.uncertainty = sorted([...unc].map(([f, s]) => `- ${f}: ${s.dynamic.size} dynamic, ${s.unresolved.size} unresolved`));

  const plan = loadPlan(absRoot);
  const objective = typeof plan?.objective === "string" ? plan.objective : plan?.objective?.text;
  out.objective = objective ? [`Objective: ${objective}`] : [];
  return { out, files: Object.keys(env.files ?? {}).length };
}

const chars = (lines) => (lines.length ? lines.join("\n").length + 1 : 0);
const hash = (lines) => createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);

function one(root, show) {
  const { out, files } = renderFacts(resolve(root));
  const rows = FACTS.map((f) => ({ fact: f, items: out[f].length, chars: chars(out[f]), hash: hash(out[f]) }));
  if (show) for (const f of FACTS) process.stdout.write(`\n## ${f}\n${out[f].join("\n")}\n`);
  return { files, rows };
}

// subdir: the project is one folder of the repository; only commits touching
// it are measured. stated: a folder of .vibegraph files git does not track
// (today's rules and plan), put into each checkout: the rate is then against
// today's rules, which the output says.
function history(repo, ref, n, ignore, subdir = "", stated = null) {
  const shas = execFileSync("git", ["-C", repo, "rev-list", "--first-parent", `-n${n}`, ref, ...(subdir ? ["--", subdir] : [])], { encoding: "utf-8" }).trim().split("\n").reverse();
  const wt = join(mkdtempSync(join(tmpdir(), "vgfacts-")), "tree");
  execFileSync("git", ["-C", repo, "worktree", "add", "-q", "--detach", wt, shas[0]]);
  const root = join(wt, subdir);
  const series = [];
  try {
    for (const [i, sha] of shas.entries()) {
      execFileSync("git", ["-C", wt, "checkout", "-q", "--detach", sha]);
      if (ignore) copyFileSync(ignore, join(root, ".vibegraphignore"));
      if (stated) {
        mkdirSync(join(root, ".vibegraph"), { recursive: true });
        for (const f of readdirSync(stated)) copyFileSync(join(stated, f), join(root, ".vibegraph", f));
      }
      // a child per commit: memory starts clean, and a failure costs one point
      try {
        const res = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", fileURLToPath(import.meta.url), root, "--json"],
          { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
        series.push(JSON.parse(res));
      } catch { series.push(null); }
      process.stderr.write(`\r${i + 1}/${shas.length}`);
    }
  } finally {
    execFileSync("git", ["-C", repo, "worktree", "remove", "--force", wt]);
  }
  process.stderr.write("\n");
  const ok = series.filter(Boolean);
  const steps = series.slice(1).map((s, i) => [series[i], s]).filter(([a, b]) => a && b);
  const last = ok[ok.length - 1];
  const merges = shas.filter((s) => execFileSync("git", ["-C", repo, "rev-list", "--parents", "-n1", s], { encoding: "utf-8" }).trim().split(" ").length > 2).length;
  // a merge step brings a branch's commits at once: say how many commits of
  // work the range holds, and give the rate against both
  const work = Number(execFileSync("git", ["-C", repo, "rev-list", "--count", `${shas[0]}..${shas[shas.length - 1]}`, ...(subdir ? ["--", subdir] : [])], { encoding: "utf-8" }).trim());
  return {
    subdir: subdir ? "yes" : "no", statedFromToday: stated ? "yes" : "no",
    commits: shas.length, merges, workCommits: work, measured: ok.length, steps: steps.length, files: last?.files ?? 0,
    rows: FACTS.map((f, k) => {
      const changes = steps.filter(([a, b]) => a.rows[k].hash !== b.rows[k].hash).length;
      const c = ok.map((s) => s.rows[k].chars);
      return { fact: f, items: last?.rows[k].items ?? 0, chars: last?.rows[k].chars ?? 0,
        charsMin: Math.min(...c), charsMax: Math.max(...c),
        changes, per100Steps: steps.length ? Math.round((100 * changes) / steps.length) : null,
        per100Work: work ? Math.round((1000 * changes) / work) / 10 : null };
    }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes("--history")) {
    const r = history(resolve(opt("--history")), opt("--ref", "HEAD"), Number(opt("--n", "100")), a.includes("--ignore") ? resolve(opt("--ignore")) : null,
      opt("--subdir", ""), a.includes("--stated") ? resolve(opt("--stated")) : null);
    process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
  } else {
    const r = one(a[0] ?? ".", a.includes("--show"));
    process.stdout.write(a.includes("--json") ? JSON.stringify(r) : `\n${JSON.stringify(r, null, 2)}\n`);
  }
}
