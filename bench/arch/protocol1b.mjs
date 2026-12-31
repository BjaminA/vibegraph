// What was fixed before the held-out set was opened, and the hashes that show
// it stayed fixed. Used by freeze1b.mjs, run1b.mjs and the tests.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { REPO } from "./pipeline.mjs";

export const PROTOCOL = "bench/arch/1b-protocol.json";
export const HELD_OUT = "bench/arch/holdout.v1.json";

/** Everything that decides where a unit goes, or what a placement scores. */
export const METHOD_FILES = [
  "src/server/arch_candidates.ts", "src/server/arch_candidates_blocks.ts", "src/server/arch_candidates_evidence.ts",
  "src/server/arch_candidates_input.ts", "src/server/arch_candidates_partition.ts", "src/server/arch_candidates_types.ts",
  "src/server/arch_candidates_view.ts", "bench/arch/leiden.mjs", "bench/arch/methods1b.mjs", "bench/arch/score.mjs",
];

const sha = (x) => createHash("sha256").update(x).digest("hex");
const LEFTOVERS = new Set(["node_modules", "__pycache__", ".pytest_cache"]);

export function filesUnder(rel) {
  return readdirSync(join(REPO, rel), { withFileTypes: true }).filter((e) => !LEFTOVERS.has(e.name))
    .flatMap((e) => (e.isDirectory() ? filesUnder(`${rel}/${e.name}`) : [`${rel}/${e.name}`]));
}

/** Path, tab, sha256 of the bytes, one line per file in path order; and the
 *  sha256 of those lines. */
export function hashFiles(paths) {
  const files = Object.fromEntries([...paths].sort().map((p) => [p, sha(readFileSync(join(REPO, p)))]));
  return { sha256: sha(Object.entries(files).map(([p, h]) => `${p}\t${h}\n`).join("")), files };
}

export const hashMethod = () => hashFiles(METHOD_FILES);

/** The answer key and every file of every case it names. */
export function hashHeldOut(key = HELD_OUT) {
  const raw = JSON.parse(readFileSync(join(REPO, key), "utf-8"));
  return hashFiles([key, ...raw.cases.flatMap((c) => filesUnder(c.root))]);
}

export const readProtocol = () => (existsSync(join(REPO, PROTOCOL)) ? JSON.parse(readFileSync(join(REPO, PROTOCOL), "utf-8")) : null);

/** What no longer matches the freeze, as sentences. A change is allowed only
 *  when `laterChanges` names the file with a reason and an effect. */
export function protocolProblems(protocol) {
  const { freeze, laterChanges = [] } = protocol;
  if (!freeze?.method) return [];
  const declared = new Set(laterChanges.filter((c) => c.file && c.reason && c.effect).map((c) => c.file));
  const against = (what, was, now) => [...new Set([...Object.keys(was.files), ...Object.keys(now.files)])].sort()
    .filter((f) => was.files[f] !== now.files[f] && !declared.has(f))
    .map((f) => `${what}: ${f} ${!now.files[f] ? "is gone" : !was.files[f] ? "was added" : "changed"} since the freeze and no later change declares it`);
  return [
    ...against("method", freeze.method, hashMethod()),
    ...(freeze.heldOut && existsSync(join(REPO, HELD_OUT)) ? against("held-out set", freeze.heldOut, hashHeldOut()) : []),
  ];
}
