// `vibegraph-knowledge architecture` — M-ARCH.4/.5 (PLAN-M-ARCH.md).
//
// Without a flag: zero tokens. Builds the architecture model from the code
// (plus `.vibegraph/architecture.json`, what a person stated) and writes the
// three files (scripts/arch_artifacts.mjs).
//
// --propose SPENDS TOKENS, once: the model is shown the derived model, the
// deployment facts (src/server/infra_manifests.ts, line by line) and the
// project's doc lines, and may propose groups / names / a primary path / a
// narrative. The reply is grounded by the same function the server uses
// (arch_propose.ts parseProposal): citations not shown are dropped, uncited
// items are INFERRED, invented nodes are refused. It is stored PENDING and
// drawn ghosted. --ratify / --reject decide it: whoever runs the command is
// the human, and the command says so in what it prints.
//
// The spawn is the classify spawn (classify.mjs spawnClassifier): no MCP, no
// write tools, `VG_CLAUDE_BIN` stubbable.
import { declaredTopology } from "../../src/server/arch_label_drift.ts";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { renderArchSvg } from "../../src/server/arch_svg.ts";
import { ARCH_LENSES } from "../../src/webview/system/archLayout.ts";
import { applyArchStore, loadArchStore, ratifyProposal, rejectProposal, saveArchStore, proposalGate } from "../../src/server/arch_store.ts";
import { buildProposePrompt, docExcerpts, parseProposal } from "../../src/server/arch_propose.ts";
import { archBaseline, archDrift } from "../../src/server/arch_drift.ts";
import { readInfraManifests } from "../../src/server/infra_manifests.ts";
import { savedHostLines, savedHostObservation } from "../../src/server/host_saved.ts";
import { compareHost, deployStarts } from "../../src/server/host_observed.ts";
import { exposureFor } from "./exposure.mjs";
import { buildServiceInventory } from "../../src/server/service_inventory.ts";
import { loadPlan } from "../../src/server/plan_store.ts";
import { reconcilePlan } from "../../src/server/plan_reconcile.ts";
import { seedArchFromPlan } from "../../src/server/plan_arch_seed.ts";
import { regroupFromFacts } from "../../src/server/arch_regroup.ts";
import { spawnClassifier } from "./classify.mjs";
import { isLifted } from "./autonomous.mjs";
import { repositoryFor, writeArchArtifacts } from "../arch_artifacts.mjs";
import { deriveThreadCalls } from "../../src/webview/system/threadInteraction.ts";
import { cliPath } from "./winpath.mjs";
import { evidenceOf, evidenceShort } from "../../src/server/evidence_check.ts";
import { inSessionAutonomous } from "../../src/server/autonomy.ts";
import { whoDecidesText } from "../../src/server/autonomy.ts";

/** The stated primary path against the observation `host` last saved (never
 *  probed here): an entry whose process the host saw not running. */
function statedPathOnHost(absRoot, envl) {
  const obs = savedHostObservation(absRoot);
  const primaryPath = loadArchStore(absRoot).primaryPath ?? [];
  if (!obs || !primaryPath.length) return [];
  const fileOf = (id) => (envl.entryPoints ?? []).find((e) => e.id === id)?.file;
  let listeners = [];
  try { listeners = exposureFor(absRoot, envl).listeners; } catch { listeners = []; }
  return compareHost(obs, listeners, deployStarts(readInfraManifests(absRoot).facts), () => null, { primaryPath, fileOf })
    .filter((f) => f.kind === "stated-path-stale")
    .map((f) => ({ ...f, evidence: [...f.evidence, `from the observation saved in .vibegraph/host.json; run \`host\` again for a fresh one`] }));
}

