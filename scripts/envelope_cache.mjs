// The envelope cache (2026-09-28) — what makes `check` cheap enough to run
// after every edit. On a private production codebase (1,128 files) a full build is ~12 s of a
// 16.7 s `check`; a hook that paid that per edit would cost more than the
// orchestration it replaces. This keeps the answer IDENTICAL and pays only
// for what moved:
//
//   nothing moved    → the last envelope, read back.
//   a file moved     → that file is parsed again; its language is linked again;
//                      only the threads the change can reach are extracted
//                      again (scripts/envelope_threads.mjs).
//   a path came or   → the walk and its ledger run again. No parse depends on
//   went               the other files, except where a TS/JS import resolves
//                      through a tsconfig alias or a workspace package, and that
//                      stamp is recomputed (jsts/alias_stamp.mjs). A document
//                      therefore costs no parse, no link and no thread.
//   anything global  → everything rebuilt: the tool itself, or the text of a
//                      tsconfig / jsconfig / Cargo.toml / package.json, a run
//                      or deploy config, a workflow, or the manual seeds.
//
// 2026-12-29: the set of ALL paths used to be in the last
// group, so a new Markdown file rebuilt the project. Rust's parser reads the
// nearest Cargo.toml and nothing else, and where those are and what they say is
// global already; the other parsers read their own file. Linking and discovery
// are kept per language under the hash of everything they were given. A build
// that is stopped keeps what it finished (scripts/envelope_progress.mjs).
//
// Content hashes, not mtimes: an edit that keeps a file's size inside the
// same mtime tick must not read as "nothing moved". Hashing a private production codebase costs
// less than a tenth of a second.
//
// The system tier is NOT built here (it scans non-source files on its own
// walk): this serves check / affected / coverage / the hooks, which never read
// it. The cache lives outside the project, under ~/.cache, so it can never be
// committed. What is stored, and how an edit rewrites only what it changed, is
// scripts/envelope_store.mjs.

import { projectIgnore } from "../src/server/project_ignore.ts";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope, threadKey } from "./regen_polyglot.mjs";
import { shouldSkipDir, mayBeSource } from "../src/server/languages.ts";
import { pythonRootInputs } from "../src/server/import_roots.ts";
import { readPackageManifests } from "./package_entries.mjs";
import { embeddedHostOf } from "./frontends/embedded_shell.mjs";
import { aliasStamp, aliasesOf, forgetAliasTargets, restampAliases } from "./frontends/jsts/alias_stamp.mjs";
import { buildBudget } from "./build_budget.mjs";
import { getBlob, hasBlob, putBlob, sha1, writeAtomic } from "./envelope_store.mjs";
import { fileFacts, reusableThreads } from "./envelope_threads.mjs";
import { openProgress } from "./envelope_progress.mjs";

// 2: one blob per parsed IR, linked IR and thread (envelope_store.mjs); a
// version-1 cache is rebuilt and its two whole-map files removed
// 3 (2026-10-22, RC2): the result carries the coverage ledger, and a `.js` or
// a page the walk admits by evidence is hashed like any source
// 4 (2026-12-29): the manifest names link and discovery steps, and what a
// change to each file can mean to a thread that does not walk it
const CACHE_VERSION = "4";
/** Files one parser run reads under a cache: a stopped build loses at most this many parses. */
const PARSE_CHUNK = 150;
const LEGACY_FILES = ["envelope.json", "parsed.json"];
const HERE = fileURLToPath(import.meta.url);
// package.json too (2026-10-01): its `bin` and `scripts` make entry points.
// RC2 — and the run and deploy configs whose naming of a `.js` admits it
// (src/server/source_admission.ts RUN_CONFIGS); workflows are read below
const CONTEXT_FILE = /^(tsconfig.*\.json|jsconfig.*\.json|Cargo\.toml|package\.json|wrangler\.(toml|jsonc?)|Procfile|vercel\.json|netlify\.toml|fly\.toml|ecosystem\.config\.(c?js|json))$/;

