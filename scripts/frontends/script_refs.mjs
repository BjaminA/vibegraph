// M-FLOW.2 (PLAN-M-FLOW.md R4) — SCRIPT REFERENCES: a string literal in a
// call's or assignment's arguments that names a script this project parses.
//
// `"accounts/get_accounts_financials.sh"` handed to a Wave CommandSocket,
// `"${SCRIPT_DIR}/ingest.mjs"` handed to node, `../scripts/run.sh` handed to
// exec — each is the CALLER naming its target by a literal the callee's file
// path declares. That is the join the `command` crossing and the
// project-level discoverer (scripts/discover_project.mjs) both read, so it
// lives here once, as plain JS both a spawned script and the server can
// import (the nests.mjs / confinement.mjs precedent).
//
// Reads IR DATA (the `args` and `preview` fields), never source text.

import { foldContext, foldedLiterals } from "./script_fold.mjs";
import { isSqlRunner } from "./sql/gate.mjs";

/** Extensions a script literal may end with. A path with none of these is
 *  accepted only when it has ≥ 2 segments and a parsed file ends with it
 *  (`/opt/app/bin/ops-run` → `bin/ops-run`). */
const SCRIPT_EXT = /\.(sh|bash|mjs|cjs|js|ts|tsx|py|rb|pl|rs|cpp|cc|sql|SQL)$/;

/** 2026-11-01 (M-SQL): a `.sql` file is RUN only where it is handed to
 *  something that runs SQL: a database's command line (`psql -f x.sql`,
 *  `sqlite3 db < x.sql`, `.read x.sql`), a call whose name runs SQL
 *  (`cur.executescript(open("schema.sql").read())`), or psql's `\i`. A
 *  `.sql` path anywhere else is read, listed or opened, and names no run. */
const SQL_CLI = /(^|\/)(psql|mysql|mariadb|sqlite3|duckdb|sqlcmd|clickhouse-client|cockroach|snowsql)$/;
export const isSqlInclude = (node) => node?.type === "import" && Array.isArray(node.names) && node.names.length > 0 && node.names.every((n) => /\.sql$/i.test(String(n)));
function runsSql(node) {
  const callee = nodeCallee(node);
  return SQL_CLI.test(callee) || isSqlRunner(callee) || isSqlInclude(node);
}

/** What may stand alone as an UNMATCHED hop — a literal that names a script
 *  nothing here parses. A bare `out.ts` is an MPEG transport stream in the
 *  C++ fixture and `%s.js` a format string; only a PATH (a slash) or an
 *  unambiguous script extension is script-shaped enough to record when no
 *  parsed file answers to it. Anything else becomes a hop only by matching. */
const UNAMBIGUOUS_SCRIPT = /\.(sh|bash|mjs|cjs|py|pl|rb|sql|SQL)$/;
export function isScriptShaped(suffix) {
  return SCRIPT_EXT.test(suffix) && (suffix.includes("/") || UNAMBIGUOUS_SCRIPT.test(suffix));
}

/** The quoted string literals inside one argument text. An argument may
 *  be an array literal (`[ORCH, id, "orders/export.sh"]`) or an object;
 *  every quoted run inside it is a candidate. */
export function quotedLiterals(argText) {
  if (typeof argText !== "string" || !argText) return [];
  const out = [];
  const re = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  let m;
  while ((m = re.exec(argText)) !== null) out.push(m[2]);
  return out;
}

/**
 * The path SUFFIX a literal names, or null when it is not script-shaped.
 *
 *   "accounts/x.sh"             → accounts/x.sh
 *   "${SCRIPT_DIR}/lib/log.sh"  → lib/log.sh      (a variable prefix is unknown, the tail is not)
 *   "$(dirname "$0")/../scripts/run.sh" → scripts/run.sh
 *   "./ingest.mjs"              → ingest.mjs
 *   "/opt/app/bin/ops-run"  → opt/app/bin/ops-run  (matched as a suffix of a parsed path)
 *   "N/A", "see utils.py for"   → null (spaces, or not path-shaped)
 */
