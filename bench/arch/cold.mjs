// One cold trial: a fresh Node process parses a project and builds its model
// once, then says how long each half took. Started by timing.mjs, which times
// the whole process from outside.

import { performance } from "node:perf_hooks";
import { derive, parseProject } from "./pipeline.mjs";

const root = process.argv[2];
if (!root) { process.stderr.write("usage: cold.mjs <project copy>\n"); process.exit(2); }
const t0 = performance.now();
const { envelope } = parseProject(root);
const t1 = performance.now();
derive(envelope, root);
const t2 = performance.now();
process.stdout.write(JSON.stringify({ parse: t1 - t0, model: t2 - t1 }));
