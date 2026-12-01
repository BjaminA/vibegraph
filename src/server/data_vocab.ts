// VOCABULARIES (2026-10-30, a field review's §8 E: "how does X pull from the
// taxonomy?" had no answer, from either side). Found by the data's shape,
// never by a name:
//
//   tree     an array of objects with an id (`id` / `slug` / `key` / `code`)
//            and, under any key, an array of objects with ids: the children
//            (`children`, or `families` → `crafts`); nodes counted through every
//            such key, its depth, and its alias fields (arrays of strings on most
//            nodes: `aliases`, `terms`)
//   parent   an array of five or more objects with ids and a `parent` /
//            `parent_id` / `parentId` / `broader` that names another of them;
//            a collection whose records do the same
//   lookup   an object of three or more entries whose values are ids (or lists
//            of ids): an enum value mapped to an id; said as mapping ONTO a tree
//            in the same document when its values are that tree's ids
//   labels   the same with values that read as text: a code mapped to a label
//
// Where a vocabulary sits in its document is a path of its keys; only keys
// that read as names are kept in it (a long or spaced key becomes `*`).
// PRIVACY: counts, depths and key names only; never an id, a label or a value.
// Who consumes one comes from the code join (data_code.ts): the functions that
// read the file, and the class that holds it and the methods it offers.

const ID_KEY = /^(id|slug|key|code)$/i, PARENT_KEY = /^(parent|parent_id|parentId|broader)$/;
const MAX_DEPTH = 4, SHORT = 40;

