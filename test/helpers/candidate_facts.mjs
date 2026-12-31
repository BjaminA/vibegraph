// A hand-made project for the candidate components (RoadmapV2 1B), for rules
// no fixture isolates, and the runs of both methods on every fixture project.
// Used by the arch_candidates test files.
import { join } from "node:path";
import { loadAnswers } from "../../bench/arch/answers.mjs";
import { leidenPartition } from "../../bench/arch/leiden.mjs";
import { factsFor } from "../../bench/arch/methods1b.mjs";
import { REPO, derive, parseProject, withCopy } from "../../bench/arch/pipeline.mjs";
import { buildCandidates } from "../../src/server/arch_candidates.ts";

/** Every fixture project of the three keys, and this repository's own src/, by
 *  id: its facts and the runs of both methods. The held-out labels are not read. */
export function everyProject() {
  const every = new Map();
  const roots = ["answers.v1.json", "dev.v1.json", "holdout.v1.json"].flatMap((key) => loadAnswers(join(REPO, "bench/arch", key)).map((c) => [c.id, c.root]));
  for (const [id, root] of [...roots, ["src", "src"]]) {
    withCopy(root, (copy) => {
      const parsed = parseProject(copy), f = factsFor(parsed, derive(parsed.envelope, copy), copy);
      every.set(id, { root, facts: f, runs: [buildCandidates(f), buildCandidates(f, { partition: leidenPartition() })] });
    });
  }
  return every;
}

/** files: { "a.ts": { f: ["b.ts:g"], … } }, each function and what it calls. */
export function facts(files, extra = {}) {
  const irs = {}, imports = [];
  for (const [file, fns] of Object.entries(files)) {
    const nodes = [], edges = [];
    let line = 1;
    for (const [name, calls] of Object.entries(fns)) {
      nodes.push({ id: `module/${name}.fn`, type: "function_def", name, line: line++, parentId: null });
      calls.forEach((c, i) => {
        const [to, fn] = c.split(":"), id = `module/${name}.fn/call@${i}`;
        nodes.push({ id, type: "call", funcName: fn, line: line++, parentId: `module/${name}.fn` });
        edges.push({ source: id, target: `module/${fn}.fn`, type: "reference", ...(to === file ? {} : { targetFile: to }) });
      });
    }
    irs[file] = { language: "typescript", nodes, edges };
  }
  return { files: irs, entryPoints: [], imports, crossings: { all: [] }, tables: [], fileFamilies: [], wrappers: [], generated: [], notCovered: [], ...extra };
}
export const built = (f, opts) => buildCandidates(f, opts).view;
/** One read or write of a table, on the first line of a function. */
export const op = (file, fn) => ({ file, nodeId: `module/${fn}.fn`, line: 1, store: null });
