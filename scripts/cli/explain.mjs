// `explain` (2026-12-08, PLAN-M-EXPLAIN E8): how this project is set up, as
// one page a person can read, written with no model (explain_page.ts).
//   explain [--subsystem <folder>] [--md | --html | --json | --terms | --compare <file>] [--out <file>]
// Markdown by default, to stdout unless --out names a file. `--terms` is the
// page counted by its terms of describe-vocabulary.json; `--compare` sets this
// project's terms beside another's (a saved `--terms` or `--json`).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { explainInputs } from "../../src/server/explain_inputs.ts";
import { buildExplain, explainMarkdown } from "../../src/server/explain_page.ts";
import { explainHtml } from "../../src/server/explain_html.ts";
import { asProfile, compareProfiles, comparisonMarkdown, profileOf } from "../../src/shared/describe_profile.ts";
import { cliPath } from "./winpath.mjs";

export const EXPLAIN_USAGE = "explain [--subsystem <folder>] [--md | --html | --json | --terms | --compare <file>] [--out <file>] [--root <dir>]";

export function runExplain(args, { now = new Date() } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: false, options: {
      root: { type: "string" }, subsystem: { type: "string" }, md: { type: "boolean" }, html: { type: "boolean" }, json: { type: "boolean" },
      terms: { type: "boolean" }, compare: { type: "string" }, out: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${EXPLAIN_USAGE}\n` }; }
  const v = parsed.values;
  if ([v.md, v.html, v.json, v.terms, v.compare].filter(Boolean).length > 1) return { exitCode: 2, text: "choose one of --md, --html, --json, --terms, --compare\n" };
  let other = null;
  if (v.compare) {
    try { other = asProfile(JSON.parse(readFileSync(resolve(cliPath(v.compare)), "utf8"))); } catch (e) { return { exitCode: 2, text: `could not read ${v.compare}: ${e.message}\n` }; }
    if ("error" in other) return { exitCode: 2, text: `${v.compare}: ${other.error}\n` };
  }
  const root = resolve(cliPath(v.root ?? "."));
  let env;
  try { env = loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope; } catch (e) { return { exitCode: 3, text: `could not parse the project: ${e.message}\n` }; }
  const stack = buildStackIndex(env, root);
  const model = archModelForEnvelope(env, stack, buildCrossingIndex(env), root);
  const inputs = explainInputs(root, basename(root), env, stack, model);
  const page = buildExplain(inputs, { subsystem: v.subsystem ?? null, now });
  if ("error" in page) return { exitCode: 1, text: `${page.error}\n` };
  let text;
  if (other) {
    const mine = profileOf(page), cmp = compareProfiles(mine, other);
    if (cmp.error) return { exitCode: 1, text: `${cmp.error}\n` };
    text = comparisonMarkdown(cmp, mine, other);
  } else if (v.terms) text = JSON.stringify(profileOf(page), null, 2) + "\n";
  else text = v.json ? JSON.stringify(page, null, 2) + "\n" : v.html ? explainHtml(page, inputs.model) : explainMarkdown(page);
  if (!v.out) return { exitCode: 0, text };
  const out = resolve(cliPath(v.out));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  return { exitCode: 0, text: `wrote ${out}: ${page.sections.length} sections, ${Object.entries(page.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ")}\n` };
}