export function runArchitecture({ root, out, envelope, pipeline, commit, tool, action = null, replyFile, dryRun = false, model, guidance, archify = false, force = false, env = process.env, svgLens = null, json = false, anyway = false }) {
  const absRoot = resolve(cliPath(root));
  const lines = [];
  const messages = [];
  if (action === "svg" && !ARCH_LENSES.includes(svgLens)) return { lines, messages: [`--svg takes one of ${ARCH_LENSES.join(", ")}`], exitCode: 2 };
  const { envelope: envl, parseErrors } = loadEnvelope(absRoot, envelope, pipeline ?? {}, action === "svg" ? { cache: true } : undefined);
  if (Object.keys(parseErrors ?? {}).length) messages.push(`parse errors (those files carry no IR): ${Object.keys(parseErrors).join(", ")}`);
  const stack = buildStackIndex(envl, absRoot);
  const crossings = buildCrossingIndex(envl);
  const derived = archModelForEnvelope(envl, stack, crossings, absRoot, undefined, { applyStore: false });
  let exitCode = 0;

  // 2026-10-26: the map as one SVG for the Claude Code pane (arch_svg.ts); writes nothing
  if (action === "svg") {
    const r = renderArchSvg(applyArchStore(derived, loadArchStore(absRoot), absRoot), svgLens);
    lines.push(json ? JSON.stringify(r, null, 2) : (r.svg ?? r.summaryMd));
    if (r.note && !json) messages.push(`note: ${r.note}`);
    return { lines, messages, exitCode: 0 };
  }
  const plan = loadPlan(absRoot);
  const driftNow = () => archDrift(applyArchStore(derived, loadArchStore(absRoot)), loadArchStore(absRoot), readInfraManifests(absRoot).facts, plan, declaredTopology(absRoot), inSessionAutonomous(absRoot));

  if (action === "drift") {
    // 2026-10-05 — zero tokens: what moved since the groups were ratified.
    // 2026-10-29: and the stated primary path against what `host` last saw
    const stale = statedPathOnHost(absRoot, envl);
    const d = driftNow();
    if (!d) {
      lines.push("no groups are ratified yet — there is nothing to drift from");
      for (const f of stale) lines.push(`  ${f.title}`, ...f.evidence.map((e) => `    ${e}`));
      return { lines, messages, exitCode: stale.length ? 1 : 0 };
    }
    lines.push(`drift since ${d.since}: ${d.level}`);
    for (const r of d.reasons) lines.push(`  ${r}`);
    for (const f of stale) lines.push(`  ${f.title}`, ...f.evidence.map((e) => `    ${e}`));
    if (d.idOnly?.length) lines.push(`  note: ${d.idOnly.length} of ${loadArchStore(absRoot).groups.length} stated groups hold their boxes by id only, with no match rule (${d.idOnly.slice(0, 6).join(", ")}${d.idOnly.length > 6 ? ", …" : ""}): a box renamed later leaves them; a box split from one of theirs stays. To hold them by the fact each was formed on: \`architecture --regroup --force\` (zero tokens), then a person ratifies`);
    if (d.level === "substantial") lines.push(`re-form the groups from facts: vibegraph-knowledge architecture --regroup (zero tokens), or --update (spends tokens; extends the ratified groups); ${whoDecidesText(inSessionAutonomous(absRoot), "a person ratifies either", "you ratify either (autonomous mode)")}`);
    return { lines, messages, exitCode: d.level === "substantial" ? 2 : d.level === "minor" || stale.length ? 1 : 0 };
  }

  if (action === "propose" || action === "update") {
    const infra = readInfraManifests(absRoot);
    const facts = infra.facts;
    const docs = docExcerpts(absRoot, derived);
    const services = buildServiceInventory(envl, stack, absRoot, infra);
    // The same gate as the live server (arch_store proposalGate): a pending
    // draft is only revised, ratified groups need --force to re-propose, and
    // an update needs ratified groups and a map that moved from them.
    const current = loadArchStore(absRoot);
    const pending = current.proposal;
    const drift = action === "update" ? driftNow() : null;
    const gate = proposalGate(current, action === "update" ? { update: { drifted: !!drift && drift.level !== "none" } } : { modify: !!guidance, force });
    // 2026-10-29: a dry run spawns nothing, so it shows the evidence a run would
    // be given even when the gate would refuse the run, and says so
    if (!gate.allowed && !dryRun) return { lines, messages: [...messages, gate.reason], exitCode: 1 };
    const update = action === "update" && drift ? { groups: current.groups, drift } : undefined;
    const prompt = buildProposePrompt(derived, facts, docs, guidance ? { previous: pending, guidance } : undefined, { plan, update, services, host: savedHostLines(absRoot, facts) });
    if (dryRun) {
      lines.push(prompt);
      if (!gate.allowed) messages.push(`note: a real run would be refused: ${gate.reason}`);
      return { lines, messages, exitCode: 0 };
    }
    let text;
    let label = "saved reply";
    if (replyFile) {
      // autonomous mode in a session: the agent's reply spends tokens as a spawn would, so the same evidence gate
      const short = anyway || !inSessionAutonomous(absRoot, env) ? null : evidenceShort(evidenceOf(absRoot, envl, facts.length));
      if (short) return { lines, messages: [...messages, ...short], exitCode: 4 };
      text = readFileSync(resolve(replyFile), "utf-8");
    } else {
      // 2026-11-03 (M-DECLARED.2): count what the model will be given first (evidence_check.ts)
      const short = anyway ? null : evidenceShort(evidenceOf(absRoot, envl, facts.length));
      if (short) return { lines, messages: [...messages, ...short], exitCode: 4 };
      messages.push(`asking a model (this spends tokens): ${facts.length} deployment facts, ${docs.length} doc lines, ${derived.nodes.length} boxes`);
      const r = spawnClassifier({ prompt, model, cwd: absRoot, env });
      if (!r.ok) return { lines, messages: [...messages, r.error], exitCode: 3 };
      text = r.text;
      label = r.model;
    }
    const parsed = parseProposal(text, derived, facts, docs, { model: label, plan, services, ...(update ? { update } : {}) });
    if (!parsed.proposal) return { lines, messages: [...messages, parsed.error ?? "the reply was not a usable proposal"], exitCode: 3 };
    const store = loadArchStore(absRoot);
    store.proposal = parsed.proposal;
    saveArchStore(absRoot, store);
    const p = parsed.proposal;
    lines.push(`proposal from ${p.model}, PENDING in .vibegraph/architecture.json:`);
    for (const g of p.groups) lines.push(`  group ${g.id} (${g.kind}) "${g.label}"${g.wraps.length ? ` wraps ${g.wraps.join(", ")}` : ""}${g.match?.length ? ` · rules: ${JSON.stringify(g.match)}` : ""}${g.planned ? ` · planned: ${g.planned}` : ""} — ${g.evidence.length ? `evidence ${g.evidence.join(", ")}` : "INFERRED, no evidence"}`);
    for (const [id, n] of Object.entries(p.names)) lines.push(`  name ${id} → "${n.label}" — ${n.evidence.length ? `evidence ${n.evidence.join(", ")}` : "INFERRED"}`);
    if (p.primaryPath) lines.push(`  start here: ${p.primaryPath.entryPoints.join(", ")}`);
    if (p.narrative) lines.push(`  ${p.narrative}`);
    for (const r of p.refused) lines.push(`  refused ${r.item}: ${r.reason}`);
    lines.push("decide it: --ratify makes it stated, --reject drops it");
  } else if (action === "seed-plan") {
    // 2026-10-01 — groups read off the plan, as a PENDING proposal (zero tokens).
    const plan = loadPlan(absRoot);
    if (!plan) return { lines, messages: [...messages, "no plan (.vibegraph/plan.json) to seed from"], exitCode: 1 };
    const rec = reconcilePlan(plan, envl, stack, absRoot);
    const r = seedArchFromPlan(plan, rec, derived, loadArchStore(absRoot), { force, project: basename(absRoot) });
    if (r.error) return { lines, messages: [...messages, r.error], exitCode: 1 };
    saveArchStore(absRoot, r.store);
    lines.push(...r.lines);
  } else if (action === "regroup") {
    // 2026-10-06 (M12) — groups re-formed from facts, PENDING (zero tokens).
    const d = driftNow();
    const r = regroupFromFacts(derived, loadArchStore(absRoot), { force, drifted: !!d && d.level === "substantial" });
    if (r.error) return { lines, messages: [...messages, r.error], exitCode: 1 };
    saveArchStore(absRoot, r.store);
    lines.push(...r.lines);
  } else if (action === "ratify" || action === "reject") {
    const store = loadArchStore(absRoot);
    if (!store.proposal) {
      messages.push("there is no pending architecture proposal to decide");
      exitCode = 1;
    } else {
      if (action === "ratify") {
        // The drift baseline: the map with the just-ratified groups on it.
        const next = isLifted() ? ratifyProposal(store, { who: "agent", via: "autonomous" }) : ratifyProposal(store);
        next.baseline = archBaseline(applyArchStore(derived, next), readInfraManifests(absRoot).facts, plan);
        saveArchStore(absRoot, next);
      } else saveArchStore(absRoot, rejectProposal(store));
      lines.push(action === "ratify"
        ? `ratified: the proposal from ${store.proposal.model} is now STATED in .vibegraph/architecture.json (by whoever ran this command)`
        : `rejected: the proposal from ${store.proposal.model} is dropped`);
    }
  }

  const arch = applyArchStore(derived, loadArchStore(absRoot), absRoot);
  const outDir = resolve(out ?? join(absRoot, ".vibegraph", "architecture-map"));
  mkdirSync(outDir, { recursive: true });
  const written = writeArchArtifacts(arch, {
    write: (rel, text) => { const p = join(outDir, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); },
    title: basename(absRoot), commit, tool, repository: repositoryFor(absRoot), archify,
    envelope: envl, threadGraph: deriveThreadCalls(envl.threads, envl.entryPoints, crossings),
  });
  lines.push(`wrote ${written.join(", ")} to ${outDir}: ${arch.nodes.length} boxes, ${arch.edges.length} edges, ${arch.groups.length} groups${arch.proposal ? " (a proposal is pending)" : ""}`);
  return { lines, messages, exitCode };
}
