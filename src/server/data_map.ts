// THE DATA, MAPPED (2026-10-30, a field review's §8: a repository whose
// architecture is largely its records, six collections with a JSON Schema each
// and links between them written as `{type, slug}`, was "documents, not code"
// to VibeGraph). Zero tokens, three layers of the review's design:
//
//   A. inventory   JSON, JSONL, YAML and TOML files, CSV files (the header and
//                  the rows' types) and Markdown front matter, outside what the
//                  project ignores, grouped into collections: by folder, or,
//                  where a folder's sub-folders are one record each
//                  (`<slug>/profile.json` in every one), by file name across
//                  them; files naming different schemas are different
//                  collections, and a folder of unlike files splits by the
//                  overlap of their keys. Per collection its keys with
//                  frequency and types, low-cardinality string fields as enums,
//                  word-like unique fields, and "equals the record's name". A
//                  single file bound to its own schema is a REGISTRY.
//   B. schema      data_schema.ts: bound by the records' `$schema` (a path, or
//                  a URL equal to a local schema's `$id`) or the schema beside
//                  them; drift both ways; the `$ref` graph; schemas nothing
//                  binds, and OpenAPI's components, are DECLARED SHAPES, matched
//                  to collections by key overlap, never by name
//   C. references  data_refs.ts: inclusion dependencies, typed `{kind, id}`
//                  links, paths inside the repository, the field's name as a
//                  tie-breaker only, reciprocal pairs and how far they agree
//   D. the code    data_code.ts, when the parsed files are given: which
//                  functions read and write each collection, the fields they
//                  read and write, lineage per thread, a validator call that
//                  binds a schema, and models declared in code as shapes
//
// PRIVACY: only shapes, counts and enum values (at most ENUM_MAX distinct,
// short) are kept. A free-text value never leaves this module: record content
// can be personal data, and this map is written to the knowledge folder.
// A Kubernetes manifest is deployment (infra_manifests.ts), not a record.

import * as fs from "fs";
import * as path from "path";
import { parseAllDocuments, parse as parseYaml } from "yaml";
import { parse as parseToml } from "smol-toml";
import { projectIgnore } from "./project_ignore.ts";
import { SCHEMA_FILE, bindSchema, drift, isOpenApi, isSchemaDoc, loadSchemas, openApiShapes, overlap, type DeclaredShape } from "./data_schema.ts";
import { references, isPrimary } from "./data_refs.ts";
import { codeLines, codeShapes, joinCode, type DataCode } from "./data_code.ts";
import { collectionVocabulary, vocabulariesIn, vocabularyLine, type Vocabulary } from "./data_vocab.ts";
import { isTestFile } from "../shared/path_match.ts";

const MAX_FILES = 5000, MAX_BYTES = 2 * 1024 * 1024, SAMPLE = 300, JSONL_LINES = 200;
const ENUM_MAX = 8, ENUM_VALUE_MAX = 40, MIN_FOR_ENUM = 5;
const SKIP = /^(node_modules|\.git|\.vibegraph|\.venv|venv|__pycache__|\.next|coverage|\.pydeps|site-packages)$/;
const BUILD_DIR = /^(dist|build|out)$/, MANIFESTS = ["package.json", "pyproject.toml", "setup.py", "Cargo.toml"];
const DATA_FILE = /\.(json|jsonl|ya?ml|toml|csv|mdx?)$/i;
// a tool's own configuration, a manifest or a lock file: never a record
const CONFIG_FILE = /^(package(-lock)?|tsconfig|jsconfig|composer|\.?eslintrc|renovate|pnpm-lock|pnpm-workspace|yarn|(docker-)?compose|mkdocs|codecov|pyproject|Cargo|poetry|Pipfile|netlify|fly|rustfmt|ruff|taplo|pubspec|environment|Chart|values)\b/i;
// a shape split: a record joins the first group whose keys overlap this much
const SAME_SHAPE = 0.5;

