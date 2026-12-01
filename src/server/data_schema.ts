// JSON SCHEMAS, FOUND AND BOUND (the data map's layer B, moved out of
// data_map.ts 2026-10-30 and widened by a field review's §8 B). JSON Schema
// and OpenAPI are published standards, so nothing here knows a project's
// names. A schema is found:
//
//   by name        a `*.schema.json` / `.schema.yaml` file
//   by content     any JSON / YAML document whose `$schema` is a json-schema.org
//                  draft, or with `properties` and a `type: object`, `$id` or
//                  `required` (so a `schemas/org.json` is a schema, not a record)
//   OpenAPI        `components.schemas` (or Swagger's `definitions`) of a
//                  document with an `openapi` / `swagger` key: declared shapes
//
// A collection is BOUND to a schema only by a statement: the records' own
// `$schema` (a path, or a URL equal to a local schema's `$id`), or the schema
// beside them (the folder's one schema, or one named for the collection). A
// schema nothing binds is a DECLARED SHAPE, matched to collections by key
// overlap (data_map.ts), never by name. Drift reads the schema's properties
// through one local `$ref` or `allOf` hop; the `$ref` graph lists which
// schema files point at which.

import * as fs from "fs";
import * as path from "path";
import { parse as parseYaml } from "yaml";
import type { DataCollection, Row } from "./data_map.ts";

export const SCHEMA_FILE = /\.schema\.(json|ya?ml)$/i;
const ENUM_MAX = 8, ENUM_VALUE_MAX = 40;

type Props = Record<string, { enum?: unknown[] } | undefined>;
export interface SchemaDoc { file: string; id?: string; props: Props; required: string[]; refs: string[] }
export interface DeclaredShape { name: string; kind: "json-schema" | "openapi" | "pydantic" | "dataclass" | "typeddict" | "interface" | "zod"; file: string; line?: number; keys: string[] }
export type SchemaBinding = NonNullable<DataCollection["schema"]>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** A JSON Schema document, read by its content. */
export function isSchemaDoc(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (typeof v.$schema === "string" && /json-schema\.org/.test(v.$schema)) return true;
  return isObj(v.properties) && (v.type === "object" || typeof v.$id === "string" || Array.isArray(v.required));
}
export const isOpenApi = (v: unknown): boolean => isObj(v) && (typeof v.openapi === "string" || typeof v.swagger === "string");

function readDoc(root: string, rel: string): unknown {
  try {
    const t = fs.readFileSync(path.join(root, rel), "utf-8");
    return /\.ya?ml$/i.test(rel) ? parseYaml(t, { maxAliasCount: 50 }) : JSON.parse(t);
  } catch { return null; }
}

/** Every `$ref` in a document, local file references resolved from its folder. */
function refsIn(v: unknown, from: string, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => refsIn(x, from, out));
  else if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) {
      if (k === "$ref" && typeof x === "string" && !x.startsWith("#") && !/^[a-z]+:/i.test(x)) out.add(path.posix.normalize(path.posix.join(path.posix.dirname(from), x.split("#")[0])));
      else refsIn(x, from, out);
    }
  }
  return out;
}

/** Properties and `required`, through one local `$ref` or `allOf` hop. */
function shapeOf(root: string, rel: string, s: Record<string, unknown>, depth = 0): { props: Props; required: string[] } {
  const props: Props = { ...((isObj(s.properties) ? s.properties : {}) as Props) };
  const required = Array.isArray(s.required) ? s.required.filter((x): x is string => typeof x === "string") : [];
  if (depth > 0) return { props, required };
  const follow = (x: unknown) => {
    if (!isObj(x)) return;
    let target: unknown = x;
    if (typeof x.$ref === "string") {
      const [file, frag] = x.$ref.split("#");
      const doc = file ? readDoc(root, path.posix.normalize(path.posix.join(path.posix.dirname(rel), file))) : s;
      target = frag ? frag.split("/").filter(Boolean).reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), doc) : doc;
    }
    if (!isObj(target)) return;
    const sub = shapeOf(root, rel, target, depth + 1);
    Object.assign(props, sub.props);
    required.push(...sub.required);
  };
  if (typeof s.$ref === "string") follow({ $ref: s.$ref });
  if (Array.isArray(s.allOf)) s.allOf.forEach(follow);
  return { props, required: [...new Set(required)] };
}

/** Load every schema file named or found by content. */
export function loadSchemas(root: string, files: string[]): Map<string, SchemaDoc> {
  const out = new Map<string, SchemaDoc>();
  for (const file of files) {
    const v = readDoc(root, file);
    if (!isObj(v) || (!SCHEMA_FILE.test(file) && !isSchemaDoc(v))) continue;
    const { props, required } = shapeOf(root, file, v);
    out.set(file, { file, ...(typeof v.$id === "string" ? { id: v.$id } : {}), props, required, refs: [...refsIn(v, file)].filter((r) => r !== file) });
  }
  return out;
}

