// REFERENCES BETWEEN RECORDS (the data map's layer C, moved out of
// data_map.ts 2026-10-30 and widened by a field review's §8 C). A field is a
// reference when its values are (nearly all) another collection's record
// names or keys: an inclusion dependency, found from the values, never from
// the field's name. Shapes recognised:
//
//   ids / stems  a string or a list of strings: another collection's keys, or
//                its records' file / folder names
//   typed        an object `{<kind>, <id>, …}` whose kind names a collection
//   paths        a string that is a file inside the repository (relative to
//                the record or to the root); to a collection when the files
//                are its records, else to "(files)"
//
// A field's NAME (`org_id`, `orgRef`) only breaks a tie: values that resolve
// in two collections go to the one the name points at, and the edge says the
// name decided. Each edge: cardinality, coverage, dangling; a reverse edge is
// paired as reciprocal, with the share of links whose other side agrees.
// URLs are not followed.

import * as fs from "fs";
import * as path from "path";
import type { DataCollection, DataField, DataReference, Row } from "./data_map.ts";

export const REF_COVERAGE = 0.9;

/** A collection's own key: the record's name, or a unique field that equals it
 *  or is named as a key. Any other unique field (`provider`) may be a link. */
export const isPrimary = (f: DataField) => !!f.id && !f.key.includes(".") && (!!f.stem || /^(_?id|slug|key|uuid|code)$/i.test(f.key));
const ID_KEY = /^(_?id|slug|ref|key|uuid)$/i;
const PATH_LIKE = /^(?:\.{0,2}\/)?[\w.@-]+(?:\/[\w.@-]+)+$|^[\w.@-]+\.[A-Za-z0-9]{1,5}$/;

/** The collection a field's name points at: `org_id` → org(s), `sectorRef` → sector(s). */
function namedBy(field: string, names: string[]): string | null {
  const base = (field.split(".").pop() ?? field).replace(/(?:_?(?:id|ids|ref|refs|slug|slugs|key|keys))$|(?:Id|Ids|Ref|Refs|Slug|Slugs|Key|Keys)$/, "").toLowerCase();
  if (!base) return null;
  const hits = names.filter((n) => { const l = n.toLowerCase(); return l === base || l === `${base}s` || `${l}s` === base || l === `${base}es`; });
  return hits.length === 1 ? hits[0] : null;
}

const round = (x: number) => Math.round(x * 100) / 100;

