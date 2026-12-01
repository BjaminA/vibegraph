// h016 decision 2 (2026-11-19): every census candidate on a checked-out tree,
// with and without its checks. Zero tokens; nothing of the tree is run.
//   node --experimental-strip-types bench/census_dump.mjs <VibeGraph checkout> <tree>
const [vg, tree] = process.argv.slice(2);
const { loadEnvelope } = await import(vg + "/scripts/quality_check.mjs");
const { pipelineHere } = await import(vg + "/scripts/cli/pipeline.mjs");
const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
const { buildCrossingIndex } = await import(vg + "/src/server/crossings.ts");
const { archModelForEnvelope } = await import(vg + "/src/server/arch_envelope.ts");
const { censusAt } = await import(vg + "/src/server/project_direction.ts");
const { envelope: env } = loadEnvelope(tree, null, pipelineHere(tree), { cache: true });
const stack = buildStackIndex(env, tree);
const model = archModelForEnvelope(env, stack, buildCrossingIndex(env), tree, undefined, { applyStore: false });
const cands = censusAt(tree, { stack, model, files: env.files });
const funnels = stack.tools.filter((t) => t.origin === "project" && t.home).length;
process.stdout.write(JSON.stringify({ files: Object.keys(env.files).length, funnels,
  thirdParty: stack.tools.filter((t) => t.origin === "third-party").length,
  candidates: cands.map((c) => ({ basis: c.basis, text: c.text, verb: c.check?.rule ?? null })) }) + "\n");