type JsonType = "string" | "number" | "boolean" | "object" | "array" | "null";
export interface DataField { key: string; share: number; types: JsonType[]; enum?: string[]; id?: true; stem?: true; date?: true }
export interface DataCollection {
  name: string; glob: string; files: number; sampled: number; records: number;
  /** what names a record: its file, or (one folder per record) its folder */
  record: "file" | "folder";
  /** where the records come from, when not JSON / YAML / TOML */
  format?: "csv" | "front-matter";
  fields: DataField[];
  schema?: { file: string; by: "$schema" | "$id" | "beside" | "validator"; at?: string; undeclared: string[]; missingRequired: Array<{ key: string; files: number }>; outsideEnum: Array<{ key: string; values: string[] }>; refs?: string[] };
  /** declared shapes whose keys overlap this collection's (a property found, not a binding) */
  shapes?: Array<{ name: string; kind: DeclaredShape["kind"]; file: string; shared: number; jaccard: number }>;
}
export interface DataRegistry { file: string; keys: string[]; schema: NonNullable<DataCollection["schema"]> }
export interface DataReference {
  from: string; field: string; to: string; how: "ids" | "stems" | "typed" | "paths"; many: boolean; coverage: number; dangling: number;
  reciprocal?: string; agree?: number; tieBrokenBy?: "name";
}
export interface DataMap {
  collections: DataCollection[]; registries: DataRegistry[]; references: DataReference[];
  /** declared shapes no collection matches, and the `$ref` graph between schema files */
  shapes: DeclaredShape[]; schemaRefs: Array<{ from: string; to: string }>;
  /** every schema document found, bound or not */
  schemaFiles: string[];
  /** D: the code's reads, writes, fields and lineage (when the parsed files were given) */
  code?: DataCode;
  /** E: trees, hierarchies, lookups and label maps in the registries and collections */
  vocabularies: Vocabulary[];
  limits: string[];
}
export interface Row { file: string; name: string; r: Record<string, unknown> }

const typeOf = (v: unknown): JsonType => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "object" ? "object" : typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string");
const stemOf = (f: string) => path.posix.basename(f).replace(/\.[^.]+$/, "");

function walk(root: string, limits: string[]): { data: string[]; schemas: string[] } {
  const ignore = projectIgnore(root);
  const data: string[] = [], schemas: string[] = [], built: string[] = [];
  const go = (rel: string, depth: number) => {
    if (data.length >= MAX_FILES || depth > 6) return;
    let list: fs.Dirent[];
    try { list = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (SKIP.test(e.name) || e.name.startsWith(".") || ignore.skipDir(r)) continue;
        // a build's output beside its manifest is generated, not the project's records
        if (BUILD_DIR.test(e.name) && MANIFESTS.some((m) => fs.existsSync(path.join(root, rel, m)))) { built.push(r); continue; }
        go(r, depth + 1);
      } else if (SCHEMA_FILE.test(e.name)) { if (!ignore.skipFile(r)) schemas.push(r); }
      else if (DATA_FILE.test(e.name) && !CONFIG_FILE.test(e.name) && !ignore.skipFile(r)) data.push(r);
    }
  };
  go("", 0);
  if (built.length) limits.push(`build output beside a manifest left out: ${built.slice(0, 4).join(", ")}${built.length > 4 ? ` and ${built.length - 4} more` : ""}`);
  if (data.length >= MAX_FILES) limits.push(`stopped at ${MAX_FILES} data files`);
  return { data, schemas };
}

