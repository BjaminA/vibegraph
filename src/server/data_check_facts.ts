// THE FACTS THE DATA CHECKS READ (2026-10-30, a field review's §8 F; the
// checks themselves are pure, data_checks.ts). The data map is built once per
// facts object, on first ask, with the code when the parsed files are there.
// A schema is applied with a standard JSON Schema implementation (ajv, compiled
// into the package, never a dependency), the draft chosen by the schema's own
// `$schema`: 2020-12, 2019-09, or draft-07 / 06 when it names one of those or
// none; draft-04 and older are said, not guessed. Local `$ref`s are loaded by
// their file paths. An error is its JSON path and ajv's message: a record's
// values never leave.

import * as fs from "fs";
import * as path from "path";
import { pathToFileURL } from "url";
import Ajv from "ajv";
import Ajv2019 from "ajv/dist/2019.js";
import Ajv2020 from "ajv/dist/2020.js";
import { parse as parseYaml } from "yaml";
import { buildDataMapRows } from "./data_map.ts";
import type { DataFacts } from "./data_checks.ts";

type AjvCtor = new (opts: Record<string, unknown>) => { addSchema: (s: unknown) => unknown; compile: (s: unknown) => ((d: unknown) => boolean) & { errors?: Array<{ instancePath: string; message?: string }> | null } };

const readDoc = (abs: string): Record<string, unknown> | null => {
  try { const t = fs.readFileSync(abs, "utf-8"); const v = /\.ya?ml$/i.test(abs) ? parseYaml(t) : JSON.parse(t); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
};

/** The schema with its local `$ref` files. A referenced file is registered
 *  under every URI a referrer resolves it to (a relative `$ref` resolves
 *  against the referrer's `$id`, which may be a URL, not the file's path) as
 *  well as its own. The first entry is the schema itself. */
function loadWithRefs(root: string, rel: string): Array<Record<string, unknown>> {
  const docs = new Map<string, Record<string, unknown>>(); // abs → doc
  const edges = new Map<string, Array<{ ref: string; to: string }>>(); // abs → its relative refs and their files
  const go = (abs: string, depth: number) => {
    if (docs.has(abs) || depth > 4) return;
    const doc = readDoc(abs);
    if (!doc) return;
    docs.set(abs, doc);
    const refs = new Set<string>();
    const walk = (v: unknown) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (k === "$ref" && typeof x === "string" && !x.startsWith("#") && !/^[a-z]+:/i.test(x)) refs.add(x.split("#")[0]); else walk(x); } };
    walk(doc);
    edges.set(abs, [...refs].map((ref) => ({ ref, to: path.resolve(path.dirname(abs), ref) })));
    for (const e of edges.get(abs)!) go(e.to, depth + 1);
  };
  const first = path.resolve(root, rel);
  go(first, 0);
  // each file's ids: its own, and every URI a referrer's id resolves its `$ref` to, to a fixed point
  const uris = new Map<string, Set<string>>();
  for (const [abs, doc] of docs) uris.set(abs, new Set([typeof doc.$id === "string" ? doc.$id : pathToFileURL(abs).href]));
  for (let changed = true, rounds = 0; changed && rounds < 10; rounds++) {
    changed = false;
    for (const [abs, es] of edges) for (const id of [...uris.get(abs)!]) for (const e of es) {
      if (!uris.has(e.to)) continue;
      let u: string;
      try { u = new URL(e.ref, id).href; } catch { continue; }
      if (!uris.get(e.to)!.has(u)) { uris.get(e.to)!.add(u); changed = true; }
    }
  }
  const out: Array<Record<string, unknown>> = [];
  for (const [abs, doc] of docs) {
    const ids = [...(uris.get(abs) ?? [])];
    if (abs === first) { out.unshift({ ...doc, $id: ids[0] }); continue; }
    for (const id of ids) out.push({ ...doc, $id: id });
  }
  return out;
}

export function dataFacts(root: string, env: { files?: Record<string, unknown>; threads?: unknown[] } | null): Required<DataFacts> {
  let built: ReturnType<typeof buildDataMapRows> | null | undefined;
  const get = () => {
    if (built === undefined) { try { built = buildDataMapRows(root, env ? { files: env.files ?? {}, threads: env.threads ?? [] } : {}); } catch { built = null; } }
    return built;
  };
  return {
    dataMap: () => get()?.map ?? null,
    dataRecords: (target) => get()?.rows.get(target) ?? null,
    schemaErrors: (schema, rows) => {
      const docs = loadWithRefs(root, schema);
      if (!docs.length) return { unsupported: `the schema \`${schema}\` could not be read` };
      const draft = String(docs[0].$schema ?? "");
      if (/draft-0[34]/.test(draft)) return { unsupported: `\`${schema}\` is a draft-04 (or older) JSON Schema, which this validator does not apply` };
      const Ctor = (/2020-12/.test(draft) ? Ajv2020 : /2019-09/.test(draft) ? Ajv2019 : Ajv) as unknown as AjvCtor;
      let validate: ReturnType<InstanceType<AjvCtor>["compile"]>;
      try {
        const ajv = new Ctor({ strict: false, allErrors: true, validateFormats: false, validateSchema: false });
        for (const d of docs.slice(1)) ajv.addSchema(d);
        validate = ajv.compile(docs[0]);
      } catch (e) { return { unsupported: `\`${schema}\` could not be compiled (${String((e as Error).message ?? e).slice(0, 160)})` }; }
      const errors: Array<{ file: string; messages: string[] }> = [];
      for (const row of rows) {
        if (validate(row.r)) continue;
        errors.push({ file: row.file, messages: (validate.errors ?? []).slice(0, 4).map((e) => `${e.instancePath || "(record)"} ${e.message ?? "is not valid"}`) });
      }
      return { errors };
    },
  };
}
