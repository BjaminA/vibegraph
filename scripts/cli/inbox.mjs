// `inbox` — every decision that waits for a person, in one list (2026-10-06,
// direction review M11): plan proposals, a proposed objective, rule changes,
// rules an agent stated, a groups proposal, scopes, skill and spec drafts, and
// questions at the cap. `inbox agree|reject <id>…` decides them through each
// store's own operation — a person's step, refused when Claude Code runs it.
// Zero tokens.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { cliPath } from "./winpath.mjs";
import { buildInbox, decideInbox } from "../../src/server/inbox.ts";
import { personName } from "../../src/server/person.ts";
import { isLifted } from "./autonomous.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";
import { DOOR_WORDS } from "../../src/shared/decision_door.ts";
import { PANE_ONLY, PANE_VIA_ENV } from "./actor.mjs";

export const INBOX_USAGE = `inbox [--json] [--sensors] | inbox agree|reject <id>… | inbox agree|reject --kind <kind>   [--root <dir>]
                                  every decision waiting for a person — plan proposals, rule changes, rules an agent
                                  stated, groups, scopes, skill and spec drafts — and agree / reject (a person's step).
                                  Listing reads .vibegraph/ only; --sensors also parses the code (drift, regrouping).
                                  agree|reject <id> --expect <stamp> refuses an item that changed since it was listed
                                  (each item's stamp is in --json); --json on a decision prints the results`;

// above this many plan proposals, the listing groups them into one line
export const PLAN_GROUP = 5;

// the kinds whose decision reads the code's map (inbox.ts decideInbox)
const NEEDS_MAP = new Set(["regroup", "groups", "brief", "sensor", "direction"]);

// the derived map and the plan reconcile — the sensors read both; ratifying
// groups records what the map holds now, as architecture --ratify does
async function mapFor(root) {
    const { loadEnvelope } = await import("../quality_check.mjs");
    const { pipelineHere } = await import("./pipeline.mjs");
    const { buildStackIndex } = await import("../../src/server/stack.ts");
    const { buildCrossingIndex } = await import("../../src/server/crossings.ts");
    const { archModelForEnvelope } = await import("../../src/server/arch_envelope.ts");
    const { applyArchStore } = await import("../../src/server/arch_store.ts");
    const { archBaseline } = await import("../../src/server/arch_drift.ts");
    const { readInfraManifests } = await import("../../src/server/infra_manifests.ts");
    const { loadPlan } = await import("../../src/server/plan_store.ts");
    const { reconcilePlan } = await import("../../src/server/plan_reconcile.ts");
    const { staleBriefLines, pendingBriefReview } = await import("../../src/server/brief_inputs.ts");
    const { censusAt } = await import("../../src/server/project_direction.ts");
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    const stack = buildStackIndex(envelope, root);
    const model = archModelForEnvelope(envelope, stack, buildCrossingIndex(envelope), root, undefined, { applyStore: false });
    const plan = loadPlan(root);
    return {
      model,
      rec: () => { const p = loadPlan(root); return p ? reconcilePlan(p, envelope, stack, root) : null; },
      briefStale: () => { try { return staleBriefLines(root, archModelForEnvelope(envelope, stack, buildCrossingIndex(envelope), root)); } catch { return []; } },
      briefReview: () => { try { return pendingBriefReview(root, archModelForEnvelope(envelope, stack, buildCrossingIndex(envelope), root)); } catch { return []; } },
      archBaseline: (store) => archBaseline(applyArchStore(model, store), readInfraManifests(root).facts, plan),
      census: () => censusAt(root, { stack, model, files: envelope.files }),
    };
}