/** One CSV line's cells (quoted cells, doubled quotes). */
function csvCells(line: string): string[] {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function records(root: string, rel: string): Array<Record<string, unknown>> {
  let text: string;
  try { if (fs.statSync(path.join(root, rel)).size > MAX_BYTES) return []; text = fs.readFileSync(path.join(root, rel), "utf-8"); } catch { return []; }
  const asRecord = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? [v as Record<string, unknown>] : []);
  if (rel.endsWith(".jsonl")) return text.split(/\r?\n/).slice(0, JSONL_LINES).flatMap((l) => { try { return asRecord(JSON.parse(l)); } catch { return []; } });
  // a CSV file: its header is the shape; a cell is typed (number or text), its value kept only as the enum rule allows
  if (/\.csv$/i.test(rel)) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const head = lines.length ? csvCells(lines[0]) : [];
    if (head.length < 2 || head.some((h) => !h)) return [];
    return lines.slice(1, JSONL_LINES + 1).map((l) => Object.fromEntries(csvCells(l).slice(0, head.length).map((c, i) => [head[i], c !== "" && Number.isFinite(Number(c)) ? Number(c) : c])));
  }
  // Markdown: the front matter is the record, the body is not read
  if (/\.mdx?$/i.test(rel)) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    if (!fm) return [];
    try { return asRecord(plain(parseYaml(fm[1], { maxAliasCount: 50 }))); } catch { return []; }
  }
  // an array of records is a file of many, like a JSONL file
  const many = (v: unknown) => (Array.isArray(v) ? v.slice(0, JSONL_LINES).flatMap(asRecord) : asRecord(v));
  if (/\.ya?ml$/i.test(rel)) {
    // the schema a YAML record names in its editor modeline
    const named = /^#\s*yaml-language-server:\s*\$schema=(\S+)/m.exec(text)?.[1];
    try {
      // every document of the stream is a record; one that does not parse is skipped, never guessed
      return [...parseAllDocuments(text)].flatMap((d) => (d.errors.length ? [] : many(d.toJS({ maxAliasCount: 50 }))))
        .filter((r) => !(typeof r.apiVersion === "string" && typeof r.kind === "string")) // a Kubernetes manifest is deployment
        .map((r) => (named && !("$schema" in r) ? { $schema: named, ...r } : r));
    } catch { return []; }
  }
  if (/\.toml$/i.test(rel)) { try { return asRecord(plain(parseToml(text))); } catch { return []; } }
  try { return many(JSON.parse(text)); } catch { return []; }
}

/** TOML's and YAML's dates are Date objects; a record keeps them as the text they were. */
const plain = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v);

/** Top-level keys and one nested level (`employer.ref`). */
function flat(r: Record<string, unknown>): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const [k, v] of Object.entries(r)) {
    out.push([k, v]);
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) out.push([`${k}.${k2}`, v2]);
  }
  return out;
}

/** Folders whose sub-folders are one record each: three or more sub-folders,
 *  most of whose files carry names that recur across them. */
function recordParents(files: string[]): Set<string> {
  const kids = new Map<string, Map<string, Set<string>>>();
  for (const f of files) {
    const p = f.split("/");
    if (p.length < 2) continue;
    const parent = p.slice(0, -2).join("/") || ".", child = p[p.length - 2];
    const m = kids.get(parent) ?? new Map<string, Set<string>>();
    m.set(child, (m.get(child) ?? new Set()).add(p[p.length - 1]));
    kids.set(parent, m);
  }
  const out = new Set<string>();
  for (const [parent, m] of kids) {
    if (m.size < 3) continue;
    const count = new Map<string, number>();
    for (const names of m.values()) for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
    const recurring = new Set([...count].filter(([, n]) => n >= Math.max(3, m.size / 2)).map(([k]) => k));
    const mostly = [...m.values()].filter((names) => [...names].filter((n) => recurring.has(n)).length >= names.size / 2).length;
    if (mostly >= m.size / 2) out.add(parent);
  }
  return out;
}

/** A file's collection key and the name its record goes by. */
function groupOf(f: string, parents: Set<string>): { key: string; name: string; folder: boolean } {
  const p = f.split("/"), base = p[p.length - 1];
  for (let i = 0; i < p.length - 1; i++) {
    if (parents.has(p.slice(0, i).join("/") || ".")) return { key: [...p.slice(0, i), "*", ...p.slice(i + 1, -1).map(() => "*"), base].join("/"), name: p[i], folder: true };
  }
  return { key: p.length > 1 ? `${p.slice(0, -1).join("/")}/*` : "*", name: stemOf(base), folder: false };
}

