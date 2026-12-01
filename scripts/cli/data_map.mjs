// `data-map [<root>] [--json] [--no-code]` (2026-10-30): the project's records
// mapped (src/server/data_map.ts): collections, their shapes and schemas, the
// references between them, and (unless --no-code) the code joined to them:
// who reads and writes each collection and field, and lineage. Zero tokens;
// never a free-text value.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildDataMap, formatDataMap } from "../../src/server/data_map.ts";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { cliPath } from "./winpath.mjs";

export const DATA_MAP_USAGE = "data-map [<root>] [--json] [--no-code]   the records: collections by folder, their fields, schemas and drift, the references between them, and which code reads and writes each (--no-code: the data alone, without parsing the code)";

export function runDataMap(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" }, "no-code": { type: "boolean" } } }); } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${DATA_MAP_USAGE}\n` }; }
  const root = resolve(cliPath(parsed.positionals[0] ?? "."));
  let opts = {};
  if (!parsed.values["no-code"]) {
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    opts = { files: envelope.files ?? {}, threads: envelope.threads ?? [] };
  }
  const m = buildDataMap(root, opts);
  return { exitCode: 0, text: parsed.values.json ? `${JSON.stringify(m, null, 2)}\n` : formatDataMap(m) };
}
