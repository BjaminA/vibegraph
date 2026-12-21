// `plan draft --from <url|file>…` (2026-09-30): SPENDS TOKENS (one model call)
// and fetches the --from URLs. The plan's objective, the plan so far, every
// ratified software spec and the documents go to a model; its operations pass
// the citation gate (src/server/plan_draft.ts) and land PROPOSED — a person
// agrees to each. --dry-run prints the prompt and spends nothing; --reply uses
// a saved reply.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { spawnClassifier } from "./classify.mjs";
import { readFrom } from "./software.mjs";
import { cacheDirFor } from "../cache_dir.mjs";
import { loadPlan, savePlan } from "../../src/server/plan_store.ts";
import { autonomousMode } from "../../src/server/autonomy.ts";
import { ratifiedSpecs, readSources } from "../../src/server/software_store.ts";
import { buildPlanDraftPrompt, planDraftOutcome, planRoom } from "../../src/server/plan_draft.ts";
import { PLAN_CAPS } from "../../src/shared/plan_types.ts";
import { existsSync } from "node:fs";

/** The first heading or sentence of the first local document named: a starting
 *  objective for a person to edit (zero tokens; a URL is not fetched for it). */
function objectiveGuess(root, refs) {
  for (const ref of refs) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref)) continue;
    const file = resolve(root, ref);
    if (!existsSync(file)) continue;
    let text = "";
    try { text = readFileSync(file, "utf-8").slice(0, 20_000); } catch { continue; }
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const heading = lines.find((l) => /^#{1,2}\s+\S/.test(l));
    const sentence = lines.find((l) => !/^[#>*|`-]/.test(l) && l.length > 30);
    const pick = (sentence ?? heading ?? "").replace(/^#+\s*/, "").replace(/\s+/g, " ");
    const one = (pick.match(/^.*?[.!?](\s|$)/)?.[0] ?? pick).trim();
    if (one) return { text: one.slice(0, PLAN_CAPS.objective), from: ref };
  }
  return null;
}
import { textSources } from "../../src/server/sources.ts";
import { unconfirmedNote } from "../../src/server/doc_trust.ts";
import { cliPath } from "./winpath.mjs";
import { givenRootFlag } from "./root_arg.mjs";
import { projectProse, projectKnowledge, DIRECTION_HINT } from "./project_prose.mjs";

export async function runPlanDraft(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, from: { type: "string", multiple: true }, hint: { type: "string" },
      model: { type: "string" }, "dry-run": { type: "boolean" }, reply: { type: "string" }, direction: { type: "boolean" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\n` }; }
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const plan = loadPlan(root);
  // a person starts a plan; a draft goes into one. Said with both ways in, so
  // a session does not reach for `plan init "placeholder"` (the live run did).
  // 2026-12-04 (plan feedback 12): with a ready command, its objective a
  // zero-token guess from the documents named, for the person to edit and run.
  if (!plan) {
    const guess = objectiveGuess(root, parsed.values.from ?? []);
    // 2026-12-21: in autonomous mode starting the plan is the agent's step
    const auto = autonomousMode(root);
    return done([
      `no plan yet, and starting one is ${auto ? "yours (autonomous mode)" : "a person's step"}: \`vibegraph-knowledge plan observe\` (from the code, zero tokens — the objective is left for ${parsed.values.direction ? "this draft" : "a draft"}) or \`vibegraph-knowledge plan init "<objective>"\`; then run this again — nothing was spent`,
      ...(guess ? [`a starting objective, read from ${guess.from} (a guess — edit it, then ${auto ? "run it" : "a person runs it"}):`, `  vibegraph plan init ${JSON.stringify(guess.text)}`] : []),
    ].join("\n"), 1);
  }
  // 2026-12-04 (plan feedback 9): a direction draft proposes principles as
  // planned rules, which share the rules cap — say so BEFORE spending
  if (parsed.values.direction && planRoom(plan).policies === 0) {
    return done(`refused before spending: the plan holds ${PLAN_CAPS.policies} rules (the cap), and a direction draft proposes its principles as rules — it would add none. Drop or promote some first (\`plan review\` lists them), then run this again`, 1);
  }
  const docs = [];
  for (const ref of parsed.values.from ?? []) {
    const r = await readFrom(ref, root);
    if (r.error) return done(`could not read ${r.error}`, 1);
    docs.push({ ref, text: r.text });
  }
  // M2: the project's own prose, read here — no fetch, nothing outside the project
  if (parsed.values.direction) docs.push(...projectProse(root), ...projectKnowledge(root));
  const specs = ratifiedSpecs(root);
  // 2026-10-27: the project's own documents count once a person confirms them (doc_trust.ts)
  const unconfirmed = parsed.values.direction ? unconfirmedNote(root) : null;
  if (!docs.length && !specs.length) return done(`plan draft needs --from <docs>${parsed.values.direction ? ` (${unconfirmed ?? "the project has no README, CLAUDE.md, HANDOVER.md, docs/ or commits to read"})` : ""} (or a ratified software spec to plan with)`, 2);
  const room = planRoom(plan).policies;
  const roomHint = parsed.values.direction && room < 7 ? `The plan has room for ${room} more rule(s): propose at most ${room} principle(s).` : "";
  const hint = parsed.values.direction ? [DIRECTION_HINT, roomHint, parsed.values.hint].filter(Boolean).join(" ") : parsed.values.hint;
  const prompt = buildPlanDraftPrompt(plan, specs, docs, hint);
  if (parsed.values["dry-run"]) return done(`(dry run — nothing spent, nothing saved)\n\n${prompt}`);
  let reply;
  if (parsed.values.reply) reply = readFileSync(resolve(parsed.values.reply), "utf-8");
  else {
    const r = spawnClassifier({ prompt, model: parsed.values.model, cwd: root });
    if (!r.ok) return done(`the model could not be run: ${r.error}`, 3);
    reply = r.text;
  }
  // a refused reply is KEPT, with the command that re-reads it for nothing
  const keep = (why) => {
    if (parsed.values.reply) return done(`refused: ${why}`, 1);
    const file = join(cacheDirFor(root), "plan-replies", `draft${parsed.values.direction ? "-direction" : ""}.txt`);
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, reply); } catch { return done(`refused: ${why}`, 1); }
    const again = args.map((a) => (/[\s'"]/.test(a) ? JSON.stringify(a) : a)).join(" ");
    return done(`refused: ${why}\nthe reply is kept: ${file}\nre-read it without spending: vibegraph-knowledge plan draft ${again ? `${again} ` : ""}${givenRootFlag()}--reply ${file}`, 1);
  };
  // Quotes may come from the documents handed over, or from a spec's own sources.
  // 2026-10-27: as named sources (src/server/sources.ts), so each item records which one it quotes
  const texts = [...textSources(docs, "doc"), ...specs.flatMap((s) => textSources(readSources(root, s), "spec", s.tool))];
  const out = planDraftOutcome(plan, reply, texts, { autonomous: autonomousMode(root) });
  if ("error" in out) return keep(out.error);
  const s = savePlan(root, out.plan);
  if (s.error) return done(`refused: ${s.error}`, 1);
  return done([...out.lines, ...(unconfirmed ? [unconfirmed] : [])].join("\n"));
}