function fieldsOf(rows: Row[]): DataField[] {
  const seen = new Map<string, { n: number; types: Set<JsonType>; values: Map<string, number>; stem: number }>();
  for (const { name, r } of rows) {
    for (const [k, v] of flat(r)) {
      if (k === "$schema") continue; // the binding, reported under the schema
      const s = seen.get(k) ?? { n: 0, types: new Set(), values: new Map(), stem: 0 };
      s.n++; s.types.add(typeOf(v));
      if (typeof v === "string" || typeof v === "number") { const key = String(v); s.values.set(key, (s.values.get(key) ?? 0) + 1); if (key === name) s.stem++; }
      seen.set(k, s);
    }
  }
  return [...seen].map(([key, s]) => {
    const share = Math.round((s.n / rows.length) * 100) / 100;
    const vals = [...s.values.keys()];
    const scalar = s.types.size === 1 && (s.types.has("string") || s.types.has("number"));
    const isDate = vals.length > 0 && s.types.has("string") && vals.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v));
    // a vocabulary repeats: values seen about once each are more likely names
    const isEnum = !isDate && rows.length >= MIN_FOR_ENUM && s.types.has("string") && s.values.size <= ENUM_MAX && s.n >= 2 * s.values.size && vals.every((v) => v.length <= ENUM_VALUE_MAX);
    // unique and word-like: a unique sentence (a name, a title) is text, not a key
    const isId = !isDate && scalar && share >= 0.95 && s.values.size === s.n && rows.length >= 2 && vals.every((v) => /^\S{1,80}$/.test(v));
    return { key, share, types: [...s.types].sort(), ...(isEnum ? { enum: vals.sort() } : {}), ...(isId ? { id: true as const } : {}), ...(s.stem >= s.n * 0.95 && s.n >= 2 ? { stem: true as const } : {}), ...(isDate ? { date: true as const } : {}) };
  }).sort((a, b) => b.share - a.share || a.key.localeCompare(b.key));
}

/** Records of one kind share keys: two or more (besides `$schema`) in most of them. */
const coherent = (rows: Row[]) => rows.length < 2 || fieldsOf(rows).filter((f) => !f.key.includes(".") && f.share >= 0.8).length >= 2;
const keysOf = (r: Record<string, unknown>) => Object.keys(r).filter((k) => k !== "$schema");

/** A folder of unlike files, split by the overlap of their records' keys (Jaccard, greedy). */
function byShape(rows: Row[]): Row[][] {
  const groups: Array<{ keys: Set<string>; rows: Row[] }> = [];
  for (const row of rows) {
    const keys = keysOf(row.r);
    const g = groups.find((x) => { const shared = keys.filter((k) => x.keys.has(k)).length; return shared / (new Set([...keys, ...x.keys]).size || 1) >= SAME_SHAPE; });
    if (g) { g.rows.push(row); keys.forEach((k) => g.keys.add(k)); } else groups.push({ keys: new Set(keys), rows: [row] });
  }
  return groups.map((g) => g.rows);
}

/** The key a shape group is said by: a key all its records have and the folder's other records lack. */
function shapeLabel(part: Row[], all: Row[]): string {
  const inAll = (rows: Row[], k: string) => rows.every((x) => k in x.r);
  const others = all.filter((x) => !part.includes(x));
  return keysOf(part[0].r).find((k) => inAll(part, k) && !others.some((x) => k in x.r)) ?? keysOf(part[0].r)[0] ?? "shape";
}

export function buildDataMap(root: string, opts: { files?: Record<string, unknown>; threads?: unknown[] } = {}): DataMap {
  return buildDataMapRows(root, opts).map;
}