// cacheDirFor moved to cache_dir.mjs (the server's CommonJS bundle reads it
// without this module's pipeline); re-exported so every importer is unchanged.
export { cacheDirFor } from "./cache_dir.mjs";
import { cacheDirFor } from "./cache_dir.mjs";

/** Every file the pipeline's walk can see (the walk skips the same dirs). */
function walkAll(dir, root, out, ig = projectIgnore(root)) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join("/");
    if (entry.isDirectory()) { if (!shouldSkipDir(entry.name) && !ig.skipDir(rel)) walkAll(full, root, out, ig); continue; }
    if (!entry.isFile() || ig.skipFile(rel)) continue;
    out.push({ rel, full, name: entry.name });
  }
  return out;
}

/** The tool's own fingerprint: every script the pipeline runs, by size and
 *  mtime (a changed parser must never answer from an old parse). */
function toolFingerprint(scriptsDir, pipeline = {}) {
  // The interpreter is part of the tool: a parse by a Python that could not
  // load libcst is not the parse a working one gives.
  const py = pipeline.python ?? {};
  // VG_TEST_THREADS (h021): slim and full test threads are different envelopes, never mixed in one cache
  const parts = [CACHE_VERSION, process.version, pipeline.pythonBin ?? "python3", pipeline.pythonEnv?.PYTHONPATH ?? "", py.libcst ?? "", process.env.VG_TEST_THREADS === "full" ? "test-threads:full" : "test-threads:slim"];
  const add = (p) => { try { const s = statSync(p); parts.push(`${p}:${s.size}:${s.mtimeMs}`); } catch { /* absent */ } };
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "__pycache__") walk(p); } else add(p);
    }
  };
  if (existsSync(scriptsDir)) walk(scriptsDir);
  add(HERE);
  const repo = dirname(dirname(HERE));
  for (const f of ["scripts/regen_polyglot.mjs", "src/server/languages.ts", "src/shared/languages.ts", "src/server/manual_seeds.ts"]) add(join(repo, f));
  return sha1(parts.join("\n"));
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf-8")); } catch { return null; }
}

/** The stored envelope a manifest names, or null when any part is missing. */
function readStored(dir, meta) {
  try {
    const result = getBlob(dir, meta.shell);
    result.envelope.files = Object.fromEntries(Object.entries(meta.files).map(([f, name]) => [f, getBlob(dir, name)]));
    result.envelope.threads = meta.threads.map((name) => getBlob(dir, name));
    return result;
  } catch { return null; }
}

/** Drop the cache of any project that no longer exists (temp copies, test
 *  fixtures): an envelope can be tens of MB, and nothing else ever frees it. */
