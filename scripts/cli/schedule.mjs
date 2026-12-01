// `schedule …` (2026-11-03, M-DECLARED.4): what runs on a schedule. Zero tokens.
//   snapshot [--from <dir>]   the host's cron (read-only: `crontab -l`,
//                             /etc/cron.d; or a saved crontab.txt / cron.d/) and
//                             the committed schedules (pm2, CronJob, timer,
//                             workflow), proposed into .vibegraph/schedule.json
//   list                      the entries and what each runs
//   agree / reject / remove   a person's step (actor.mjs refuses it under Claude Code)
// The file is meant to be committed: a host's crontab is outside the
// repository, and an agreed entry is how CI and other people see that process.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadRegistry, saveRegistry, withProposals, decideEntry } from "../../src/server/stated_registry.ts";
import { SCHEDULES, cronJobsHere, proposeFromCron, proposeFromFacts } from "../../src/server/schedules.ts";
import { readInfraManifests } from "../../src/server/infra_manifests.ts";
import { decider } from "./autonomous.mjs";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";
import { walkSources } from "../../src/server/source_walk.ts";
import { observeCron } from "./host.mjs";
import { cliPath } from "./winpath.mjs";

export const SCHEDULE_USAGE = "schedule [list] [--json] | snapshot [--from <dir>] [--dry-run] | agree <id…|--all> | reject <id…|--all> | remove <id> [--root <dir>]";

const line = (e) => `  ${e.status === "ratified" ? "agreed  " : "PROPOSED"}  ${e.id.padEnd(28)} ${SCHEDULES.describe(e.what)}${e.what.entry ? "" : "  (runs no project file)"}`;

export function runSchedule(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, "dry-run": { type: "boolean" }, from: { type: "string" },
    } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${SCHEDULE_USAGE}\n` }; }
  const [sub = "list", ...ids] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const table = loadRegistry(root, "schedule");

  if (sub === "list") {
    if (parsed.values.json) return done(JSON.stringify({ version: 1, entries: table.entries }, null, 2));
    if (!table.entries.length) return done("no schedules stated (.vibegraph/schedule.json): `vibegraph-knowledge schedule snapshot` reads cron and the committed schedulers");
    const waiting = table.entries.filter((e) => e.status === "proposed").length;
    return done([`What runs on a schedule (.vibegraph/schedule.json):`, ...table.entries.map(line), "",
      waiting ? `${waiting} wait ${whoDecidesText(inSessionAutonomous(root), "for a person", "for you (autonomous mode: agree each one the code or documents bear out, reject the rest)")}: \`schedule agree <id>…\` (or --all), or the inbox. Only an agreed one is a process on the map.` : "Every entry is agreed."].join("\n"));
  }
  if (sub === "snapshot") {
    const from = parsed.values.from ? resolve(cliPath(parsed.values.from)) : null;
    const cron = observeCron({ from });
    const files = walkSources(root).sources.map((s) => s.rel);
    const fromCron = proposeFromCron(root, files, cron.jobs), fromFiles = proposeFromFacts(root, files, readInfraManifests(root).facts);
    const { elsewhere } = cronJobsHere(root, files, cron.jobs);
    const proposed = [...fromCron, ...fromFiles];
    const next = withProposals(table, proposed);
    const fresh = next.entries.filter((e) => e.status === "proposed" && e.by === "facts");
    if (!parsed.values["dry-run"]) saveRegistry(root, next);
    const read = cron.sources.map((s) => `${s.tool} ${s.ok ? "yes" : `no (${s.note})`}`).join("; ");
    return done([`Read: ${read}. ${cron.jobs.length} cron job(s); ${fromFiles.length} schedule(s) in the committed files.`,
      ...(elsewhere.length ? [`${elsewhere.length} cron job(s) left out: nothing in them runs or works in this project (another project's, or the system's): ${elsewhere.map((j) => j.source).join(", ")}`] : []),
      `${fresh.length} schedule(s) proposed${parsed.values["dry-run"] ? " (dry run, nothing written)" : ""}:`,
      ...fresh.map((e) => `${line(e)}\n      ${e.why}`), "",
      `${whoDecidesText(inSessionAutonomous(root), "A person agrees each", "You agree each the code bears out (autonomous mode)")} (\`schedule agree <id>\`, or the inbox); commit .vibegraph/schedule.json so CI and other people see the same processes.`].join("\n"));
  }
  if (sub === "agree" || sub === "reject") {
    const targets = parsed.values.all ? ["*"] : ids;
    if (!targets.length) return done(`name the entries, or --all: vibegraph-knowledge schedule ${sub} <id>`, 2);
    let t = table;
    const said = [];
    for (const id of targets) {
      const r = decideEntry(t, id, sub === "agree", decider(root));
      if (r.error) return done(`refused: ${r.error}`, 1);
      t = r.table;
      said.push(`${sub === "agree" ? "agreed" : "dropped"} ${id === "*" ? `${r.n} proposed schedule(s)` : id}`);
    }
    saveRegistry(root, t);
    return done(said.join("\n"));
  }
  if (sub === "remove") {
    const [id] = ids;
    if (!table.entries.some((e) => e.id === id)) return done(`no schedule ${id ?? "(none named)"}`, 1);
    saveRegistry(root, { ...table, entries: table.entries.filter((e) => e.id !== id) });
    return done(`removed ${id}`);
  }
  return done(`usage: vibegraph-knowledge ${SCHEDULE_USAGE}`, 2);
}