/** The map and the records it read: each collection's (sampled) rows, each single file's. */
export function buildDataMapRows(root: string, opts: { files?: Record<string, unknown>; threads?: unknown[] } = {}): { map: DataMap; rows: Map<string, Row[]> } {
  const limits: string[] = ["only shapes, counts and short enum values are kept, never a free-text value", "a Markdown file's body is not read, only its front matter"];
  const { data: files, schemas: schemaFiles } = walk(root, limits);
  const parents = recordParents(files);
  const groups = new Map<string, Array<{ file: string; name: string; folder: boolean }>>();
  for (const f of files) { const g = groupOf(f, parents); groups.set(g.key, [...(groups.get(g.key) ?? []), { file: f, name: g.name, folder: g.folder }]); }
  // a file name that recurs in fewer than three record folders joins its folder's `*`
  for (const [key, list] of [...groups]) {
    if (!list[0].folder || key.endsWith("/*") || list.length >= 3) continue;
    const k2 = key.replace(/[^/]+$/, "*");
    groups.delete(key);
    groups.set(k2, [...(groups.get(k2) ?? []), ...list]);
  }
  // schema and OpenAPI documents, by name or content, are not records
  const schemaDocs: string[] = [...schemaFiles], apiDocs: string[] = [];
  const collections: DataCollection[] = [];
  const singles: Row[] = [];
  const recs = new Map<string, Row[]>();
  const pending: Array<{ c: DataCollection; dir: string | null; part: Row[] }> = [];
  for (const [key0, list] of groups) {
    const sample = list.slice(0, SAMPLE).map((x) => {
      const rows = records(root, x.file);
      if (rows.length === 1 && isSchemaDoc(rows[0])) { schemaDocs.push(x.file); return { ...x, rows: [] }; }
      if (rows.length === 1 && isOpenApi(rows[0])) { apiDocs.push(x.file); return { ...x, rows: [] }; }
      return { ...x, rows };
    }).filter((x) => x.rows.length);
    if (!sample.length) continue;
    const format = /\.csv$/i.test(sample[0].file) ? "csv" as const : /\.mdx?$/i.test(sample[0].file) ? "front-matter" as const : undefined;
    // in a folder of single records, a file of many (an array, JSONL, CSV) is a collection of its own
    const many = list[0].folder ? [] : sample.filter((x) => x.rows.length > 1 && sample.some((y) => y.rows.length === 1));
    // a lone file at the root goes by its own name, not `*`
    const k0 = key0 === "*" && sample.length === 1 ? sample[0].file : key0;
    const parts: Array<[string, typeof sample, number]> = [...many.map((x): [string, typeof sample, number] => [x.file, [x], 1]), [k0, sample.filter((x) => !many.includes(x)), sample.length - many.length]];
    for (const [key, partFiles, total] of parts) {
      const rows: Row[] = partFiles.flatMap((x) => x.rows.map((r) => ({ file: x.file, name: x.name, r })));
      if (!rows.length) continue;
      // files in one place that name different schemas are different collections
      const bySchema = new Map<string, Row[]>();
      for (const row of rows) { const s = typeof row.r.$schema === "string" ? path.posix.basename(row.r.$schema) : ""; bySchema.set(s, [...(bySchema.get(s) ?? []), row]); }
      for (const [schema, part0] of bySchema) {
        // a folder of unlike files splits by the overlap of their keys
        const shaped = part0.length >= 4 && !coherent(part0) ? byShape(part0) : [part0];
        // a single-record file no collection takes is a single (a registry, a vocabulary)
        const alone = (rows: Row[]) => rows.filter((row) => part0.filter((x) => x.file === row.file).length === 1);
        for (const part of shaped) {
          const nFiles = new Set(part.map((x) => x.file)).size;
          if (part.length < 2 || !coherent(part)) { singles.push(...alone(part)); continue; } // one record, or a folder of unlike files, is not a collection
          const single = !key.includes("*");
          const plainName = key === "*" ? "(root)" : key.split("/").filter((s) => s !== "*").pop()!;
          const split = shaped.length > 1 ? shapeLabel(part, part0) : null;
          const glob = `${bySchema.size > 1 ? `${key} ($schema ${schema || "none"})` : key}${split ? ` (records with ${split})` : ""}`;
          const name = bySchema.size > 1 && schema ? schema.replace(/(\.schema)?\.json$/i, "").replace(/^_+/, "") : single || (list[0].folder && !key.endsWith("/*")) ? stemOf(key) : split ? `${plainName}:${split}` : plainName;
          recs.set(glob, part);
          const c: DataCollection = { name, glob, files: bySchema.size > 1 || split ? nFiles : total, sampled: bySchema.size > 1 || split ? nFiles : partFiles.length, records: part.length, record: list[0].folder ? "folder" : "file", ...(format ? { format } : {}), fields: fieldsOf(part) };
          pending.push({ c, dir: list[0].folder ? null : single ? path.posix.dirname(key) : key === "*" ? "." : key.slice(0, -2), part });
          collections.push(c);
        }
      }
    }
  }
  if (files.some((f) => /\.mdx?$/i.test(f))) limits.push("a Markdown file without front matter is not a record");
  // B: bind each collection, then the registries (a single file bound to its own schema)
  const docs = loadSchemas(root, [...new Set(schemaDocs)]);
  const bound = new Set<string>();
  for (const { c, dir, part } of pending) {
    const sch = bindSchema(root, docs, dir, c.name, part);
    if (sch) { c.schema = sch; bound.add(sch.file); }
  }
  const registries: DataRegistry[] = [];
  for (const row of singles) {
    const sch = bindSchema(root, docs, path.posix.dirname(row.file), stemOf(row.file).replace(/^_+/, ""), [row]);
    if (sch && (sch.by !== "beside" || new RegExp(`^_?${stemOf(row.file).replace(/^_+/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.schema\\.`, "i").test(path.posix.basename(sch.file)))) {
      registries.push({ file: row.file, keys: keysOf(row.r).sort(), schema: sch });
      bound.add(sch.file);
    }
  }
  // D: the code joined to the data; a validator call binds what nothing else does
  type CodeIr = Parameters<typeof joinCode>[1];
  const code = opts.files ? joinCode({ collections, registries: [...registries, ...singles.map((s) => ({ file: s.file } as DataRegistry))], schemaFiles: [...docs.keys()] }, opts.files as CodeIr, (opts.threads ?? []) as Parameters<typeof joinCode>[2]) : undefined;
  for (const v of code?.validators ?? []) {
    const doc = docs.get(v.schema);
    if (!doc) continue;
    const c = collections.find((x) => x.glob === v.target);
    if (c && !c.schema) { c.schema = { ...drift(doc, recs.get(c.glob) ?? []), file: v.schema, by: "validator", at: `${v.file}:${v.line}` }; bound.add(v.schema); continue; }
    const single = singles.find((s) => s.file === v.target);
    if (single && !registries.some((r) => r.file === single.file)) {
      registries.push({ file: single.file, keys: keysOf(single.r).sort(), schema: { ...drift(doc, [single]), file: v.schema, by: "validator", at: `${v.file}:${v.line}` } });
      bound.add(v.schema);
    }
  }
  // declared shapes: schemas nothing binds, OpenAPI's components, and models declared in code
  const declared: DeclaredShape[] = [
    ...[...docs.values()].filter((d) => !bound.has(d.file) && Object.keys(d.props).length).map((d): DeclaredShape => ({ name: stemOf(d.file).replace(/\.schema$/i, "").replace(/^_+/, ""), kind: "json-schema", file: d.file, keys: Object.keys(d.props) })),
    ...openApiShapes(root, apiDocs),
    ...(opts.files ? codeShapes(opts.files as Parameters<typeof codeShapes>[0]) : []),
  ];
  const matched = new Set<DeclaredShape>();
  for (const c of collections) {
    const keys = [...new Set((recs.get(c.glob) ?? []).flatMap((x) => keysOf(x.r)))];
    const hits = declared.map((s) => ({ s, ...overlap(s.keys, keys) })).filter((h) => h.shared >= 3 && h.jaccard >= 0.6).sort((a, b) => b.jaccard - a.jaccard).slice(0, 3);
    if (hits.length) c.shapes = hits.map((h) => { matched.add(h.s); return { name: h.s.name, kind: h.s.kind, file: h.s.file, shared: h.shared, jaccard: Math.round(h.jaccard * 100) / 100 }; });
  }
  const refs = references(root, collections, recs);
  // a link's values are other records' names: never listed as an enum
  for (const r of refs) { const f = collections.find((c) => c.glob === r.from)?.fields.find((x) => x.key === r.field); if (f) delete f.enum; }
  // E: vocabularies, by shape, with who consumes them
  const vocabularies: Vocabulary[] = [
    // any single data file, bound to a schema or not, and a single file of many (an array of nodes)
    ...singles.flatMap((s) => vocabulariesIn(s.file, s.r)),
    ...collections.filter((c) => !c.glob.includes("*")).flatMap((c) => vocabulariesIn(c.glob, (recs.get(c.glob) ?? []).map((x) => x.r))),
    ...collections.flatMap((c) => { const v = collectionVocabulary(c.glob, recs.get(c.glob) ?? []); return v ? [v] : []; }),
  ];
  for (const v of vocabularies) {
    // a test reads a vocabulary to check it, which is not consuming it: counted apart
    const held = (code?.holders ?? []).filter((h) => h.target === v.source && !isTestFile(h.file)).map((h) => (h.cls ? { file: h.file, cls: h.cls, methods: h.methods } : { file: h.file, fn: h.fn }));
    const readers = (code?.uses ?? []).filter((u) => u.target === v.source && u.op === "read" && !isTestFile(u.file) && !held.some((h) => h.file === u.file)).map((u) => ({ file: u.file, fn: u.fn }));
    const tests = new Set((code?.uses ?? []).filter((u) => u.target === v.source && isTestFile(u.file)).map((u) => u.file)).size;
    held.sort((a, b) => Number(!!b.cls) - Number(!!a.cls));
    if (held.length || readers.length) v.consumers = [...held, ...readers];
    if (tests) v.tests = tests;
  }
  const schemaRefs = [...docs.values()].flatMap((d) => d.refs.map((to) => ({ from: d.file, to }))).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const map: DataMap = {
    collections: collections.sort((a, b) => a.glob.localeCompare(b.glob)), registries: registries.sort((a, b) => a.file.localeCompare(b.file)),
    references: refs, shapes: declared.filter((s) => !matched.has(s)), schemaRefs, schemaFiles: [...docs.keys()].sort(), vocabularies,
    ...(code ? { code } : {}), limits: code ? [...limits, ...code.limits] : [...limits, "the code was not read (no parsed files given): no readers, writers or lineage"],
  };
  const rows = new Map(recs);
  for (const s of singles) rows.set(s.file, [s]);
  return { map, rows };
}

