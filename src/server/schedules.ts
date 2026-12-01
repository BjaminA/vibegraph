// WHAT RUNS ON A SCHEDULE (2026-11-03, M-DECLARED.4), the third registry
// (stated_registry.ts). A field review on a Python research platform: its
// processes were 12 crontab lines, outside the repository, and nothing read
// them. A schedule comes from:
//
//   the host: `crontab -l` and /etc/cron.d (cron_lines.ts), observed by `host`
//             and `schedule snapshot`, never committed by themselves;
//   the code: pm2 `cron_restart`, a Kubernetes CronJob, a systemd timer, a
//             workflow's `on.schedule` (infra_manifests.ts facts, kind schedule).
//
// `schedule snapshot` writes them into .vibegraph/schedule.json as PROPOSED
// entries, each cited where it was seen, with the project file it runs; a
// person agrees each, and the file is committed, so CI and other people see
// the same processes. An AGREED entry makes its file a process on the map
// (runtime `scheduled`, arch_model.ts), its log redirect a zone write, and it
// counts as a deployment fact.

import * as path from "path";
import { agreedEntries, defineRegistryKind, type RegistryEntry } from "./stated_registry.ts";
import { commandOf, type CronJob } from "./cron_lines.ts";
import type { InfraFact } from "./infra_manifests.ts";
import type { FileOp } from "./file_zones.ts";

export type ScheduleSource = "crontab" | "cron.d" | "pm2" | "k8s" | "systemd" | "workflow";
export interface ScheduleWhat {
  schedule: string;
  source: ScheduleSource;
  /** the project file it runs, when one is */
  entry?: string;
  /** what it is called where it is declared (a pm2 app, a CronJob, a timer) */
  name?: string;
  /** the command, values stripped (cron_lines.ts) */
  command?: string;
  module?: string;
  lock?: string;
  /** where its output goes, project-relative when inside the project */
  log?: string;
  user?: string;
}

const SOURCES: ScheduleSource[] = ["crontab", "cron.d", "pm2", "k8s", "systemd", "workflow"];
const TEXT = /^[^\n\0]{1,400}$/;
const ok = (x: unknown) => x === undefined || (typeof x === "string" && TEXT.test(x));

export const SCHEDULES = defineRegistryKind<ScheduleWhat>({
  kind: "schedule",
  file: path.join(".vibegraph", "schedule.json"),
  validateWhat(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return "what is an object: { schedule, source, entry? }";
    const x = w as Record<string, unknown>;
    if (typeof x.schedule !== "string" || !TEXT.test(x.schedule)) return "schedule is the cron expression (or a timer's calendar)";
    if (!SOURCES.includes(x.source as ScheduleSource)) return `source is one of ${SOURCES.join(", ")}`;
    if (x.entry !== undefined && (typeof x.entry !== "string" || x.entry.startsWith("/") || x.entry.split("/").includes(".."))) return "entry is a project file";
    for (const k of ["name", "command", "module", "lock", "log", "user"]) if (!ok(x[k])) return `${k} is one line of text`;
    if (typeof x.command === "string" && /=[^…\s:/]{3,}/.test(x.command.replace(/PYTHONPATH=\S*/g, ""))) return "command carries a value: every value but PYTHONPATH's is …";
    return null;
  },
  same: (a, b) => a.schedule === b.schedule && (a.entry ?? a.name ?? a.command) === (b.entry ?? b.name ?? b.command),
  describe: (w) => `${w.entry ?? w.module ?? w.name ?? w.command ?? "a job"} runs on ${w.schedule} (${w.source})`,
});

/** The project file a cron job runs: its script or module, under its `cd`
 *  when that is inside the project, else by the longest path tail exactly one
 *  project file has (the line names the deployed copy's path). */