export async function runInbox(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" }, json: { type: "boolean" }, kind: { type: "string" }, quick: { type: "boolean" }, sensors: { type: "boolean" }, via: { type: "string" }, expect: { type: "string" } } }); }
  catch (e) { return { exitCode: 2, text: `${e.message}\n\nusage: vibegraph-knowledge ${INBOX_USAGE}\n` }; }
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const [sub, ...ids] = parsed.positionals;
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  // 2026-10-26: the door. `--via pane` comes from the VibeGraph pane with its
  // marker (actor.mjs, which main.mjs consulted before this ran); anything else
  // decided here was decided in a terminal (or a person's own script)
  const via = isLifted() ? "autonomous" : parsed.values.via === undefined ? "terminal" : parsed.values.via;
  if (via !== "terminal" && !(via === "autonomous" && isLifted()) && (via !== "pane" || process.env[PANE_VIA_ENV] !== "pane")) return done(`refused: ${via === "pane" ? PANE_ONLY : "--via takes only `pane`, which the VibeGraph pane sends"}`, 2);
  // 2026-10-07 (field report: `inbox` took over two minutes in a pipeline that
  // only listed decisions) — listing reads .vibegraph/ alone; the sensors that
  // read the code's map (drift, regroup) parse the project, so they run with
  // --sensors, or when a decision needs the map (2026-10-26: only those kinds,
  // or an --expect stamp taken with the map).
  const deciding = sub === "agree" || sub === "reject";
  const kindOf = (id) => (id === "regroup" ? "regroup" : id.split(":")[0]);
  const needsMap = parsed.values.sensors || (deciding && ((parsed.values.kind && NEEDS_MAP.has(parsed.values.kind)) || ids.some((id) => NEEDS_MAP.has(kindOf(id))) || parsed.values.expect?.startsWith("s")));
  let map = null;
  if (needsMap && !parsed.values.quick) {
    try { map = await mapFor(root); }
    catch (e) { process.stderr.write(`inbox: the code's map could not be built (${e.message}) — the sensors that read it are off\n`); }
  }
  const items = buildInbox(root, map ? { model: map.model, rec: map.rec(), briefStale: map.briefStale(), briefReview: map.briefReview() } : {});
  const who = isLifted() ? "agent" : personName(root);
  if (!sub || sub === "list") {
    if (parsed.values.json) return done(JSON.stringify({ person: who, items }, null, 2));
    const decidable = items.filter((i) => i.decidable);
    if (!items.length) return done("Nothing waits for a decision.");
    const lines = [`${decidable.length} decision${decidable.length === 1 ? " waits" : "s wait"} ${whoDecidesText(inSessionAutonomous(root), "for a person", "for you (autonomous mode: the plan's objective and a change to a rule in force stay a person's)")}${items.length > decidable.length ? ` (and ${items.length - decidable.length} to look at)` : ""}:`, ""];
    // 2026-12-04 (plan feedback 12: 33 of 46 lines were plan proposals, one a
    // line): more than PLAN_GROUP of them are one line here, pointing at
    // `plan review`; `inbox --kind plan` (or --json) lists each
    const planItems = items.filter((i) => i.kind === "plan");
    const group = !parsed.values.kind && planItems.length > PLAN_GROUP;
    const shownItems = parsed.values.kind ? items.filter((i) => i.kind === parsed.values.kind) : items;
    let grouped = false;
    for (const i of shownItems) {
      if (group && i.kind === "plan") {
        if (grouped) continue;
        grouped = true;
        lines.push(`• plan: ${planItems.length} proposals → \`vibegraph-knowledge plan review\` (each with its change; \`plan review --agree all\` takes them all)`);
        lines.push(`    ${planItems.slice(0, 3).map((x) => x.id.replace(/^plan:/, "")).join(", ")}, +${planItems.length - 3} more — \`inbox --kind plan\` lists each`);
        continue;
      }
      lines.push(`${i.decidable ? "•" : "·"} ${i.id} — ${i.title}`);
      for (const d of i.detail.slice(0, 4)) lines.push(`    ${d}`);
    }
    lines.push("", "decide: vibegraph-knowledge inbox agree <id>… | inbox reject <id>…  (or --kind <kind> for every item of one kind)");
    if (!map) lines.push("(the checks that read the code — drift, regrouping — were not run: `inbox --sensors` parses the project for them)");
    return done(lines.join("\n"), decidable.length ? 1 : 0);
  }
  if (sub !== "agree" && sub !== "reject") return done(`usage: vibegraph-knowledge ${INBOX_USAGE}`, 2);
  const chosen = parsed.values.kind ? items.filter((i) => i.decidable && i.kind === parsed.values.kind).map((i) => i.id) : ids;
  if (!chosen.length) return done(parsed.values.kind ? `nothing of kind ${parsed.values.kind} waits` : `usage: vibegraph-knowledge inbox ${sub} <id>…`, parsed.values.kind ? 0 : 2);
  // 2026-10-26: the person decides on what they were shown. An item that
  // changed since it was listed (Claude edited the proposal meanwhile) is refused
  if (parsed.values.expect !== undefined) {
    if (chosen.length !== 1 || parsed.values.kind) return done("--expect takes exactly one id", 2);
    const shown = parsed.values.expect.startsWith("s") ? items : map ? buildInbox(root, {}) : items;
    const now = shown.find((i) => i.id === chosen[0]);
    const why = parsed.values.expect.startsWith("s") && !map ? "the item was listed with the code's map, which could not be built now to check it" : !now ? `${chosen[0]} no longer waits for a decision` : now.stamp !== parsed.values.expect ? `${chosen[0]} changed since it was listed: look at it again before deciding` : null;
    if (why) return parsed.values.json ? done(JSON.stringify({ who, via, results: [{ id: chosen[0], ok: false, detail: why, stale: true }] }, null, 2), 1) : done(`refused: ${why}`, 1);
  }
  const results = [];
  for (const id of chosen) {
    const r = decideInbox(root, id, sub, { who, via, ...(map ? { archBaseline: map.archBaseline, model: map.model, rec: map.rec(), census: map.census } : {}) });
    results.push({ id, ...r });
  }
  const failed = results.filter((r) => !r.ok).length;
  if (parsed.values.json) return done(JSON.stringify({ who, via, results }, null, 2), failed ? 1 : 0);
  const out = results.map((r) => `${r.ok ? "✓" : "✗"} ${r.id}: ${r.detail}`);
  out.push(`(decided by ${who} ${DOOR_WORDS[via]})`);
  return done(out.join("\n"), failed ? 1 : 0);
}