function schemaLine(s: NonNullable<DataCollection["schema"]>): string {
  return `schema: ${s.file} (by ${s.by === "validator" ? `a validator call at \`${s.at}\`` : s.by})${s.undeclared.length ? `; not declared: ${s.undeclared.slice(0, 8).join(", ")}` : ""}${s.missingRequired.length ? `; required but missing: ${s.missingRequired.map((x) => `${x.key} (${x.files})`).join(", ")}` : ""}${s.outsideEnum.length ? `; outside a declared enum: ${s.outsideEnum.map((x) => `${x.key} ${x.values.join("/")}`).join(", ")}` : ""}${s.refs?.length ? `; refers to ${s.refs.join(", ")}` : ""}`;
}

export function formatDataMap(m: DataMap): string {
  const L = [`# The data, mapped`, "", `Derived (zero tokens) from the project's JSON, YAML, TOML and CSV files and Markdown front matter: ${m.collections.length} collection(s), ${m.registries.length} registr${m.registries.length === 1 ? "y" : "ies"}, ${m.references.length} reference(s). ${m.limits.join("; ")}.`, ""];
  for (const c of m.collections) {
    L.push(`## ${c.glob} (${c.files} file(s)${c.sampled < c.files ? `, ${c.sampled} sampled` : ""}${c.record === "folder" ? ", one folder per record" : ""}${c.format === "csv" ? ", CSV rows" : c.format === "front-matter" ? ", Markdown front matter" : ""})`);
    if (c.schema) L.push(schemaLine(c.schema));
    if (c.shapes?.length) L.push(`declared shapes with these keys (an overlap, not a binding): ${c.shapes.map((s) => `${s.name} (${s.kind}, ${s.file}; ${s.shared} keys shared)`).join(", ")}`);
    if (m.code) L.push(...codeLines(m.code, c.glob));
    for (const f of c.fields.slice(0, 24)) L.push(`- \`${f.key}\` ${f.types.join("|")} in ${Math.round(f.share * 100)}%${f.id ? " · unique" : ""}${isPrimary(f) ? " · the collection's key" : ""}${f.stem ? ` · equals the record's ${c.record} name` : ""}${f.date ? " · a date" : ""}${f.enum ? ` · one of ${f.enum.join(", ")}` : ""}`);
    if (c.fields.length > 24) L.push(`- +${c.fields.length - 24} more fields`);
    L.push("");
  }
  if (m.registries.length) {
    L.push("## Registries (a single file bound to its own schema)", "");
    for (const r of m.registries) {
      L.push(`- ${r.file}: ${r.keys.slice(0, 10).join(", ")}${r.keys.length > 10 ? ` +${r.keys.length - 10}` : ""}; ${schemaLine(r.schema)}`);
      if (m.code) L.push(...codeLines(m.code, r.file).map((x) => `  ${x}`));
    }
    L.push("");
  }
  if (m.references.length) {
    L.push("## References between collections", "");
    for (const r of m.references) L.push(`- ${r.from} \`${r.field}\` → ${r.to} (${r.how}, ${r.many ? "many" : "one"}; ${Math.round(r.coverage * 100)}% resolve${r.dangling ? `, ${r.dangling} dangling` : ""}${r.tieBrokenBy ? "; values resolve in more than one collection, the field's name chose this one" : ""}${r.reciprocal ? `; reciprocal with ${r.reciprocal}${r.agree !== undefined ? `, ${Math.round(r.agree * 100)}% of links agree both ways` : ""}` : ""})`);
    L.push("");
  }
  if (m.shapes.length) {
    L.push("## Declared shapes no collection matches", "");
    for (const s of m.shapes.slice(0, 30)) L.push(`- ${s.name} (${s.kind}, ${s.file}${s.line ? `:${s.line}` : ""}): ${s.keys.slice(0, 8).join(", ")}${s.keys.length > 8 ? ` +${s.keys.length - 8}` : ""}`);
    if (m.shapes.length > 30) L.push(`- +${m.shapes.length - 30} more`);
    L.push("");
  }
  if (m.vocabularies.length) {
    L.push("## Vocabularies (by shape: counts and keys only)", "");
    for (const v of m.vocabularies) L.push(vocabularyLine(v));
    L.push("");
  }
  if (m.code?.lineage.length) {
    L.push("## Lineage (a thread reads the first and writes the second)", "");
    for (const e of m.code.lineage) L.push(`- ${e.from} → ${e.to} (${e.threads.length} thread(s): ${e.threads.slice(0, 3).join(", ")}${e.threads.length > 3 ? " …" : ""})`);
    L.push("");
  }
  if (m.code) L.push(`The code: ${m.code.uses.length} read(s) and write(s) placed on a collection or registry; ${m.code.possible} could be any of several (a name decided at run time) and are placed on none; ${m.code.unplaced} not placed (a path built beyond what is followed)${m.code.ambiguousValidators ? `; ${m.code.ambiguousValidators} validator call(s) name several schemas or records and bind none` : ""}.`, "");
  if (m.schemaRefs.length) {
    L.push("## Schema files that refer to others (`$ref`)", "");
    for (const r of m.schemaRefs) L.push(`- ${r.from} → ${r.to}`);
  }
  return L.join("\n") + "\n";
}
