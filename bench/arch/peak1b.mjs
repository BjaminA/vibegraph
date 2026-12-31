// One fresh process: read one project's facts from a file, build the view once
// with one method (or with none, for the floor), and say the most memory the
// process ever held. Started by timing1b.mjs.

import { readFileSync } from "node:fs";
import { buildCandidates } from "../../src/server/arch_candidates.ts";
import { leidenPartition } from "./leiden.mjs";

const [file, method] = process.argv.slice(2);
if (!file || !["none", "simple", "leiden"].includes(method)) { process.stderr.write("usage: peak1b.mjs <facts.json> none|simple|leiden\n"); process.exit(2); }
const facts = JSON.parse(readFileSync(file, "utf-8"));
if (method !== "none") buildCandidates(facts, method === "leiden" ? { partition: leidenPartition() } : {});
process.stdout.write(JSON.stringify({ peakKb: process.resourceUsage().maxRSS }));
