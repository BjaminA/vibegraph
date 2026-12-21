// THE HOST REGISTRY (2026-12-19). A host is the coding agent VibeGraph runs
// beside: it starts the hooks, reads the instructions file and the skills, and
// marks the commands it runs. Everything that differs between hosts is one
// adapter file in this folder; everything else (what a hook decides, what a
// rule says, who may take a person's step) is the same code for all of them.
//
// A host answers:
//   marks              which environment variables say "this host runs me"
//   evidence           which project files say the host is used here
//   sharedEvidence     files other tools read too (AGENTS.md): they add the
//                      host, and never take the first host away
//   instructionsFile   where the "read this first" block goes
//   skillsDir          where skills are installed
//   hooks              the file, the events and the matcher of its hook config
//   inlineCap          how much hook context it keeps inline
//   normalize / reply  its hook payload in, and the answer out
//
// To add a host: write its adapter, add it to HOSTS. Nothing else names a host.
// The order is the order of preference where one must be picked.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { claude } from "./claude.mjs";
import { codex } from "./codex.mjs";

export const HOSTS = [claude, codex];
export const DEFAULT_HOST = claude;
export const HOST_IDS = HOSTS.map((h) => h.id);

export const hostById = (id) => HOSTS.find((h) => h.id === id) ?? null;

/** The host whose mark this environment carries, with the variable that said so. */
export function hostMark(env = process.env) {
  for (const host of HOSTS) {
    for (const [name, counts] of host.marks) if (counts(env[name])) return { host, name };
  }
  return null;
}

/** The host running this command, or null: a person's shell, a script, CI. */
export const hostFromEnv = (env = process.env) => hostMark(env)?.host ?? null;

/** The host a hook fired from. The installed command says it (`--host`); a hook
 *  installed before hosts existed does not, and is its environment's, else Claude Code's. */
export function hostForHook(flag, env = process.env) {
  if (flag) {
    const named = hostById(flag);
    if (!named) throw new Error(`--host must be one of: ${HOST_IDS.join(", ")}`);
    return named;
  }
  return hostFromEnv(env) ?? DEFAULT_HOST;
}

/** The hosts a project is set up for: the one running this command, and every
 *  one the project has a file of. None of either: the default.
 *
 *  A file several tools read (AGENTS.md is also Cursor's, Copilot's and
 *  others') says the host MAY be used here, not that the first host is not:
 *  from a person's terminal it adds its host beside the default. Before
 *  2026-12-21 it replaced it, so a project with AGENTS.md and no CLAUDE.md
 *  stopped being set up for Claude Code. */
export function hostsFor(root, env = process.env) {
  const running = hostFromEnv(env);
  const has = (list) => (list ?? []).some((rel) => existsSync(join(root, rel)));
  const sure = HOSTS.filter((h) => h === running || has(h.evidence));
  const maybe = HOSTS.filter((h) => !sure.includes(h) && has(h.sharedEvidence));
  const keepFirst = !sure.length || (!running && maybe.length > 0);
  return HOSTS.filter((h) => sure.includes(h) || maybe.includes(h) || (keepFirst && h === DEFAULT_HOST));
}

/** Whether `host` can run the hook command this machine would write. A host
 *  that runs hooks through cmd.exe cannot run a POSIX command line. */
export const hooksRunOn = (host, platform = process.platform) => !(platform === "win32" && host.hooks.posixOnly);

/** `--host claude,codex` | `--host all` | nothing (hostsFor). Unknown names are refused. */
export function hostsFromFlag(flag, root, env = process.env) {
  if (!flag) return hostsFor(root, env);
  if (flag === "all") return [...HOSTS];
  const ids = flag.split(",").map((s) => s.trim()).filter(Boolean);
  const bad = ids.filter((id) => !hostById(id));
  if (bad.length || !ids.length) throw new Error(`--host must be ${HOST_IDS.join(", ")} or all (comma-separated for several)${bad.length ? `; unknown: ${bad.join(", ")}` : ""}`);
  return HOSTS.filter((h) => ids.includes(h.id));
}

/** Where a host keeps `rel` under `base`: hostPath(root, claude.hooks.file). */
export const hostPath = (base, rel) => join(base, ...rel);

/** The key a fire is recorded under: the default host keeps the bare event
 *  name (records written before hosts existed are its own). */
export const fireKey = (host, event) => (host === DEFAULT_HOST ? event : `${host.id}:${event}`);
