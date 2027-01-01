// Which project file each bare import of a TS/JS file names (`aliasTarget`),
// through a tsconfig alias or a workspace package. It is the ONE part of a
// parse that depends on which other files exist, so it is a step of its own:
// the parser stamps with it, and the envelope cache recomputes it, without a
// parse, when files appear or go (2026-12-29).
import { createHash } from "node:crypto";
import { _clearTsPathCache, findTsPaths, resolveAliasTarget } from "./tsconfig.mjs";
import { _clearWorkspaceCache, resolveWorkspaceTarget } from "./workspace.mjs";
import { dirname, isAbsolute, join, relative } from "node:path";

/** A string literal argument's text, or "" for anything computed. */
function specifierLiteral(arg) {
  const m = /^\s*(["'`])([^"'`$]*)\1\s*$/.exec(arg ?? "");
  return m ? m[2] : "";
}

/** The bare specifier a node loads, or "" when it loads none. */
function bareSpec(n) {
  // 2026-09-29: also a dynamic `import("@/x")` bound by an assignment, and a
  // `vi.mock("@/x")` / `jest.mock` — their specifier is the first argument.
  const dynamic = (n.type === "assignment" && n.callTarget === "import")
    || (n.type === "call" && /^(vi|jest)\.(mock|doMock)$|^mock\.module$/.test(n.funcName ?? ""));
  if (n.type !== "import_from" && n.type !== "import" && !dynamic) return "";
  const spec = dynamic ? specifierLiteral(n.args?.[0]) : typeof n.module === "string" ? n.module : "";
  return spec.startsWith(".") || spec.startsWith("/") ? "" : spec;
}

/** A tsconfig alias first; else a WORKSPACE package by name (workspace.mjs). */
const targetOf = (spec, tsPaths, rel, base) => (tsPaths ? resolveAliasTarget(spec, tsPaths, base) : null) ?? resolveWorkspaceTarget(spec, rel, base);

/** M-CMD.1 — stamp each bare import that a tsconfig alias resolves to project
 *  code. One fact, read by both the linker and the stack index. 2026-10-01: a
 *  workspace package imported by name (`@acme/rules`) too. */
export function stampAliases(ir, file, cwd = process.cwd()) {
  // M-ARCH.2 — the live server hands this parser ABSOLUTE paths from its own
  // directory, so the cwd-relative walk joined the repo's cwd with an
  // absolute path, found no tsconfig, and every `@/` import in the GUI
  // dead-ended (a Next page's thread reached only itself) while the CLI,
  // which runs in the project root with relative paths, resolved them. With
  // VG_PROJECT_ROOT set, an absolute path is read relative to that root and
  // the target stamped ABSOLUTE — the key space the server links in; its
  // relativeProjectFiles() rewrites it with every other file reference.
  const root = process.env.VG_PROJECT_ROOT;
  const absolute = isAbsolute(file) && !!root;
  const rel = absolute ? relative(root, file) : file;
  const base = absolute ? root : cwd;
  const tsPaths = findTsPaths(rel, base);
  if (tsPaths) ir.tsPaths = tsPaths;
  for (const n of ir.nodes ?? []) {
    const spec = bareSpec(n);
    const target = spec ? targetOf(spec, tsPaths, rel, base) : null;
    if (target) n.aliasTarget = absolute ? join(root, target) : target;
  }
}

const digest = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex");
const targets = new Map(); // `folder\0specifier` → target, for aliasStamp

/** Both resolvers remember what they found on disk for as long as the process
 *  lives. A caller that is not the one-shot parser clears that first. */
export function forgetAliasTargets() {
  _clearTsPathCache();
  _clearWorkspaceCache();
  targets.clear();
}

/** What a parse's stamps say, as one comparable value, and the bare specifiers
 *  they were computed from. Read from the parse itself, not from the disk. */
export function aliasesOf(ir) {
  const said = new Map();
  for (const n of ir.nodes ?? []) { const s = bareSpec(n); if (s) said.set(s, n.aliasTarget ?? null); }
  const specs = [...said.keys()].sort();
  return { specs, stamp: digest([ir.tsPaths ?? null, specs.map((s) => said.get(s))]) };
}

/** The same value for the files on disk now: equal means a fresh parse of
 *  `rel` would stamp exactly what the stored one carries. */
export function aliasStamp(specs, rel, base) {
  const tsPaths = findTsPaths(rel, base);
  const dir = dirname(rel);
  const now = specs.map((s) => {
    const k = `${dir}\0${s}`; // neither resolver looks at more of `rel` than its folder
    if (!targets.has(k)) targets.set(k, targetOf(s, tsPaths, rel, base));
    return targets.get(k);
  });
  return digest([tsPaths, now]);
}

/** A stored parse stamped again, equal to a fresh one key order included: the
 *  parser writes `aliasTarget` last on a node, and only `degraded` after
 *  `tsPaths` on the IR. */
export function restampAliases(ir, rel, base) {
  const { tsPaths: _old, degraded, ...rest } = ir;
  const out = { ...rest, nodes: (ir.nodes ?? []).map(({ aliasTarget: _was, ...n }) => n) };
  stampAliases(out, rel, base);
  if (degraded !== undefined) out.degraded = degraded;
  return out;
}