export function scriptSuffix(literal) {
  if (typeof literal !== "string") return null;
  let s = literal.trim();
  if (!s || s.length > 240) return null;
  // Drop every leading interpolation / substitution and `./`, `../` step
  // FIRST: `$(dirname "$0")/../scripts/run.sh` has a space inside the
  // substitution and none in the path it yields.
  const PREFIX = /^(?:\$\{[^}]*\}|\$\([^)]*\)|\$[A-Za-z_][A-Za-z0-9_]*|\.{1,2})(?:\/|$)/;
  while (PREFIX.test(s)) s = s.replace(PREFIX, "");
  s = s.replace(/^\/+/, "");
  if (!s || /\s/.test(s) || s.includes("${") || s.includes("$(")) return null;
  if (!/^[A-Za-z0-9_.@][A-Za-z0-9_.\-@/]*$/.test(s)) return null;
  // A bare extension (`".sh"`) names nothing; a HOST path (`duckduckgo.com/y.js`)
  // is a URL's tail, the http kind's business.
  if (/(^|\/)\.[A-Za-z0-9]+$/.test(s)) return null;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|gov|edu|ai|dev|app|co|uk|de|fr)\//i.test(s)) return null;
  if (SCRIPT_EXT.test(s)) return s;
  // Extensionless: only a multi-segment path can be a script reference
  // (a bare word is a command name or a key, and the tables own those).
  if (s.includes("/") && !s.endsWith("/")) return s;
  return null;
}

/** Every segment-aligned tail of every path → the paths ending with it, sorted.
 *  Built once and passed wherever `fileKeys` is taken: matching scanned every
 *  parsed path per literal, per thread: most of the crossing index on a
 *  743-file tree (2026-10-20). */
export function scriptFileIndex(fileKeys) {
  const bySuffix = new Map();
  for (const f of fileKeys) {
    const segs = f.split("/");
    for (let i = 0; i < segs.length; i++) {
      const tail = segs.slice(i).join("/");
      (bySuffix.get(tail) ?? bySuffix.set(tail, []).get(tail)).push(f);
    }
  }
  for (const list of bySuffix.values()) list.sort();
  return { bySuffix };
}

/** Parsed files whose path ends with the suffix (segment-aligned). `fileKeys`
 *  is the list of parsed paths or a `scriptFileIndex` of it. */
export function matchScriptFiles(fileKeys, suffix) {
  if (!suffix) return [];
  if (fileKeys?.bySuffix) return [...(fileKeys.bySuffix.get(suffix) ?? [])];
  const out = [];
  for (const f of fileKeys) {
    if (f === suffix || f.endsWith("/" + suffix)) out.push(f);
  }
  return out.sort();
}

/**
 * The parsed files a literal names, allowing for a caller that spells the
 * path as it is DEPLOYED: `/srv/app/src/bash-scripts/company/x.sh` is not
 * a suffix of `ops-scripts/src/bash-scripts/company/x.sh`, but the tail
 * they share is. Leading segments are dropped one at a time until exactly
 * one parsed file answers; never below two segments — except a UNIQUE
 * basename when the literal was itself a multi-segment path (an absolute
 * deploy path naming a file this tree holds once). A bare basename literal
 * (`"query.mjs"`) matches only as itself.
 * Returns { files, matched } — `matched` is the suffix that answered.
 */
export function resolveScriptFiles(fileKeys, suffix) {
  const exact = matchScriptFiles(fileKeys, suffix);
  if (exact.length) return { files: exact, matched: suffix };
  const segs = suffix.split("/");
  if (segs.length < 2) return { files: [], matched: suffix };
  for (let i = 1; i < segs.length; i++) {
    const tail = segs.slice(i).join("/");
    const files = matchScriptFiles(fileKeys, tail);
    if (segs.length - i >= 2) {
      if (files.length === 1) return { files, matched: tail };
      if (files.length > 1) return { files, matched: tail }; // ambiguous at this depth: say so, do not go shorter
    } else if (files.length === 1) {
      return { files, matched: tail }; // a unique basename, reached from a path
    }
  }
  return { files: [], matched: suffix };
}

