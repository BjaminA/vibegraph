// A VOCABULARY AS A TREE, for the Data lens's inspector (2026-10-30, a field
// review's §8 G: "vocabularies as collapsible trees"). Read only when a person
// opens one in their own viewer: the terms (ids and labels) go to that local
// page and nowhere else. They are never written to the knowledge folder or put
// in a model's prompt, which is where the data map's "shapes and counts only"
// rule applies. Only a source and path the data map itself found are read.
//
//   tree     each node's id (and its label, name or title), children under
//            the keys the data map named
//   parent   a collection's records arranged by their parent pointer
//   lookup / labels   each key with its value, as a flat list
//
// At most MAX_NODES nodes; the rest is counted.

import * as fs from "fs";
import * as path from "path";
import { parse as parseYaml } from "yaml";
import { parse as parseToml } from "smol-toml";
import { buildDataMapRows } from "./data_map.ts";

const MAX_NODES = 400;
export interface VocabNode { id: string; label?: string; children?: VocabNode[] }
export interface VocabTree { source: string; at: string; kind: string; nodes: VocabNode[]; shown: number; total: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ID_KEY = /^(id|slug|key|code)$/i, LABEL_KEY = /^(label|name|title)$/i, PARENT_KEY = /^(parent|parent_id|parentId|broader)$/;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 120) : undefined);

function readDoc(root: string, rel: string): unknown {
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(path.resolve(root) + path.sep)) return null;
  try {
    const t = fs.readFileSync(abs, "utf-8");
    return /\.ya?ml$/i.test(rel) ? parseYaml(t, { maxAliasCount: 50 }) : /\.toml$/i.test(rel) ? parseToml(t) : JSON.parse(t);
  } catch { return null; }
}

/** The vocabulary the data map found at `source` / `at`, as a tree; null when it is not one. */
export function vocabTree(root: string, source: string, at: string, opts: { files?: Record<string, unknown> } = {}): VocabTree | null {
  const { map, rows } = buildDataMapRows(root, opts.files ? { files: opts.files } : {});
  const v = map.vocabularies.find((x) => x.source === source && x.at === at);
  if (!v) return null;
  let shown = 0;
  const cap = () => shown < MAX_NODES;
  const node = (o: Record<string, unknown>, keys: string[]): VocabNode => {
    shown++;
    const idKey = Object.keys(o).find((k) => ID_KEY.test(k)), labelKey = Object.keys(o).find((k) => LABEL_KEY.test(k) && k !== idKey);
    const kids = keys.flatMap((k) => (Array.isArray(o[k]) ? (o[k] as unknown[]).filter(isObj) : []));
    const children: VocabNode[] = [];
    for (const k of kids) { if (!cap()) break; children.push(node(k, keys)); }
    const label = labelKey ? str(o[labelKey]) : undefined;
    return { id: (idKey ? str(o[idKey]) : undefined) ?? label ?? "?", ...(label && idKey ? { label } : {}), ...(children.length ? { children } : {}) };
  };
  if (v.kind === "parent" && v.source.includes("*")) {
    const recs = rows.get(v.source) ?? [];
    const pk = Object.keys(recs[0]?.r ?? {}).find((k) => PARENT_KEY.test(k)) ?? "parent";
    const byParent = new Map<string, string[]>();
    for (const r of recs) { const p = str(r.r[pk]) ?? ""; byParent.set(p, [...(byParent.get(p) ?? []), r.name].sort()); }
    const build = (name: string, depth: number): VocabNode => { shown++; const kids = depth < 20 ? (byParent.get(name) ?? []).filter(() => cap()).map((k) => build(k, depth + 1)) : []; return { id: name, ...(kids.length ? { children: kids } : {}) }; };
    const names = new Set(recs.map((r) => r.name));
    const tops = recs.filter((r) => !names.has(str(r.r[pk]) ?? "")).map((r) => r.name);
    return { source, at, kind: v.kind, nodes: tops.filter(() => cap()).map((n) => build(n, 0)), shown, total: v.nodes };
  }
  let cur: unknown = v.source.includes("*") ? (rows.get(v.source) ?? []).map((x) => x.r) : readDoc(root, v.source);
  for (const seg of at ? at.split("/") : []) cur = isObj(cur) ? cur[seg] : undefined;
  if (v.kind === "tree" && Array.isArray(cur)) {
    const items = cur.filter(isObj), out: VocabNode[] = [];
    for (const o of items) { if (!cap()) break; out.push(node(o, v.childKeys ?? [])); }
    return { source, at, kind: v.kind, nodes: out, shown, total: v.nodes };
  }
  if ((v.kind === "lookup" || v.kind === "labels") && isObj(cur)) {
    const out: VocabNode[] = [];
    for (const [k, x] of Object.entries(cur)) { if (!cap()) break; shown++; out.push({ id: k.slice(0, 120), label: Array.isArray(x) ? x.map((y) => str(y)).filter(Boolean).join(", ") : str(x) }); }
    return { source, at, kind: v.kind, nodes: out, shown, total: v.nodes };
  }
  return null;
}