export function entryOfJob(rootAbs: string, files: readonly string[], job: Pick<CronJob, "script" | "module" | "cd">): string | null {
  const inProject = (abs: string) => { const r = path.relative(rootAbs, abs); return r && !r.startsWith("..") && !path.isAbsolute(r) ? r.split(path.sep).join("/") : null; };
  const has = new Set(files);
  const cands: string[] = [];
  if (job.module) { const m = job.module.replace(/\./g, "/"); cands.push(`${m}.py`, `${m}/__main__.py`); }
  if (job.script) cands.push(job.script);
  for (const c of cands) {
    const abs = path.isAbsolute(c) ? c : path.resolve(job.cd && path.isAbsolute(job.cd) ? job.cd : rootAbs, c);
    const rel = inProject(abs);
    if (rel && has.has(rel)) return rel;
    // the deployed copy's path: the longest tail one project file has
    const parts = abs.split(/[\\/]/).filter(Boolean);
    for (let k = Math.min(parts.length, 8); k >= 1; k--) {
      const tail = parts.slice(-k).join("/");
      const hits = files.filter((f) => f === tail || f.endsWith(`/${tail}`));
      if (hits.length === 1 && k >= 2) return hits[0];
      if (hits.length === 1 && k === 1 && files.filter((f) => path.posix.basename(f) === tail).length === 1) return hits[0];
    }
  }
  return null;
}

const slug = (s: string) => s.replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "job";

/** The places a host spells the project as: its own root, and each deployed
 *  copy a matched job shows (`/srv/app/jobs/x.py` matched to `jobs/x.py` is
 *  `/srv/app`). */
function hostRoots(rootAbs: string, files: readonly string[], jobs: readonly CronJob[]): string[] {
  const roots = new Set([rootAbs]);
  for (const j of jobs) {
    const entry = entryOfJob(rootAbs, files, j);
    const base = j.cd && path.isAbsolute(j.cd) ? j.cd : null;
    if (!entry) continue;
    const cands = [...(j.module ? [`${j.module.replace(/\./g, "/")}.py`, `${j.module.replace(/\./g, "/")}/__main__.py`] : []), ...(j.script ? [j.script] : [])];
    for (const c of cands) {
      const abs = path.isAbsolute(c) ? c : base ? path.resolve(base, c) : null;
      if (abs && abs.endsWith(`/${entry}`)) roots.add(abs.slice(0, -(entry.length + 1)));
    }
  }
  return [...roots];
}

/** 2026-11-03: a job that runs no project file still concerns the project
 *  when it works there: its `cd`, its script, its log or a PYTHONPATH folder
 *  under one of the project's roots (a relative path with no absolute `cd`
 *  says nothing: cron starts in the user's home). Anything else is another
 *  project's or the system's (/etc/cron.d on a laptop holds the filesystem
 *  checks), and is left out. */
function worksHere(j: CronJob, roots: readonly string[]): boolean {
  const base = j.cd && path.isAbsolute(j.cd) ? j.cd : null;
  const abs = (p?: string) => (!p ? null : path.isAbsolute(p) ? p : base ? path.resolve(base, p) : null);
  const under = (p: string | null) => !!p && roots.some((r) => p === r || p.startsWith(`${r}/`));
  return [base, abs(j.script), abs(j.log), ...(j.pythonpath ?? []).map(abs)].some(under);
}

/** The cron jobs a host shows: those of this project, and those left out. */
export function cronJobsHere(rootAbs: string, files: readonly string[], jobs: readonly CronJob[]): { here: CronJob[]; elsewhere: CronJob[] } {
  const roots = hostRoots(rootAbs, files, jobs);
  const here: CronJob[] = [], elsewhere: CronJob[] = [];
  for (const j of jobs) (entryOfJob(rootAbs, files, j) || worksHere(j, roots) ? here : elsewhere).push(j);
  return { here, elsewhere };
}

/** The facts' proposals from cron jobs a host shows (those of this project). */
export function proposeFromCron(rootAbs: string, files: readonly string[], jobs: readonly CronJob[], now = new Date()): RegistryEntry<ScheduleWhat>[] {
  return cronJobsHere(rootAbs, files, jobs).here.map((j) => {
    const entry = entryOfJob(rootAbs, files, j);
    const logAbs = j.log ? (path.isAbsolute(j.log) ? j.log : path.resolve(j.cd && path.isAbsolute(j.cd) ? j.cd : rootAbs, j.log)) : null;
    const logRel = logAbs ? path.relative(rootAbs, logAbs) : null;
    const log = logRel && !logRel.startsWith("..") && !path.isAbsolute(logRel) ? logRel.split(path.sep).join("/") : j.log;
    const what: ScheduleWhat = {
      schedule: j.schedule, source: j.source.startsWith("crontab") ? "crontab" : "cron.d",
      ...(entry ? { entry } : {}), command: j.command, ...(j.module ? { module: j.module } : {}),
      ...(j.lock ? { lock: j.lock } : {}), ...(log ? { log } : {}), ...(j.user ? { user: j.user } : {}),
    };
    return {
      id: `cron:${slug(entry ?? j.module ?? j.script ?? j.command)}`, what, cite: [`host:${j.source}`],
      status: "proposed" as const, by: "facts" as const, at: now.toISOString(),
      why: entry ? `the host's ${what.source} runs ${entry} on ${j.schedule}` : `the host's ${what.source} runs \`${j.command}\` on ${j.schedule}; no project file is the one it runs (a script outside the repository, or one it builds)`,
    };
  });
}