/**
 * Every script reference in one IR node: the literals in its `args`, for an
 * assignment its `preview` (a bash `MJS_SCRIPT="${DIR}/ingest.mjs"` carries
 * the literal as its value) and its `literals` (a composite JS value's
 * strings — `process.env.X ?? "accounts/x.sh"` — and a function's parameter
 * defaults, M-FLOW.5). Returns [{ literal, suffix, scriptShaped }].
 */
export function nodeScriptRefs(node, fold = null) {
  if (!node || typeof node !== "object") return [];
  const texts = [];
  // 2026-10-30: the literals a call builds (script_fold.mjs), quoted; the
  // pieces they were built from (`tools`, `tools/{tool}`) and a caller's
  // literal that fed the builder are not paths of their own
  texts.push(...(fold?.literals ?? []));
  const skip = fold?.skip ?? new Set();
  if (Array.isArray(node.args)) for (const a of node.args) if (typeof a === "string") texts.push(a);
  if (node.type === "assignment" && typeof node.preview === "string") texts.push(node.preview);
  // M-FLOW.5 — the literals a composite value or a parameter default holds
  // (recorded unquoted; quoted here so the same reader sees them).
  if (Array.isArray(node.literals)) for (const l of node.literals) if (typeof l === "string") texts.push(JSON.stringify(l));
  // 2026-10-30: a shell command word that is a path (`./scripts/release.sh
  // "$tag"`) runs that file; only a shell command word has a slash in a call's name
  if (node.type === "call" && typeof node.funcName === "string" && node.funcName.includes("/")) texts.push(node.funcName);
  // M-SQL: what a command reads on stdin (`psql db < x.sql`), and psql's `\i`
  if (typeof node.inputFrom === "string") texts.push(node.inputFrom);
  if (isSqlInclude(node)) texts.push(...node.names.map(String));
  const sqlRun = runsSql(node);
  const seen = new Set();
  const out = [];
  for (const t of texts) {
    // The quoted runs INSIDE the text, and the WHOLE text with its outer
    // quotes stripped: a bash word like "$(dirname "$0")/../scripts/run.sh"
    // nests quotes, so only the whole word names the path.
    if (skip.has(t)) continue;
    const candidates = [...quotedLiterals(t), t.trim().replace(/^["'`]|["'`]$/g, "")].filter((c) => !skip.has(c));
    for (const lit of candidates) {
      const suffix = scriptSuffix(lit);
      if (!suffix || seen.has(suffix)) continue;
      if (/\.sql$/i.test(suffix) && !sqlRun) continue;
      seen.add(suffix);
      out.push({ literal: lit, suffix, scriptShaped: isScriptShaped(suffix) });
    }
    // 2026-10-30: `python -m pkg.mod` (a list's "-m", "pkg.mod", or a shell
    // line's -m pkg.mod) runs the module's file
    for (const m of t.matchAll(/["']-m["']\s*,\s*["']([A-Za-z_][\w.]*)["']|(?:^|[\s"'])-m\s+([A-Za-z_][\w.]*)/g)) {
      const mod = m[1] ?? m[2];
      const suffix = `${mod.split(".").join("/")}.py`;
      if (seen.has(suffix)) continue;
      seen.add(suffix);
      out.push({ literal: `-m ${mod}`, suffix, scriptShaped: true });
    }
  }
  return out;
}

/**
 * INVOKED-NAME VARIANTS (2026-10-09). A script may behave by the NAME it is
 * run as: one file installed as `tool-public` and `tool-metered`, its
 * `case` on its own basename (`$0` with the path stripped), `tool-public) … ;; tool-metered) … ;;` choosing the tier.
 * A caller then names the variant, not the file. Read off the IR: a case
 * (if_stmt, `casePatterns`) whose subject is the script's own name ($0, its
 * basename, BASH_SOURCE[0]); each plain-word pattern is a name the script
 * answers to. Returns Map<name, [{ file, line, caseLine }]>.
 */
const OWN_NAME = /^case\s+"?(?:\$0|\$\{0(?:##\*\/)?\}|\$\(basename\s+"?\$(?:0|\{0\})"?\)|\$\{BASH_SOURCE\[0\](?:##\*\/)?\})"?\s*$/;
export function invokedNameVariants(files) {
  const out = new Map();
  for (const [file, ir] of Object.entries(files ?? {})) {
    for (const n of ir?.nodes ?? []) {
      if (n?.type !== "if_stmt" || !Array.isArray(n.casePatterns) || !OWN_NAME.test(String(n.condition ?? ""))) continue;
      for (const p of n.casePatterns) {
        const name = String(p?.text ?? "");
        // a plain word: a glob (`*`, `tool-*`) or an alternative is no one name
        if (!/^[A-Za-z0-9_.][A-Za-z0-9_.\-]*$/.test(name)) continue;
        if (!out.has(name)) out.set(name, []);
        out.get(name).push({ file, line: p.line, caseLine: n.line });
      }
    }
  }
  return out;
}

/** The variant names a node's literals spell: the whole literal, or its last
 *  path segment (`/opt/x/bin/tool-metered`). Returns [{ literal, name }]. */
export function variantRefs(node, variants) {
  if (!variants?.size || !node || typeof node !== "object") return [];
  const texts = [];
  if (Array.isArray(node.args)) for (const a of node.args) if (typeof a === "string") texts.push(a);
  if (node.type === "assignment" && typeof node.preview === "string") texts.push(node.preview);
  if (Array.isArray(node.literals)) for (const l of node.literals) if (typeof l === "string") texts.push(JSON.stringify(l));
  const out = [], seen = new Set();
  for (const t of texts) {
    for (const lit of [...quotedLiterals(t), t.trim().replace(/^["'`]|["'`]$/g, "")]) {
      const last = lit.split("/").pop() ?? "";
      for (const name of new Set([lit, last])) {
        if (!variants.has(name) || seen.has(name)) continue;
        seen.add(name);
        out.push({ literal: lit, name });
      }
    }
  }
  return out;
}

/** Per file, in node order, the nodes that can name a script (a script-shaped
 *  literal, or a name a script answers to), each with its references. The
 *  crossing index visited every node of every reached file once per THREAD
 *  (2026-10-20); a file's answer is now read once. A dynamic `import()` or
 *  `require` LOADS a module, the linker's business, never a run: 57 of the
 *  first real run's hops were these. Returns `file → [{ node, refs }]`. */
export function scriptRefIndex(files, variants) {
  const byFile = new Map();
  let fold = null;
  return (file) => {
    let list = byFile.get(file);
    if (!list) {
      list = [];
      for (const node of files[file]?.nodes ?? []) {
        // psql's `\i` is an import node that RUNS the file it names
        if (!node || typeof node.id !== "string" || (/(^|\.)(import|require)$/.test(nodeCallee(node)) && !isSqlInclude(node))) continue;
        fold ??= foldContext(files);
        const refs = nodeScriptRefs(node, foldedLiterals(fold, file, node));
        if (refs.length || variantRefs(node, variants).length) list.push({ node, refs });
      }
      byFile.set(file, list);
    }
    return list;
  };
}

/** The callee text a node carries, for a label. */
/** 2026-10-30 (a field review's §3.6): a call that starts a Web Worker from
 *  a script: `new Worker(url)`, `new SharedWorker(url)`,
 *  `navigator.serviceWorker.register(url)`. The script it names is run, as a
 *  worker: a hop of its own kind (crossings.ts), an entry of its own
 *  framework (`web-worker`, discover_project.mjs). */
const WORKER_START = /(?:^|\.)(?:Worker|SharedWorker)$|(?:^|\.)serviceWorker\.register$/;
export function isWorkerStart(node) {
  return !!node && WORKER_START.test(nodeCallee(node));
}

/** A worker script's message handler: a module-level function bound to
 *  `onmessage` (or `self.` / `globalThis.onmessage`). */
export function workerHandler(ir) {
  return (ir?.nodes ?? []).find((n) => n.type === "function_def" && !n.parentId
    && /^(?:(?:self|globalThis)\.)?onmessage$/.test(n.name ?? "")) ?? null;
}

export function nodeCallee(node) {
  if (typeof node.funcName === "string" && node.funcName) return node.funcName;
  if (isSqlInclude(node)) return "\\i";
  if (typeof node.callTarget === "string" && node.callTarget) return node.callTarget;
  if (node.type === "assignment" && typeof node.name === "string") return `${node.name} =`;
  return node.type ?? "?";
}