export function references(root: string, cols: DataCollection[], recs: Map<string, Row[]>): DataReference[] {
  const stemsOf = new Map<string, Set<string>>(), idsOf = new Map<string, Set<string>>();
  const byName = new Map<string, DataCollection>();
  const fileOwner = new Map<string, string>(); // a record's file → its collection
  for (const c of cols) {
    const rows = recs.get(c.glob) ?? [];
    stemsOf.set(c.glob, new Set(rows.map((x) => x.name)));
    const ids = new Set<string>();
    for (const f of c.fields.filter(isPrimary)) for (const x of rows) { const v = x.r[f.key]; if (typeof v === "string" || typeof v === "number") ids.add(String(v)); }
    idsOf.set(c.glob, ids);
    for (const x of rows) fileOwner.set(x.file, c.glob);
    if (!byName.has(c.name) || c.record === "file") byName.set(c.name, c);
  }
  const valuesOf = (r: Record<string, unknown>, key: string): unknown => (key.includes(".") ? (r[key.split(".")[0]] as Record<string, unknown> | undefined)?.[key.split(".")[1]] : r[key]);
  const out: DataReference[] = [];
  for (const c of cols) {
    const rows = recs.get(c.glob) ?? [];
    const typedFields = new Set<string>();
    for (const f of c.fields) {
      if (isPrimary(f) || f.stem || typedFields.has(f.key.split(".")[0])) continue;
      // values of the field: a string, a list of strings, or `{<kind>, <id>, …}` objects
      const vals: Array<{ v: string; file: string }> = [], typed: Array<[string, string]> = [];
      let many = false;
      for (const { r, file } of rows) {
        const v = valuesOf(r, f.key);
        const items = Array.isArray(v) ? (many = true, v) : [v];
        for (const it of items) {
          if (typeof it === "string") vals.push({ v: it, file });
          else if (it && typeof it === "object" && !Array.isArray(it)) {
            const e = Object.entries(it as Record<string, unknown>).filter(([, x]) => typeof x === "string") as Array<[string, string]>;
            const kind = e.find(([, x]) => byName.has(x) || byName.has(`${x}s`));
            const id = e.find((p) => p !== kind && ID_KEY.test(p[0])) ?? (e.length === 2 ? e.find((p) => p !== kind) : undefined);
            if (kind && id) typed.push([byName.has(kind[1]) ? kind[1] : `${kind[1]}s`, id[1]]);
          }
        }
      }
      if (typed.length >= 2) {
        typedFields.add(f.key); // its `.slug` / `.type` parts are this link, not two more
        for (const to of new Set(typed.map(([k]) => k))) {
          const mine = typed.filter(([k]) => k === to);
          const g = byName.get(to)!.glob, has = (id: string) => stemsOf.get(g)!.has(id) || idsOf.get(g)!.has(id);
          const ok = mine.filter(([, id]) => has(id)).length;
          if (ok / mine.length >= REF_COVERAGE) out.push({ from: c.glob, field: f.key, to: g, how: "typed", many, coverage: round(ok / mine.length), dangling: mine.length - ok });
        }
        continue;
      }
      if (new Set(vals.map((x) => x.v)).size < 3) continue;
      // paths: values that are files inside the repository
      if (vals.every((x) => PATH_LIKE.test(x.v))) {
        const resolved = vals.map((x) => [path.posix.normalize(path.posix.join(path.posix.dirname(x.file), x.v)), path.posix.normalize(x.v)].find((p) => !p.startsWith("..") && fs.existsSync(path.join(root, p))) ?? null);
        const ok = resolved.filter(Boolean) as string[];
        if (ok.length / vals.length >= REF_COVERAGE) {
          const owners = new Set(ok.map((p) => fileOwner.get(p) ?? "(files)"));
          const to = owners.size === 1 ? [...owners][0] : "(files)";
          out.push({ from: c.glob, field: f.key, to, how: "paths", many, coverage: round(ok.length / vals.length), dangling: vals.length - ok.length });
          continue;
        }
      }
      const found: DataReference[] = [];
      for (const other of cols) {
        if (other === c) continue;
        const stems = stemsOf.get(other.glob)!, ids = idsOf.get(other.glob)!;
        const hit = vals.filter((x) => stems.has(x.v) || ids.has(x.v));
        if (hit.length / vals.length < REF_COVERAGE) continue;
        const how = hit.every((x) => stems.has(x.v)) ? "stems" : "ids";
        found.push({ from: c.glob, field: f.key, to: other.glob, how, many, coverage: round(hit.length / vals.length), dangling: vals.length - hit.length });
      }
      // the field's name breaks a tie between collections the values resolve in
      if (found.length > 1) {
        const named = namedBy(f.key, found.map((r) => cols.find((x) => x.glob === r.to)!.name));
        const pick = named ? found.find((r) => cols.find((x) => x.glob === r.to)!.name === named) : undefined;
        if (pick) { pick.tieBrokenBy = "name"; out.push(pick); continue; }
      }
      out.push(...found);
    }
  }
  // record folders named like another collection's records extend them: said once per folder family
  const families = new Map<string, Set<string>>();
  for (const c of cols.filter((x) => x.record === "folder")) {
    const prefix = c.glob.slice(0, c.glob.indexOf("*") + 1);
    families.set(prefix, new Set([...(families.get(prefix) ?? []), ...(stemsOf.get(c.glob) ?? [])]));
  }
  for (const [prefix, names] of families) {
    for (const other of cols.filter((x) => x.record === "file")) {
      const stems = stemsOf.get(other.glob)!, ids = idsOf.get(other.glob)!;
      const ok = [...names].filter((v) => stems.has(v) || ids.has(v)).length;
      if (names.size >= 3 && ok / names.size >= REF_COVERAGE) out.push({ from: `${prefix}/`, field: "(folder name)", to: other.glob, how: [...names].every((v) => stems.has(v)) ? "stems" : "ids", many: false, coverage: round(ok / names.size), dangling: names.size - ok });
    }
  }
  // A→B with a B→A list is one reciprocal pair: how many links have their other side
  const keysOf = (glob: string, row: Row): string[] => [row.name, ...(cols.find((x) => x.glob === glob)?.fields.filter(isPrimary) ?? [])
    .map((f) => row.r[f.key]).filter((v): v is string | number => typeof v === "string" || typeof v === "number").map(String)];
  for (const ref of out) {
    const back = out.find((x) => x.from === ref.to && x.to === ref.from && x !== ref);
    if (!back) continue;
    ref.reciprocal = `${back.from} ${back.field}`;
    const linksOf = (glob: string, field: string, row: Row): string[] => {
      const v = valuesOf(row.r, field);
      return (Array.isArray(v) ? v : [v]).flatMap((it) => (typeof it === "string" ? [it] : it && typeof it === "object" ? Object.values(it as Record<string, unknown>).filter((x): x is string => typeof x === "string") : []));
    };
    const there = new Map<string, Set<string>>();
    for (const row of recs.get(ref.to) ?? []) { const back2 = new Set(linksOf(ref.to, back.field, row)); for (const k of keysOf(ref.to, row)) there.set(k, back2); }
    let links = 0, agree = 0;
    for (const row of recs.get(ref.from) ?? []) {
      const mine = keysOf(ref.from, row);
      for (const target of linksOf(ref.from, ref.field, row)) {
        const other = there.get(target);
        if (!other) continue;
        links++;
        if (mine.some((k) => other.has(k))) agree++;
      }
    }
    if (links) ref.agree = round(agree / links);
  }
  return out;
}
