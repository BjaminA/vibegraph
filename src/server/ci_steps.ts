// A GitHub Actions workflow as jobs and steps, each `run:` script with its
// exact source lines (2026-10-30, the groundwork for reading CI scripts as
// shell: a field review asked for CI `run:` blocks to be read like the
// project's own scripts). Read through yaml_source.ts, so every step, script
// line, `env:` key and `with:` value keeps its file:line. Nothing here parses
// the shell yet; infra_manifests.ts, env_declarations.ts and store_table.ts
// read their facts from it.

import * as fs from "fs";
import * as path from "path";
import { entries, get, items, readYaml, str, textLines, type TextLines, type YamlSource } from "./yaml_source.ts";
import type { Document } from "yaml";

export interface CiEnv { name: string; line: number; value: string | null }
export interface CiWith { key: string; line: number; value: TextLines | null }
export interface CiStep {
  /** the step's position in its job, from 0 */
  index: number;
  line: number;
  name?: string;
  /** an action (`actions/checkout@v4`) */
  uses?: string;
  usesLine?: number;
  /** the script, each line with its source line */
  run?: TextLines;
  shell?: string;
  workingDirectory?: string;
  env: CiEnv[];
  with: CiWith[];
}
export interface CiJob { id: string; line: number; runsOn?: string; shell?: string; workingDirectory?: string; env: CiEnv[]; steps: CiStep[]; uses?: string; usesLine?: number }
export interface CiWorkflow { file: string; name?: string; on: string[]; env: CiEnv[]; jobs: CiJob[]; shell?: string; workingDirectory?: string;
  /** 2026-11-03: `on: schedule:` crons, each with its line */
  schedules: Array<{ cron: string; line: number }> }

const envOf = (src: YamlSource, doc: Document.Parsed, n: unknown): CiEnv[] =>
  entries(src, doc, n as never).map((e) => ({ name: e.key, line: e.line, value: str(e.value) }));

/** `defaults: run: {shell, working-directory}` at a workflow's or a job's level. */
function runDefaults(src: YamlSource, doc: Document.Parsed, n: unknown): { shell?: string; workingDirectory?: string } {
  const run = get(src, doc, get(src, doc, n as never, "defaults")?.value, "run")?.value;
  const shell = str(get(src, doc, run, "shell")?.value), wd = str(get(src, doc, run, "working-directory")?.value);
  return { ...(shell ? { shell } : {}), ...(wd ? { workingDirectory: wd } : {}) };
}

/** One workflow file, or null when it is not YAML a runner would accept. */
export function readCiWorkflow(rel: string, text: string): CiWorkflow | null {
  const src = readYaml(text);
  const doc = src.docs[0];
  if (!doc || src.failed) return null;
  const root = doc.contents;
  const on = get(src, doc, root, "on") ?? get(src, doc, root, "true"); // YAML 1.1 reads a bare `on` as true
  const triggers = on ? (str(on.value) ? [str(on.value)!] : items(src, doc, on.value).map(str).filter((x): x is string => !!x).concat(entries(src, doc, on.value).map((e) => e.key))) : [];
  const wfDefaults = runDefaults(src, doc, root);
  // 2026-11-03 (M-DECLARED.4): `on: schedule: - cron: '…'`, each with its line
  const schedules = items(src, doc, on ? get(src, doc, on.value, "schedule")?.value : null)
    .map((s) => get(src, doc, s, "cron")).filter((c): c is NonNullable<typeof c> => !!c && !!str(c.value))
    .map((c) => ({ cron: str(c.value)!, line: src.lineOf(c.value as never) }));
  const jobs: CiJob[] = entries(src, doc, get(src, doc, root, "jobs")?.value).map((j) => {
    const jobDefaults = runDefaults(src, doc, j.value);
    const uses = get(src, doc, j.value, "uses");
    const steps: CiStep[] = items(src, doc, get(src, doc, j.value, "steps")?.value).map((s, index) => {
      const at = (k: string) => get(src, doc, s, k);
      const run = at("run"), u = at("uses");
      const shell = str(at("shell")?.value) ?? jobDefaults.shell ?? wfDefaults.shell;
      const wd = str(at("working-directory")?.value) ?? jobDefaults.workingDirectory ?? wfDefaults.workingDirectory;
      return {
        index, line: src.lineOf(s),
        ...(str(at("name")?.value) ? { name: str(at("name")!.value)! } : {}),
        ...(u && str(u.value) ? { uses: str(u.value)!, usesLine: u.line } : {}),
        ...(run && textLines(src, run.value) ? { run: textLines(src, run.value)! } : {}),
        ...(shell ? { shell } : {}), ...(wd ? { workingDirectory: wd } : {}),
        env: envOf(src, doc, at("env")?.value),
        with: entries(src, doc, at("with")?.value).map((w) => ({ key: w.key, line: w.line, value: textLines(src, w.value) })),
      };
    });
    return {
      id: j.key, line: j.line, env: envOf(src, doc, get(src, doc, j.value, "env")?.value), steps,
      ...(str(get(src, doc, j.value, "runs-on")?.value) ? { runsOn: str(get(src, doc, j.value, "runs-on")!.value)! } : {}),
      ...jobDefaults,
      ...(uses && str(uses.value) ? { uses: str(uses.value)!, usesLine: uses.line } : {}),
    };
  });
  return {
    file: rel, on: triggers, env: envOf(src, doc, get(src, doc, root, "env")?.value), jobs, schedules, ...wfDefaults,
    ...(str(get(src, doc, root, "name")?.value) ? { name: str(get(src, doc, root, "name")!.value)! } : {}),
  };
}

/** Every workflow under `.github/workflows`, read; one that does not parse is named apart. */
export function ciWorkflows(root: string): { workflows: CiWorkflow[]; unreadable: string[] } {
  const dir = path.join(root, ".github", "workflows");
  let names: string[] = [];
  try { names = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort(); } catch { names = []; }
  const workflows: CiWorkflow[] = [], unreadable: string[] = [];
  for (const n of names) {
    const rel = `.github/workflows/${n}`;
    let text = "";
    try { if (fs.statSync(path.join(dir, n)).size > 256 * 1024) continue; text = fs.readFileSync(path.join(dir, n), "utf-8"); } catch { continue; }
    const wf = readCiWorkflow(rel, text);
    if (wf) workflows.push(wf); else unreadable.push(rel);
  }
  return { workflows, unreadable };
}

/** Every line a workflow hands a runner or an action: the `run:` scripts, and
 *  every `with:` value (`envs:` left out, a list of names). The `run:` lines
 *  are shell; of the `with:` values only some are (an ssh deploy's `script: |`
 *  is, a `node-version:` is not), which reading them AS shell must tell apart
 *  by the action. The environment rules read them all, as they read every
 *  line before. */
export function scriptLines(wf: CiWorkflow): Array<{ text: string; line: number; step: CiStep; job: CiJob; from: "run" | "with" }> {
  const out: Array<{ text: string; line: number; step: CiStep; job: CiJob; from: "run" | "with" }> = [];
  for (const job of wf.jobs) for (const step of job.steps) {
    for (const l of step.run?.lines ?? []) out.push({ ...l, step, job, from: "run" });
    for (const w of step.with) if (w.key !== "envs" && w.value) for (const l of w.value.lines) out.push({ ...l, step, job, from: "with" });
  }
  return out;
}
