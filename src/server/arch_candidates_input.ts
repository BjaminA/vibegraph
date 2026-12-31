// THE FACTS a candidate view is built from (RoadmapV2 1B), gathered from the
// modules that already own them. Nothing new is derived here except two reads
// of the disk: which files a generator says it wrote, and which code files no
// frontend reads. Reads only.

import { closeSync, openSync, readdirSync, readSync } from "node:fs";
import { join } from "node:path";
import type { CrossingIndexRecord } from "../shared/protocol.ts";
import type { StackIndex } from "./stack.ts";
import { unreadKindOf } from "../shared/coverage_ledger.ts";
import type { CandidateFacts } from "./arch_candidates_evidence.ts";
import type { PackageFiles } from "./arch_candidates_types.ts";
import { packageRootOf } from "./arch_model.ts";
import { dataZonesForProject } from "./data_zones.ts";
import { importGraph, workspacePackages } from "./import_graph.ts";
import { shouldSkipDir } from "./languages.ts";
import { manifestDirsFor } from "./manifest_dirs.ts";
import { projectIgnore } from "./project_ignore.ts";

/** Roles of a tool OUTSIDE the project. A file that only wraps one of these
 *  serves whoever needs the service; a file that uses a web framework is the
 *  project's own work, so that role is not here. */
const OUTSIDE_SERVICE = new Set(["db", "cache", "queue", "http-client", "cloud", "remote", "platform", "model-api", "device"]);

// what generators write at the top of a file, in a comment
const GENERATED = /@generated\b|\bcode generated\b|\bauto-?generated\b|\bgenerated (?:by|from|file|code)\b/i;
const HEAD_BYTES = 2048;
const HEAD_LINES = 10;

/** Does the file's own opening comment say a program wrote it? */
export function saysGenerated(head: string): boolean {
  for (const line of head.split("\n").slice(0, HEAD_LINES)) {
    const t = line.trim();
    if (!t || t.startsWith("#!")) continue;
    if (!/^(\/\/|\/\*|\*|#|--|<!--|;|"""|''')/.test(t)) return false; // the opening comment is over
    if (GENERATED.test(t)) return true;
  }
  return false;
}

function headOf(path: string): string {
  let fd: number | null = null;
  try {
    fd = openSync(path, "r");
    const buf = Buffer.alloc(HEAD_BYTES);
    return buf.subarray(0, readSync(fd, buf, 0, HEAD_BYTES, 0)).toString("utf-8");
  } catch { return ""; } finally { if (fd !== null) closeSync(fd); }
}

/** Code files the project holds and no frontend read (coverage_ledger.ts counts
 *  them and names three of a kind; a placement needs every one). */
export function unreadCodeFiles(root: string, parsed: ReadonlySet<string>): Array<{ id: string; reason: string }> {
  const ig = projectIgnore(root);
  const out: Array<{ id: string; reason: string }> = [];
  const visit = (rel: string): void => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!shouldSkipDir(e.name) && !ig.skipDir(r)) visit(r); continue; }
      const kind = e.isFile() && !parsed.has(r) && !ig.skipFile(r) ? unreadKindOf(r) : null;
      if (kind) out.push({ id: r, reason: `no frontend reads ${kind}` });
    }
  };
  visit("");
  return out;
}

/** Each file under its nearest package manifest, by the rule the architecture
 *  map names its boxes with. A file under no manifest is in no package. */
export function packagesOf(root: string, files: string[]): PackageFiles[] {
  const dirs = manifestDirsFor(root, files), held = new Set(dirs), out = new Map<string, string[]>();
  for (const f of files) {
    const dir = packageRootOf(f, dirs);
    if (held.has(dir)) (out.get(dir || ".") ?? out.set(dir || ".", []).get(dir || ".")!).push(f);
  }
  return [...out].map(([id, own]) => ({ id, files: own }));
}

interface Envelope { files: CandidateFacts["files"]; entryPoints: CandidateFacts["entryPoints"]; threads?: unknown[] }
interface Missed { file: string; reason?: string }

export function candidateFacts(root: string, env: Envelope, given: { stack: StackIndex; crossings: CrossingIndexRecord; ledger?: { failed: Missed[]; deferred: Missed[] } | null; coChange?: CandidateFacts["coChange"] }): CandidateFacts & { packages: PackageFiles[] } {
  const names = Object.keys(env.files);
  const imports = importGraph(env.files as never, workspacePackages(root));
  const zones = dataZonesForProject(root, env as never, undefined, { edges: imports });
  const missed = [
    ...(given.ledger?.failed ?? []).map((f) => ({ id: f.file, reason: "the frontend failed on it" })),
    ...(given.ledger?.deferred ?? []).map((f) => ({ id: f.file, reason: `deferred: ${f.reason ?? "not read"}` })),
  ];
  const notCovered = [...missed, ...unreadCodeFiles(root, new Set([...names, ...missed.map((m) => m.id)]))];
  return {
    files: env.files, entryPoints: env.entryPoints, imports, crossings: given.crossings,
    tables: zones.tables as unknown as CandidateFacts["tables"], fileFamilies: zones.files as unknown as CandidateFacts["fileFamilies"],
    wrappers: given.stack.tools.filter((t) => t.origin === "project" && t.wraps?.length && t.home && OUTSIDE_SERVICE.has(t.role)).map((t) => t.home!),
    generated: names.filter((f) => saysGenerated(headOf(join(root, f)))),
    notCovered,
    packages: packagesOf(root, [...names, ...notCovered.map((n) => n.id)]),
    ...(given.coChange ? { coChange: given.coChange } : {}),
  };
}