function pruneGone(base) {
  for (const e of readdirSync(base, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const meta = readJson(join(base, e.name, "meta.json"));
    if (meta?.root && !existsSync(meta.root)) rmSync(join(base, e.name), { recursive: true, force: true });
  }
}

/**
 * The envelope for check / affected / coverage / hooks, from the cache when
 * nothing that decides it moved. Same return shape as buildPolyglotEnvelope
 * (without `system`), plus `cache: {mode, parsed, linked, extracted, reason}`.
 * `deadline` (ms on `now`'s clock) stops the build, keeping what it finished,
 * with an OutOfTime error (scripts/build_budget.mjs).
 */
export function buildEnvelopeCached(root, opts = {}) {
  const absRoot = resolve(root);
  const dir = opts.cacheDir ?? cacheDirFor(absRoot);
  const scriptsDir = opts.pipeline?.scriptsDir ?? dirname(HERE);
  // optional stage timings (ms): the cache's own reads, hashes and writes,
  // beside the pipeline's parse / link / discover / extract
  const timings = opts.timings ?? null;
  let tMark = Date.now();
  const lap = (name) => { if (timings) { const now = Date.now(); timings[`cache:${name}`] = (timings[`cache:${name}`] ?? 0) + now - tMark; tMark = now; } };

  // ── fingerprints (content, not mtime) ──
  const all = walkAll(absRoot, absRoot, []).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const sources = {};
  const ctxParts = [];
  for (const f of all) {
    if (CONTEXT_FILE.test(f.name)) ctxParts.push(`${f.rel}\n${readFileSync(f.full, "utf-8")}`);
    if (mayBeSource(f.name, f.full)) sources[f.rel] = sha1(readFileSync(f.full));
  }
  // Shell inside another file is parsed as that file (embedded_shell.mjs). A
  // Dockerfile or a unit is in the walk; what is under .github is not, dot
  // folders being skipped. None was hashed, so an edit to one went unseen.
  const under = (sub, depth) => {
    let list = [];
    try { list = readdirSync(join(absRoot, sub), { withFileTypes: true }); } catch { return []; }
    return list.flatMap((d) => (d.isDirectory() ? (depth > 0 ? under(`${sub}/${d.name}`, depth - 1) : []) : d.isFile() ? [`${sub}/${d.name}`] : []));
  };
  // files only: a folder there (agentic workflows keep shared parts in one) threw EISDIR on every cached load
  const workflows = under(".github/workflows", 0).sort();
  const paths = [...all.map((f) => f.rel), ...workflows, ...under(".github/actions", 3).sort()];
  for (const rel of paths) if (!(rel in sources) && embeddedHostOf(rel)) sources[rel] = sha1(readFileSync(join(absRoot, rel)));
  for (const rel of workflows) ctxParts.push(`workflow ${rel.split("/").pop()}\n${readFileSync(join(absRoot, rel), "utf-8")}`);
  const seedsPath = join(absRoot, ".vibegraph", "manual_seeds.json");
  if (existsSync(seedsPath)) ctxParts.push(`seeds\n${readFileSync(seedsPath, "utf-8")}`);
  // 2026-11-03: the Python import roots the configuration and agreed entries say
  ctxParts.push(`pyroots\n${JSON.stringify(pythonRootInputs(absRoot, all.map((f) => f.rel)))}`);
  const key = {
    tool: toolFingerprint(scriptsDir, opts.pipeline ?? {}),
    ctx: sha1(ctxParts.join("\n\0\n")),
    paths: sha1(paths.join("\n")),
    // what the packages say they run; a pyproject.toml says it too, and is not a context file
    runs: sha1(JSON.stringify(readPackageManifests(absRoot))),
  };

  lap("fingerprint");
  const stored = readJson(join(dir, "meta.json"));
  lap("read meta");
  const meta = stored?.version === CACHE_VERSION && stored.key.tool === key.tool && stored.key.ctx === key.ctx ? stored : null;
  const moved = meta ? [...new Set([...Object.keys(sources), ...Object.keys(meta.sources)])].filter((f) => meta.sources[f] !== sources[f]) : [];
  if (meta && !moved.length && meta.key.paths === key.paths && meta.key.runs === key.runs) {
    const cached = readStored(dir, meta);
    lap("read envelope");
    if (cached) return { ...cached, cache: { mode: "hit", parsed: 0, linked: [], extracted: 0, reason: "nothing moved" } };
  }

  // ── build, reusing what is still valid ──
  const budget = buildBudget({ deadline: opts.deadline ?? null, now: opts.now, onStage: opts.onStage ?? null });
  const head = { version: CACHE_VERSION, root: absRoot, key };
  const progress = openProgress(dir, head, meta);
  const { before, state } = progress;
  const manifests = [before, meta].filter(Boolean);
  // A cache that cannot be written still answers: the build goes on without it.
  let unwritten = null;
  const write = (fn, otherwise = null) => {
    if (unwritten) return otherwise;
    try { return fn(); } catch (e) { unwritten = e?.message ?? String(e); return otherwise; }
  };
  const save = () => write(() => progress.save());
  const keep = (text) => write(() => putBlob(dir, text)) ?? sha1(text);
  write(() => { mkdirSync(dir, { recursive: true }); progress.tidy(stored); });

  /** The stored parse of a file, when a fresh one would be the same. */
  const parseOf = (rel, langId) => {
    if (sources[rel] === undefined) return null; // never hashed, so never known to be unchanged
    for (const m of manifests) {
      const p = m.parsed[rel];
      if (!p || p.hash !== sources[rel] || p.lang !== langId || !hasBlob(dir, p.blob)) continue;
      if (!p.alias || m.key.paths === key.paths || aliasStamp(p.alias.specs, rel, absRoot) === p.alias.stamp) return p;
      try {
        const ir = restampAliases(getBlob(dir, p.blob), rel, absRoot);
        return { ...p, blob: putBlob(dir, JSON.stringify(ir)), alias: aliasesOf(ir) };
      } catch { /* unreadable, or not writable: parsed again */ }
    }
    return null;
  };
  const did = { parsed: 0, linked: [], extracted: 0 };
  const threadNames = new Map(); // a thread → the blob it was read from or written to
  const facts = {};
  let unread = 0;
  let resumed = []; // threads an earlier, stopped build had extracted
  const keyOf = (name, rels, extra, hashes) => sha1(JSON.stringify([name, key.tool, absRoot, extra, rels.map((f) => [f, hashes(f)])]));
  // what buildPolyglotEnvelope asks before each step, and hands over after it
  const stages = {
    parseChunk: opts.parseChunk ?? PARSE_CHUNK,
    /** The walked files whose stored parse still holds. */
    parsedBefore(walked) {
      forgetAliasTargets(); // what an earlier build in this process saw on disk
      for (const { rel, langId } of walked) { const p = parseOf(rel, langId); if (p) state.parsed[rel] = p; }
      forgetAliasTargets();
      return Object.keys(state.parsed);
    },
    parsed(rel) { try { return getBlob(dir, state.parsed[rel].blob); } catch { return null; } },
    storeParsed(langId, irs) {
      for (const [rel, ir] of Object.entries(irs)) {
        did.parsed += 1;
        const alias = langId === "jsts" ? aliasesOf(ir) : null;
        state.parsed[rel] = { hash: sources[rel], lang: langId, blob: keep(JSON.stringify(ir)), ...(alias?.specs.length ? { alias } : {}) };
      }
      save();
    },
    /** One language's linked files: a function of its parses and of `extra`. */
    linked(langId, rels, extra, compute) {
      const wanted = () => keyOf(`link:${langId}`, rels, extra, (f) => state.parsed[f].blob);
      const k = wanted();
      for (const m of manifests) {
        if (m.links[langId] !== k) continue;
        try {
          const files = Object.fromEntries(rels.map((f) => [f, getBlob(dir, m.files[f])]));
          if (Object.values(files).some((ir) => ir.language !== langId)) continue; // the file was another language's since
          for (const f of rels) state.files[f] = m.files[f];
          state.links[langId] = k;
          return files;
        } catch { /* a blob is gone: linked again */ }
      }
      const files = compute();
      did.linked.push(langId);
      for (const [f, ir] of Object.entries(files)) state.files[f] = keep(JSON.stringify(ir));
      state.links[langId] = wanted(); // compute() may have had to parse a file again
      save();
      return files;
    },
    /** A step over linked files whose answer is small: discovery. */
    step(name, rels, extra, compute) {
      const k = keyOf(name, rels, extra, (f) => state.files[f]);
      for (const m of manifests) {
        if (m.steps[name]?.key !== k) continue;
        try { const v = getBlob(dir, m.steps[name].blob); state.steps[name] = m.steps[name]; return v; } catch { /* asked again */ }
      }
      const value = compute();
      state.steps[name] = { key: k, blob: keep(JSON.stringify(value)) };
      save();
      return value;
    },
    /** Which of these threads are already known, and which to extract. */
    threads(seeds, files) {
      const t0 = Date.now();
      state.files = Object.fromEntries(Object.keys(files).map((f) => [f, state.files[f]]));
      for (const f of Object.keys(files)) facts[f] = fileFacts(files[f]);
      const last = meta && { files: meta.files, facts: meta.facts, threads: meta.threads.flatMap((b) => { try { const t = getBlob(dir, b); threadNames.set(t, b); return [t]; } catch { unread += 1; return []; } }) };
      const past = [progress.threadsBefore(threadNames), last].map((p) => p && {
        still: reusableThreads(p, { files: state.files, facts, irs: files }),
        by: new Map(p.threads.map((t) => [threadKey(t.entryPointId, t.seed?.file, t.seed?.irNodeId), t])),
      });
      const cached = new Map();
      const toExtract = [];
      for (const s of seeds) {
        const k = threadKey(s.entryPointId, s.seedFile, s.seedId);
        const from = past.find((p) => { const t = p?.by.get(k); return t && !t.slim === !s.slim && p.still(t); });
        if (!from) { toExtract.push(s); continue; }
        cached.set(k, from.by.get(k));
        if (from === past[0]) resumed.push(from.by.get(k));
      }
      did.extracted = toExtract.length;
      if (timings) timings["cache:read threads (inside extract)"] = Date.now() - t0;
      return { toExtract, cached };
    },
    /** Where the extractor writes its lines, so that a stop keeps them. */
    linesAt: () => write(() => progress.startThreads(facts, resumed, threadNames)),
  };

  const built = buildPolyglotEnvelope(absRoot, { ...(opts.pipeline ?? {}), stages, budget, skipSystem: true, timings: opts.timings });
  tMark = Date.now();
  const result = {
    envelope: built.envelope, parseErrors: built.parseErrors, partialParses: built.partialParses ?? {}, skippedDirs: built.skippedDirs, ledger: built.ledger,
    unresolvedSeeds: built.unresolvedSeeds, languages: built.languages,
  };
  opts.onStage?.("write");
  write(() => {
    // blobs first, the manifest last (envelope_store.mjs). What was read keeps
    // its name, and is written again only if a concurrent run pruned it.
    const env = result.envelope;
    const files = {};
    for (const [f, ir] of Object.entries(env.files)) files[f] = putBlob(dir, () => JSON.stringify(ir), state.files[f]);
    const threads = env.threads.map((t) => putBlob(dir, () => JSON.stringify(t), threadNames.get(t) ?? null));
    const shell = putBlob(dir, JSON.stringify({ ...result, envelope: { ...env, files: null, threads: null } }));
    const parsed = Object.fromEntries(Object.entries(state.parsed).filter(([f, p]) => f in files && hasBlob(dir, p.blob)));
    const steps = Object.fromEntries(Object.entries(state.steps).filter(([, x]) => hasBlob(dir, x.blob)));
    const manifest = { ...head, sources, parsed, files, links: state.links, steps, facts, threads, shell };
    writeAtomic(join(dir, "meta.json"), JSON.stringify(manifest));
    lap("write");
    progress.finish(manifest);
    for (const f of LEGACY_FILES) rmSync(join(dir, f), { force: true });
    pruneGone(dirname(dir));
    lap("prune");
  });
  const mode = meta ? "incremental" : before ? "resumed" : stored ? "full" : "cold";
  const reason = [
    { incremental: `incremental: ${moved.length} file(s) changed${meta?.key.paths === key.paths ? "" : ", and the set of paths"}`, resumed: "resumed: an earlier build was stopped", full: "full: the tool or a parse-context file changed", cold: "cold: no cache yet" }[mode],
    ...(unread ? [`${unread} stored thread(s) could not be read, so they were extracted again`] : []),
    ...(unwritten ? [`cache not written (${unwritten})`] : []),
  ].join("; ");
  return { ...result, cache: { mode, ...did, reason } };
}