/** OpenAPI's declared shapes: `components.schemas`, or Swagger 2's `definitions`. */
export function openApiShapes(root: string, files: string[]): DeclaredShape[] {
  const out: DeclaredShape[] = [];
  for (const file of files) {
    const v = readDoc(root, file);
    if (!isOpenApi(v)) continue;
    const doc = v as Record<string, unknown>;
    const defs = isObj(doc.components) && isObj(doc.components.schemas) ? doc.components.schemas : isObj(doc.definitions) ? doc.definitions : {};
    for (const [name, s] of Object.entries(defs)) {
      if (!isObj(s)) continue;
      const keys = Object.keys(shapeOf(root, file, s).props);
      if (keys.length) out.push({ name, kind: "openapi", file, keys });
    }
  }
  return out;
}

/** The schema a collection is bound to, by a statement only. */
export function bindSchema(root: string, docs: Map<string, SchemaDoc>, dir: string | null, name: string, rows: Row[]): SchemaBinding | undefined {
  let doc: SchemaDoc | undefined, by: SchemaBinding["by"] = "beside";
  const named = rows.find((x) => typeof x.r.$schema === "string")?.r.$schema as string | undefined;
  if (named && !/^https?:/.test(named)) {
    const file = rows.find((x) => x.r.$schema === named)!.file;
    doc = docs.get(path.posix.normalize(path.posix.join(path.posix.dirname(file), named))) ?? loadOne(root, path.posix.normalize(path.posix.join(path.posix.dirname(file), named)));
    if (doc) by = "$schema";
  } else if (named) {
    doc = [...docs.values()].find((d) => d.id && d.id.replace(/#$/, "") === named.replace(/#$/, ""));
    if (doc) by = "$id";
  }
  if (!doc && dir !== null) {
    let list: string[] = [];
    try { list = fs.readdirSync(path.join(root, dir)).filter((f) => SCHEMA_FILE.test(f)); } catch { list = []; }
    const own = list.filter((f) => new RegExp(`^_?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\.schema\\.`, "i").test(f));
    const pick = list.length === 1 ? list[0] : own.length === 1 ? own[0] : null;
    if (pick) { const rel = dir === "." ? pick : `${dir}/${pick}`; doc = docs.get(rel) ?? loadOne(root, rel); }
  }
  return doc ? { ...drift(doc, rows), file: doc.file, by } : undefined;
}

function loadOne(root: string, rel: string): SchemaDoc | undefined {
  return loadSchemas(root, [rel]).get(rel) ?? (() => {
    // a file a record names by `$schema` is a schema whatever its content says
    const v = readDoc(root, rel);
    if (!isObj(v)) return undefined;
    const { props, required } = shapeOf(root, rel, v);
    return { file: rel, props, required, refs: [...refsIn(v, rel)] };
  })();
}

/** Drift both ways: fields the schema does not declare, required ones missing, values outside a declared enum. */
export function drift(doc: SchemaDoc, rows: Row[]): Omit<SchemaBinding, "file" | "by"> {
  const recs = rows.map((x) => x.r);
  const keys = new Set(recs.flatMap((r) => Object.keys(r)));
  const undeclared = Object.keys(doc.props).length ? [...keys].filter((k) => k !== "$schema" && !(k in doc.props)).sort() : [];
  const missingRequired = doc.required.map((k) => ({ key: k, files: recs.filter((r) => !(k in r)).length })).filter((x) => x.files);
  const outsideEnum = Object.entries(doc.props).filter(([, p]) => Array.isArray(p?.enum)).map(([k, p]) => {
    const allowed = new Set((p!.enum ?? []).map(String));
    const bad = [...new Set(recs.map((r) => r[k]).filter((v) => (typeof v === "string" || typeof v === "number") && !allowed.has(String(v))).map(String))];
    return { key: k, values: bad.filter((v) => v.length <= ENUM_VALUE_MAX).slice(0, ENUM_MAX) };
  }).filter((x) => x.values.length);
  return { undeclared, missingRequired, outsideEnum, ...(doc.refs.length ? { refs: doc.refs } : {}) };
}

/** Key overlap of a declared shape with a collection's top-level keys. */
export function overlap(shape: string[], keys: string[]): { shared: number; jaccard: number } {
  const a = new Set(shape), b = new Set(keys.filter((k) => k !== "$schema"));
  const shared = [...a].filter((k) => b.has(k)).length;
  return { shared, jaccard: shared / (new Set([...a, ...b]).size || 1) };
}
