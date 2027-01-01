// Runs the EXISTING pipeline on a disposable copy of one project and hands the
// scorer plain data. Nothing here groups anything: parse, crossings, model,
// regroup and hierarchy are the shipping functions, called as the export
// calls them (scripts/regen_polyglot.mjs, src/server/arch_envelope.ts).

import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../../scripts/regen_polyglot.mjs";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { regroupFromFacts } from "../../src/server/arch_regroup.ts";
import { applyArchStore, emptyStore, ratifyProposal } from "../../src/server/arch_store.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { shouldSkipDir } from "../../src/server/languages.ts";
import { projectIgnore } from "../../src/server/project_ignore.ts";
import { buildStackIndex } from "../../src/server/stack.ts";
import { unreadKindOf } from "../../src/shared/coverage_ledger.ts";

export const REPO = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

// what a run leaves beside a source tree; never part of a case
const LEFTOVERS = new Set(["node_modules", "__pycache__", ".pytest_cache"]);

/** Runs `fn` on a throwaway copy of a case, so the fixture is only read. The
 *  copy's folder name is the same for every case: a name can be no hint. It is
 *  the temporary folder for the time of the run too, because a build clears what
 *  killed runs left in that folder, and the person's own is not this bench's. */
export function withCopy(caseRoot, fn) {
  const src = join(REPO, caseRoot);
  if (!existsSync(src)) throw new Error(`no such case folder: ${caseRoot}`);
  const tmp = mkdtempSync(join(tmpdir(), "vg-arch-bench-"));
  const root = join(tmp, "project");
  const saved = Object.fromEntries(["TMPDIR", "TMP", "TEMP"].map((k) => [k, process.env[k]]));
  try {
    for (const k of Object.keys(saved)) process.env[k] = tmp;
    cpSync(src, root, { recursive: true, filter: (p) => !LEFTOVERS.has(basename(p)) });
    return fn(root);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Python writes no bytecode beside scripts/: a run changes no file here. */
const pythonEnv = () => ({ ...process.env, PYTHONPATH: join(REPO, ".pydeps"), PYTHONDONTWRITEBYTECODE: "1" });

export const parseProject = (root) => buildPolyglotEnvelope(root, { skipSystem: true, pythonEnv: pythonEnv() });

/** The code files no frontend reads. The ledger counts them and names at most
 *  three of each kind, so they are listed here by its own rule, and the two
 *  counts must agree. */
function unreadFiles(root, ledger) {
  const ig = projectIgnore(root);
  const out = [];
  const visit = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!shouldSkipDir(e.name) && !ig.skipDir(r)) visit(r); }
      else if (e.isFile() && !ig.skipFile(r) && unreadKindOf(r)) out.push(r);
    }
  };
  visit("");
  const read = new Set([...ledger.parsedFiles, ...ledger.failed.map((f) => f.file), ...ledger.deferred.map((f) => f.file)]);
  const unread = out.filter((f) => !read.has(f));
  const counted = ledger.notRead.reduce((n, g) => n + g.files, 0);
  if (unread.length !== counted) throw new Error(`the coverage ledger counts ${counted} unread code file(s) and this walk found ${unread.length}: ${unread.join(", ")}`);
  return unread;
}

/** The units a grouping could place.
 *  entry points: every one discovery found that is not a test.
 *  modules: every source file the walk saw, parsed or not. */
export function eligibleUnits(parsed, root) {
  const parsedFiles = Object.keys(parsed.envelope.files);
  const { ledger } = parsed;
  const missed = [
    ...ledger.failed.map((f) => ({ id: f.file, reason: "the frontend failed on it" })),
    ...ledger.deferred.map((f) => ({ id: f.file, reason: `deferred: ${f.reason}` })),
    ...unreadFiles(root, { ...ledger, parsedFiles }).map((f) => ({ id: f, reason: `no frontend reads ${unreadKindOf(f)}` })),
  ];
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  return {
    entryPoints: parsed.envelope.entryPoints.filter((e) => e.kind !== "test").map((e) => e.id).sort(),
    tests: parsed.envelope.entryPoints.filter((e) => e.kind === "test").map((e) => e.id).sort(),
    modules: [...parsedFiles.map((f) => ({ id: f, parsed: true })), ...missed.map((m) => ({ ...m, parsed: false }))].sort(byId),
  };
}

/** Stack, crossings, model, regroup and hierarchy, from one parsed envelope. */
export function derive(env, root) {
  const stack = buildStackIndex(env, root);
  const crossings = buildCrossingIndex(env);
  const model = archModelForEnvelope(env, stack, crossings, root, undefined, { applyStore: false });
  const regrouped = regroupFromFacts(model, emptyStore());
  // ratified in memory: the hierarchy as it would be drawn
  const applied = regrouped.store ? applyArchStore(model, ratifyProposal(regrouped.store)) : model;
  return { stack, crossings, model, regrouped, applied };
}

/** Everything a method may read, as plain data. */
export function analysisOf(env, derived, eligible) {
  const reached = new Map(env.threads.filter((t) => t.entryPointId).map((t) => [t.entryPointId, t.filesReached ?? []]));
  const clusters = derived.model.nodes.filter((n) => n.kind === "cluster" && n.entryPoints?.length)
    .map((n) => ({ id: n.id, label: n.label, root: n.root ?? "", entryPoints: n.entryPoints }));
  const isCluster = new Set(clusters.map((c) => c.id));
  return {
    eligible, clusters,
    filesOf: (ep) => reached.get(ep) ?? [],
    factGroups: derived.applied.groups.map((g) => ({ id: g.id, kind: g.kind, label: g.label, clusters: g.wraps.filter((w) => isCluster.has(w)) })),
    refusedRegroup: derived.regrouped.error ?? null,
  };
}

// ── shuffles ─────────────────────────────────────────────────────────────

/** mulberry32: small, seeded, the same on every machine. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The same envelope with its files, entry points and threads in another order. */
export function shuffleEnvelope(env, seed) {
  const random = prng(seed);
  return {
    ...env,
    files: Object.fromEntries(shuffled(Object.entries(env.files), random)),
    entryPoints: shuffled(env.entryPoints, random),
    threads: shuffled(env.threads, random),
  };
}
