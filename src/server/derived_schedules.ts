// EVERY SCHEDULE THE PROJECT'S OWN FILES DECLARE (2026-12-08, PLAN-M-EXPLAIN
// E1). M-DECLARED.4 read workflow `on.schedule`, CronJobs, pm2 cron_restart
// and systemd timers into facts, and handed them to `schedule snapshot` as
// PROPOSALS a person agrees, because an agreed schedule makes a process on the
// map. A page that explains the set-up had none of them until then: FieldMap's
// three 15-minute workflows were "in no slice" (field proposal, gap 4).
//
// A schedule written in a committed file is a fact about the code, so it is
// listed here as DERIVED with its file and line, no person needed. The map is
// unchanged: only an agreed entry (schedules.ts) makes a process. Host cron
// lines are not committed, so they appear only once agreed (STATED).
//
// One more source the facts did not read: a cron line a project SCRIPT hands
// to `crontab` (`add_cron "0 8 * * * $BIN/x" …` then `… | crontab -`). Read
// from the bash IR: in a shell file that runs `crontab` with `-` or a file
// argument, a call argument that starts with five cron fields is the line it
// installs. Where the script installs it is the host's business, so it says
// "installed by <script>", never "runs on <host>".

import * as path from "path";
import { cadenceOf, cronWords } from "../shared/cron_words.ts";
import { say, term } from "../shared/describe_vocab.ts";
import { proposeFromFacts, type ScheduleSource, type ScheduleWhat } from "./schedules.ts";
import { agreedEntries } from "./stated_registry.ts";
import { commandOf } from "./cron_lines.ts";
import type { InfraFact } from "./infra_manifests.ts";

export type ScheduleKind = "DERIVED" | "STATED";

export interface DerivedSchedule {
  /** the cron expression or timer calendar, as written */
  schedule: string;
  /** the same in words, or null when the expression is not read */
  words: string | null;
  source: ScheduleSource | "script";
  kind: ScheduleKind;
  /** `file:line` where it is written (DERIVED) or the registry's citation (STATED) */
  cite: string;
  /** the project file it runs, when one is known */
  entry?: string;
  /** what it is called where it is declared, or the command it runs */
  name: string;
  command?: string;
}

interface IrLike { nodes?: Array<Record<string, unknown>> }

const CRON_LINE = /^((?:@\w+)|(?:[\d*][\d*,\/-]*\s+){4}[\d*A-Za-z][\w*,\/-]*)\s+(\S.*)$/;
const unquote = (s: string) => s.trim().replace(/^"(.*)"$/s, "$1").replace(/^'(.*)'$/s, "$1");

/** Cron lines a shell script hands to `crontab`, from its IR. */
export function scriptCronLines(file: string, ir: IrLike): DerivedSchedule[] {
  const nodes = ir.nodes ?? [];
  const installs = nodes.some((n) => n.type === "call" && n.funcName === "crontab"
    && Array.isArray(n.args) && (n.args as string[]).some((a) => a === "-" || (!a.startsWith("-") && a.length > 0)));
  if (!installs) return [];
  const out: DerivedSchedule[] = [];
  for (const n of nodes) {
    if (n.type !== "call" || !Array.isArray(n.args)) continue;
    for (const raw of n.args as string[]) {
      const m = CRON_LINE.exec(unquote(String(raw)));
      if (!m) continue;
      const schedule = m[1].trim().replace(/\s+/g, " ");
      const job = commandOf(m[2]);
      out.push({
        schedule, words: cronWords(schedule), source: "script", kind: "DERIVED",
        cite: `${file}:${n.line ?? 0}`, name: path.posix.basename(job.script ?? m[2].split(/\s+/)[0] ?? "job"),
        command: job.command,
      });
    }
  }
  return out;
}

/** Every schedule: the committed ones (derived), the cron lines scripts
 *  install (derived), and the agreed registry entries (stated) that no
 *  committed line already says. */
export function deriveSchedules(input: {
  root: string | null;
  rootAbs: string;
  files: readonly string[];
  facts: readonly InfraFact[];
  irs: ReadonlyMap<string, IrLike> | Record<string, IrLike>;
}): DerivedSchedule[] {
  const out: DerivedSchedule[] = [];
  for (const e of proposeFromFacts(input.rootAbs, input.files, input.facts)) {
    const w = e.what;
    out.push({
      schedule: w.schedule, words: cronWords(w.schedule, { utc: w.source === "workflow" }),
      source: w.source, kind: "DERIVED", cite: e.cite[0],
      ...(w.entry ? { entry: w.entry } : {}), name: w.name ?? w.entry ?? w.schedule,
      ...(w.command ? { command: w.command } : {}),
    });
  }
  const irs = input.irs instanceof Map ? input.irs : new Map(Object.entries(input.irs));
  for (const [file, ir] of irs) if (/\.(sh|bash)$/.test(file) || (ir as { language?: string }).language === "bash") {
    if (/\.github\/workflows\//.test(file)) continue;
    out.push(...scriptCronLines(file, ir));
  }
  const said = new Set(out.map((s) => `${s.schedule}|${s.entry ?? s.name}`));
  for (const e of agreedEntries<ScheduleWhat>(input.root, "schedule")) {
    const w = e.what;
    if (said.has(`${w.schedule}|${w.entry ?? w.name}`)) continue;
    out.push({
      schedule: w.schedule, words: cronWords(w.schedule), source: w.source, kind: "STATED",
      cite: e.cite[0] ?? `.vibegraph/schedule.json:${e.id}`, ...(w.entry ? { entry: w.entry } : {}),
      name: w.name ?? w.entry ?? w.module ?? w.command ?? e.id, ...(w.command ? { command: w.command } : {}),
    });
  }
  return out.sort((a, b) => a.cite.localeCompare(b.cite));
}

/** One line for a page: "every 15 minutes, at :07 … (UTC) — sync-team.yml (.github/workflows/sync-team.yml:18)". */
export function scheduleLine(s: DerivedSchedule): string {
  const when = s.words ?? `on \`${s.schedule}\``;
  const what = s.entry ?? s.name;
  return `${when}: ${what}${s.command && !s.entry ? ` (\`${s.command}\`)` : ""} — ${say("schedule-source", s.source)}${s.source === "script" ? ` (${s.cite.split(":")[0]})` : ""}, ${s.kind} (${s.cite})`;
}

/** Its terms (describe-vocabulary.json): how often, and where it is written. */
export function scheduleTerms(s: DerivedSchedule): string[] {
  return [term("cadence", cadenceOf(s.schedule)), term("schedule-source", s.source)];
}