/** The facts' proposals from the committed schedules (pm2, CronJob, timer, workflow). */
export function proposeFromFacts(rootAbs: string, files: readonly string[], facts: readonly InfraFact[], now = new Date()): RegistryEntry<ScheduleWhat>[] {
  const out: RegistryEntry<ScheduleWhat>[] = [];
  for (const f of facts.filter((x) => x.kind === "schedule")) {
    const schedule = (f.detail ?? "").replace(/^(cron|OnCalendar|OnBootSec|OnUnitActiveSec)\s+/, "");
    const source: ScheduleSource = /\.github\/workflows\//.test(f.file) ? "workflow" : f.file.endsWith(".timer") ? "systemd" : /ecosystem\.config/.test(f.file) ? "pm2" : "k8s";
    // what it runs: the pm2 app's script, the timer's service command (taken
    // apart as a cron line is), each from its manifest's folder; a workflow runs itself
    const runs = source === "pm2" ? facts.find((x) => x.file === f.file && x.kind === "exec" && x.name === f.name)?.detail
      : source === "systemd" ? facts.find((x) => x.kind === "exec" && x.name === f.name)?.detail : undefined;
    const job = runs ? commandOf(runs) : null;
    const from = path.resolve(rootAbs, path.posix.dirname(f.file));
    const entry = source === "workflow" ? f.file : job ? (entryOfJob(rootAbs, files, { ...job, cd: job.cd ?? from }) ?? entryOfJob(rootAbs, files, { ...job, cd: rootAbs }) ?? undefined) : undefined;
    out.push({
      id: `${source}:${slug(f.name)}`, what: { schedule, source, name: f.name, ...(entry ? { entry } : {}), ...(runs ? { command: runs } : {}) },
      cite: [`${f.file}:${f.line}`], status: "proposed", by: "facts", at: now.toISOString(),
      why: `${f.file}:${f.line} schedules ${f.name} on ${schedule}`,
    });
  }
  return out;
}

/** The agreed schedules by the project file each runs. */
export function scheduledFiles(root: string | null): Map<string, Array<{ schedule: string; source: ScheduleSource }>> {
  const out = new Map<string, Array<{ schedule: string; source: ScheduleSource }>>();
  for (const e of agreedEntries<ScheduleWhat>(root, "schedule")) {
    if (!e.what.entry) continue;
    out.set(e.what.entry, [...(out.get(e.what.entry) ?? []), { schedule: e.what.schedule, source: e.what.source }]);
  }
  return out;
}

/** An agreed job's log redirect inside the project, as a zone write by its file. */
export function scheduleLogOps(root: string | null, keyOf: (family: string) => string): FileOp[] {
  return agreedEntries<ScheduleWhat>(root, "schedule")
    .filter((e) => e.what.entry && e.what.log && !e.what.log.startsWith("/") && !e.what.log.startsWith(".."))
    .map((e) => ({ op: "write" as const, family: e.what.log!, key: keyOf(e.what.log!), file: e.what.entry!, line: 0, fn: "(scheduled)", nodeId: `schedule:${e.id}`, via: `its ${e.what.source} line's output redirect (${e.cite[0]})` }));
}

/** How many agreed schedules the host shows (a committed one is already a deployment fact). */
export const hostSchedules = (root: string | null): number =>
  agreedEntries<ScheduleWhat>(root, "schedule").filter((e) => e.what.source === "crontab" || e.what.source === "cron.d").length;
