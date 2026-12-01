// THE DATA MAP'S CONVENTIONS, PROPOSED AS STORES (2026-10-30, a field review's
// §8.3: "which folder holds records, which tree is a vocabulary, whether a
// field is really a reference: proposed, then decided by a person; the
// ratified result is stated data, `.vibegraph/stores.json`, collections
// included, that rules and routing read"). Each collection the data map finds
// (data_map.ts, joined to the code) is proposed as a `records` store carrying
// its conventions: its name, its key, its schema, its fields' names, and the
// fields that name another collection's records. A single file holding a tree
// or a lookup is a `vocabulary` store. The decision is the store table's own
// (store_table.ts): a person agrees or rejects each entry.

import { buildDataMap } from "./data_map.ts";

export interface CollectionFacts { name: string; key?: string; schema?: string; fields: string[]; references: Array<{ field: string; to: string }> }
export interface StoreProposal { glob: string; kind: "records" | "vocabulary"; writers: string[]; readers: string[]; evidence: string[]; collection?: CollectionFacts; vocabulary?: Array<{ at: string; kind: string; nodes: number }> }

export function collectionStores(root: string, files: Readonly<Record<string, unknown>>): StoreProposal[] {
  let m;
  try { m = buildDataMap(root, { files: files as Record<string, unknown> }); } catch { return []; }
  const files_ = (target: string, op: "read" | "write") => [...new Set((m.code?.uses ?? []).filter((u) => u.target === target && u.op === op).map((u) => u.file))].sort();
  const out: StoreProposal[] = [];
  for (const c of m.collections) {
    const key = c.fields.find((f) => !f.key.includes(".") && f.id && (f.stem || /^(_?id|slug|key|uuid|code)$/i.test(f.key)))?.key;
    const references = m.references.filter((r) => r.from === c.glob).map((r) => ({ field: r.field, to: r.to }));
    const collection: CollectionFacts = { name: c.name, ...(key ? { key } : {}), ...(c.schema ? { schema: c.schema.file } : {}), fields: c.fields.map((f) => f.key).filter((k) => !k.includes(".")).slice(0, 40), references };
    out.push({
      glob: c.glob.replace(/\s+\(.*\)$/, ""), kind: "records", writers: files_(c.glob, "write"), readers: files_(c.glob, "read"),
      evidence: [`data map: ${c.records} record(s) named "${c.name}"${key ? `, key ${key}` : ""}${c.schema ? `, schema ${c.schema.file} (by ${c.schema.by})` : ", no schema"}${references.length ? `; ${references.map((r) => `${r.field} → ${r.to}`).join(", ")}` : ""}`],
      collection,
    });
  }
  const bySource = new Map<string, Array<{ at: string; kind: string; nodes: number }>>();
  for (const v of m.vocabularies) if (!v.source.includes("*")) bySource.set(v.source, [...(bySource.get(v.source) ?? []), { at: v.at, kind: v.kind, nodes: v.nodes }]);
  for (const [file, vocabulary] of bySource) {
    out.push({
      glob: file, kind: "vocabulary", writers: files_(file, "write"), readers: files_(file, "read"),
      evidence: [`data map: ${vocabulary.map((v) => `${v.kind} of ${v.nodes} at ${v.at || "(root)"}`).join(", ")}`], vocabulary,
    });
  }
  return out;
}
