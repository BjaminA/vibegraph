// E8 (PLAN-M-EXPLAIN.md, 2026-12-08; proposal §3.1): FUNCTIONAL subsystems,
// by package structure. The subsystem tier groups threads by effect kind (how
// code touches the system); a reader asking "how is this set up?" wants what
// each part is FOR, and a project's folders say that. DERIVED, zero tokens:
//
//   - a subsystem is a top folder of the code (`deploy/`, `ui/`);
//   - a top folder that holds more than half the code and has at least two
//     code subfolders is split by them (`fieldmap/harvest/`,
//     `fieldmap/classify/`); its own loose files are `fieldmap/` itself;
//   - files at the root are `(root)`.
//
// Each subsystem lists the ratified groups its entry points sit in, so the
// folders and the person's groups are read side by side, never merged.

import type { ArchModelRecord } from "../shared/protocol";

export interface Subsystem {
  /** the folder, with its trailing slash ("" for the root's loose files) */
  id: string;
  label: string;
  files: string[];
  entryPoints: Array<{ id: string; kind: string; label: string; file: string }>;
  tests: number;
  /** stated groups (labels) its entry points' boxes sit in */
  groups: string[];
}

const top = (f: string) => (f.includes("/") ? f.slice(0, f.indexOf("/") + 1) : "");
const second = (f: string, t: string) => {
  const rest = f.slice(t.length);
  return rest.includes("/") ? t + rest.slice(0, rest.indexOf("/") + 1) : t;
};

/** The folder key each code file belongs to. */
export function subsystemOf(files: readonly string[]): (f: string) => string {
  const byTop = new Map<string, string[]>();
  for (const f of files) byTop.set(top(f), [...(byTop.get(top(f)) ?? []), f]);
  const split = new Set<string>();
  for (const [t, fs] of byTop) {
    if (!t || fs.length * 2 <= files.length) continue;
    const subs = new Set(fs.map((f) => second(f, t)).filter((k) => k !== t));
    if (subs.size >= 2) split.add(t);
  }
  return (f) => (split.has(top(f)) ? second(f, top(f)) : top(f));
}

const isTestFile = (f: string) => /(^|\/)(tests?|__tests__|spec)\//.test(f) || /(^|\/)(test_[^/]+|[^/]+_test)\.py$|\.(test|spec)\.[cm]?[jt]sx?$/.test(f);

export function deriveSubsystems(input: {
  files: readonly string[];
  entryPoints: ReadonlyArray<{ id: string; kind: string; label: string; file: string }>;
  model?: ArchModelRecord | null;
}): Subsystem[] {
  const code = input.files.filter((f) => !f.startsWith(".github/"));
  const key = subsystemOf(code);
  const subs = new Map<string, Subsystem>();
  const get = (id: string) => subs.get(id) ?? (subs.set(id, { id, label: id || "(root)", files: [], entryPoints: [], tests: 0, groups: [] }), subs.get(id)!);
  for (const f of code) {
    const s = get(key(f));
    s.files.push(f);
    if (isTestFile(f)) s.tests++;
  }
  // the stated groups an entry point's box sits in (arch_hierarchy's `group`, up its parents)
  const nodes = new Map((input.model?.nodes ?? []).map((n) => [n.id, n]));
  const groups = new Map((input.model?.groups ?? []).map((g) => [g.id, g]));
  const boxOf = new Map<string, string>();
  for (const n of input.model?.nodes ?? []) for (const ep of n.entryPoints ?? []) if (n.kind === "cluster") boxOf.set(ep, n.id);
  const groupChain = (gid: string | undefined): string[] => {
    const out: string[] = [];
    for (let g = gid ? groups.get(gid) : undefined; g && out.length < 6; g = g.parent ? groups.get(g.parent) : undefined) if (g.source === "stated") out.push(g.label);
    return out;
  };
  for (const ep of input.entryPoints) {
    if (ep.file.startsWith(".github/")) continue;
    const s = get(key(ep.file));
    s.entryPoints.push(ep);
    const box = boxOf.get(ep.id);
    for (const g of groupChain(box ? nodes.get(box)?.group : undefined)) if (!s.groups.includes(g)) s.groups.push(g);
  }
  return [...subs.values()].sort((a, b) => (a.id === "" ? 1 : b.id === "" ? -1 : a.id.localeCompare(b.id)));
}