export interface Vocabulary {
  source: string;
  at: string;
  kind: "tree" | "parent" | "lookup" | "labels";
  nodes: number;
  depth?: number;
  childKeys?: string[];
  aliases?: string[];
  onto?: string;
  consumers?: Array<{ file: string; cls?: string; methods?: string[]; fn?: string }>;
  /** test files that read it (to check it, not to consume it) */
  tests?: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const idOf = (o: Record<string, unknown>): string | null => { const k = Object.keys(o).find((x) => ID_KEY.test(x)); const v = k ? o[k] : null; return typeof v === "string" || typeof v === "number" ? String(v) : null; };
const idArray = (v: unknown): v is Array<Record<string, unknown>> => Array.isArray(v) && v.length >= 1 && v.filter((x) => isObj(x) && idOf(x) !== null).length >= Math.max(1, v.length * 0.8);
const keyName = (k: string) => (k.length <= SHORT && !/\s/.test(k) ? k : "*");

/** A tree's nodes, depth, child keys, alias keys and ids. */
function treeOf(items: Array<Record<string, unknown>>): { nodes: number; depth: number; childKeys: Set<string>; aliasCount: Map<string, number>; ids: Set<string> } {
  const out = { nodes: 0, depth: 0, childKeys: new Set<string>(), aliasCount: new Map<string, number>(), ids: new Set<string>() };
  const go = (list: Array<Record<string, unknown>>, d: number) => {
    out.depth = Math.max(out.depth, d);
    for (const it of list) {
      if (!isObj(it)) continue;
      out.nodes++;
      const id = idOf(it);
      if (id !== null) out.ids.add(id);
      for (const [k, v] of Object.entries(it)) {
        if (idArray(v)) { out.childKeys.add(k); go(v, d + 1); }
        else if (Array.isArray(v) && v.length && v.every((x) => typeof x === "string")) out.aliasCount.set(k, (out.aliasCount.get(k) ?? 0) + 1);
      }
    }
  };
  go(items, 1);
  return out;
}

/** Every vocabulary in one parsed document. */
export function vocabulariesIn(source: string, doc: unknown): Vocabulary[] {
  const out: Vocabulary[] = [];
  const trees: Array<{ at: string; ids: Set<string> }> = [];
  const lookups: Array<{ v: Vocabulary; values: string[] }> = [];
  const walk = (v: unknown, at: string[], depth: number) => {
    if (depth > MAX_DEPTH) return;
    const path = at.map(keyName).join("/");
    if (Array.isArray(v)) {
      if (!idArray(v) || v.length < 2) return;
      const t = treeOf(v);
      if (t.childKeys.size) {
        const aliases = [...t.aliasCount].filter(([, n]) => n >= t.nodes / 2).map(([k]) => k).sort();
        out.push({ source, at: path, kind: "tree", nodes: t.nodes, depth: t.depth, childKeys: [...t.childKeys].sort(), ...(aliases.length ? { aliases } : {}) });
        trees.push({ at: path, ids: t.ids });
        return;
      }
      const ids = new Set(v.map(idOf).filter((x): x is string => x !== null));
      const pk = Object.keys(v[0] as object).find((k) => PARENT_KEY.test(k));
      if (pk && v.length >= 5) {
        const parents = v.map((x) => (x as Record<string, unknown>)[pk]).filter((x) => x !== null && x !== undefined && x !== "");
        if (parents.length && parents.filter((p) => ids.has(String(p))).length >= parents.length * 0.8) {
          out.push({ source, at: path, kind: "parent", nodes: v.length, depth: parentDepth(v as Array<Record<string, unknown>>, pk) });
          trees.push({ at: path, ids });
        }
      }
      return;
    }
    if (!isObj(v)) return;
    const entries = Object.entries(v).filter(([k]) => k !== "$schema");
    const flat = (x: unknown): string[] | null => (typeof x === "string" && x.length <= SHORT * 2 ? [x] : Array.isArray(x) && x.length && x.every((y) => typeof y === "string") ? (x as string[]) : null);
    const vals = entries.map(([, x]) => flat(x));
    // a document's root is a record, never a map; a label map needs more than a small config object
    if (depth >= 1 && entries.length >= 3 && vals.every(Boolean) && entries.every(([k]) => k.length <= SHORT)) {
      const all = vals.flat() as string[];
      const kind = all.every((s) => /^[a-z0-9][\w.:-]{0,39}$/.test(s)) ? "lookup" : "labels";
      if (kind === "labels" && entries.length < 5) return;
      const vocab: Vocabulary = { source, at: path, kind, nodes: entries.length };
      out.push(vocab);
      if (kind === "lookup") lookups.push({ v: vocab, values: all });
      return;
    }
    for (const [k, x] of entries) walk(x, [...at, k], depth + 1);
  };
  walk(doc, [], 0);
  for (const { v, values } of lookups) {
    const tree = trees.find((t) => values.filter((x) => t.ids.has(x)).length >= values.length * 0.9);
    if (tree) v.onto = tree.at || "(root)";
  }
  // a lookup onto a tree stands with three entries; on its own it needs five
  return out.filter((v) => v.kind !== "lookup" || v.onto || v.nodes >= 5);
}

function parentDepth(items: Array<Record<string, unknown>>, pk: string): number {
  const parentOf = new Map(items.map((x) => [idOf(x), x[pk] === null || x[pk] === undefined ? null : String(x[pk])]));
  let max = 0;
  for (const id of parentOf.keys()) {
    let d = 1, cur = parentOf.get(id);
    const seen = new Set([id]);
    while (cur && !seen.has(cur) && d < 50) { seen.add(cur); d++; cur = parentOf.get(cur) ?? null; }
    max = Math.max(max, d);
  }
  return max;
}

/** A collection whose records name another of them as their parent. */
export function collectionVocabulary(glob: string, rows: Array<{ name: string; r: Record<string, unknown> }>): Vocabulary | null {
  const pk = Object.keys(rows[0]?.r ?? {}).find((k) => PARENT_KEY.test(k) && rows.some((x) => typeof x.r[k] === "string"));
  if (!pk || rows.length < 5) return null;
  const names = new Set(rows.flatMap((x) => [x.name, idOf(x.r)].filter((y): y is string => !!y)));
  const parents = rows.map((x) => x.r[pk]).filter((p): p is string => typeof p === "string" && p !== "");
  if (!parents.length || parents.filter((p) => names.has(p)).length < parents.length * 0.8) return null;
  return { source: glob, at: "", kind: "parent", nodes: rows.length, depth: parentDepth(rows.map((x) => ({ id: x.name, [pk]: x.r[pk] ?? null })), pk) };
}

export function vocabularyLine(v: Vocabulary): string {
  const where = `${v.source}${v.at ? ` at \`${v.at}\`` : ""}`;
  const what = v.kind === "tree" ? `a tree of ${v.nodes} node(s), ${v.depth} deep, children under ${v.childKeys!.map((k) => `\`${k}\``).join(", ")}${v.aliases?.length ? `; alias fields ${v.aliases.map((k) => `\`${k}\``).join(", ")}` : ""}`
    : v.kind === "parent" ? `a hierarchy of ${v.nodes} node(s) by a parent pointer, ${v.depth} deep`
    : v.kind === "lookup" ? `a lookup of ${v.nodes} value(s) to ids${v.onto ? `, onto the tree at \`${v.onto}\`` : ""}`
    : `${v.nodes} code(s) with labels`;
  const used = (v.consumers ?? []).map((c) => (c.cls ? `${c.cls}${c.methods?.length ? ` (${c.methods.slice(0, 10).join(", ")}${c.methods.length > 10 ? ` +${c.methods.length - 10}` : ""})` : ""}` : c.fn) + ` in \`${c.file}\``);
  return `- ${where}: ${what}${used.length ? `; consumed by ${[...new Set(used)].slice(0, 4).join("; ")}` : ""}${v.tests ? `; read by ${v.tests} test file(s)` : ""}`;
}
