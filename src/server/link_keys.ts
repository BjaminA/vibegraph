// The keys the Node linkers see (2026-11-13, a field report: on Windows the
// viewer's map showed no data links for any process that reaches a store
// through a shared module, while the CLI showed them all).
//
// The JS/TS, bash, C++, Rust and SQL linkers resolve a file's imports by
// splitting its key on "/" (resolve_spec.mjs, and each language's own
// normalize). The CLI hands them project-relative posix keys
// (regen_polyglot.mjs), so they work. The viewer's live map is keyed by
// absolute NATIVE paths; on Windows that is `C:\proj\bin\batch.ts`, which has
// no "/", so no relative import resolved, no cross-file edge was made, and
// every thread stopped at its own entry file. A plain "\\" to "/" swap is not
// enough: a UNC root (`\\wsl.localhost\…`, how a WSL folder opens from
// Windows) loses a slash in normalize().
//
// So on a host whose separator is not "/", the linkers get exactly the CLI's
// keys and the results are mapped back. On a posix host nothing changes. The
// Python linker is left out: it reads its paths with os.path against a real
// project root, and is right on both hosts.
//
// `impl` is a test seam: path.win32 exercises the Windows behaviour anywhere.
import * as path from "path";
import { posixRel } from "./posix_rel.ts";

type Ir = { edges?: Array<Record<string, unknown>>; nodes?: Array<Record<string, unknown>>; [k: string]: unknown };

export interface LinkerView {
  /** the map the linker reads */
  files: Record<string, Ir>;
  /** the linker's output, keyed and pointing as the live map is */
  restore(out: Record<string, Ir>): Record<string, Ir>;
}

const mapIr = (ir: Ir, to: (p: string) => string | null): Ir => ({
  ...ir,
  edges: (ir.edges ?? []).map((e) => {
    const t = typeof e.targetFile === "string" ? to(e.targetFile) : null;
    return t === null ? e : { ...e, targetFile: t };
  }),
  nodes: (ir.nodes ?? []).map((n) => {
    const t = typeof n.aliasTarget === "string" ? to(n.aliasTarget) : null;
    return t === null ? n : { ...n, aliasTarget: t };
  }),
});

/**
 * The view a Node linker reads, or the map itself where no translation is
 * needed (a posix host) or possible (a key outside `root`, as a run sandbox's
 * keys are: the linker then sees what it always saw).
 */
export function linkerView(files: Record<string, Ir>, root: string, impl: typeof path = path): LinkerView {
  const same: LinkerView = { files, restore: (out) => out };
  if (impl.sep === "/") return same;
  const toRel = new Map<string, string>();
  const toKey = new Map<string, string>();
  for (const k of Object.keys(files)) {
    const rel = posixRel(root, k, impl);
    if (!rel || rel.startsWith("../") || rel === ".." || impl.isAbsolute(rel)) return same;
    toRel.set(k, rel);
    toKey.set(rel, k);
  }
  // a path the parser stamped (an alias target) may name a file outside the
  // map; it is spelled relative all the same, and spelled back the same way
  const rel = (p: string): string | null => {
    if (toRel.has(p)) return toRel.get(p)!;
    if (!impl.isAbsolute(p)) return null;
    const r = posixRel(root, p, impl);
    return r && !r.startsWith("../") && !impl.isAbsolute(r) ? r : null;
  };
  const back = (p: string): string | null => toKey.get(p) ?? (impl.isAbsolute(p) || p.startsWith("../") ? null : impl.join(root, ...p.split("/")));
  const view: Record<string, Ir> = {};
  for (const [k, ir] of Object.entries(files)) view[toRel.get(k)!] = mapIr(ir, rel);
  return {
    files: view,
    restore(out) {
      const live: Record<string, Ir> = {};
      for (const [k, ir] of Object.entries(out)) live[toKey.get(k) ?? back(k) ?? k] = mapIr(ir, back);
      return live;
    },
  };
}
