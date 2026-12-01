// `host [<root>] [--from <dir>] [--json]` (2026-10-23): what this host runs,
// compared with what the code starts and what the committed deploys start
// (src/server/host_observed.ts). Read-only status commands only (ss, pm2 jlist,
// systemctl list-units, docker ps), run when a person asks; `--from <dir>`
// reads their saved output instead (ss.txt, pm2.json, systemctl.txt,
// docker.txt), so a host can be compared away from it. The observation is
// kept in .vibegraph/host.json (local runtime data, never committed) for the
// findings list. Exit 1 on a high finding.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { exposureFor } from "./exposure.mjs";
import { readInfraManifests } from "../../src/server/infra_manifests.ts";
import { compareHost, deployStarts, parseDocker, parsePm2, parseSs, parseSystemctl } from "../../src/server/host_observed.ts";
import { ensurePrivateIgnore } from "../../src/server/local_guard.ts";
import { parseCrontab } from "../../src/server/cron_lines.ts";
import { loadArchStore } from "../../src/server/arch_store.ts";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";

export const HOST_USAGE = `host [<root>] [--from <dir>] [--json]   what this host runs (ss, pm2, systemctl, docker, cron; read-only) compared with what
                                  the code and the committed deploys start (zero tokens; exit 1 on a listener bound
                                  wider than its configuration says)`;

const ADAPTERS = [
  { tool: "ss", file: "ss.txt", cmd: ["ss", ["-ltnp"]] },
  { tool: "pm2", file: "pm2.json", cmd: ["pm2", ["jlist"]] },
  { tool: "systemctl", file: "systemctl.txt", cmd: ["systemctl", ["list-units", "--type=service", "--no-pager", "--plain"]] },
  { tool: "docker", file: "docker.txt", cmd: ["docker", ["ps", "--format", "{{json .}}"]] },
];

/** 2026-11-03 (M-DECLARED.4): the host's cron, as JOBS (cron_lines.ts: every
 *  value but PYTHONPATH's stripped; the crontab's text itself is never kept).
 *  `crontab -l` and the readable files of /etc/cron.d, or, from a saved
 *  folder, `crontab.txt` and `cron.d/`. */
export function observeCron({ from = null } = {}) {
  const jobs = [], sources = [];
  const read = (text, source, system) => jobs.push(...parseCrontab(text, source, { system }).jobs);
  if (from) {
    const p = join(from, "crontab.txt");
    if (existsSync(p)) { read(readFileSync(p, "utf-8"), "crontab", false); sources.push({ tool: "crontab", ok: true, note: `read from ${p}` }); }
    else sources.push({ tool: "crontab", ok: false, note: `no crontab.txt in ${from}` });
  } else {
    const r = spawnSync("crontab", ["-l"], { encoding: "utf-8", timeout: 10_000 });
    if (r.error || r.status !== 0) sources.push({ tool: "crontab", ok: false, note: r.error ? `not available (${r.error.code ?? r.error.message})` : (r.stderr || "").trim().split("\n")[0] || `exit ${r.status}` });
    else { read(r.stdout, "crontab", false); sources.push({ tool: "crontab", ok: true }); }
  }
  const dir = from ? join(from, "cron.d") : "/etc/cron.d";
  let names = [];
  try { names = readdirSync(dir).filter((n) => !n.startsWith(".")).sort(); } catch { names = []; }
  for (const n of names) {
    try { read(readFileSync(join(dir, n), "utf-8"), `${from ? "cron.d" : "/etc/cron.d"}/${n}`, true); } catch { /* not readable by this user: skipped */ }
  }
  if (names.length) sources.push({ tool: "cron.d", ok: true, note: `${names.length} file(s)` });
  return { jobs, sources };
}

/** Each adapter's output: from saved files, or by running it (read-only). */
export function observeHost({ from = null, now = new Date() } = {}) {
  const outs = {};
  const sources = [];
  for (const a of ADAPTERS) {
    if (from) {
      const p = join(from, a.file);
      if (existsSync(p)) { outs[a.tool] = readFileSync(p, "utf-8"); sources.push({ tool: a.tool, ok: true, note: `read from ${p}` }); }
      else sources.push({ tool: a.tool, ok: false, note: `no ${a.file} in ${from}` });
      continue;
    }
    const r = spawnSync(a.cmd[0], a.cmd[1], { encoding: "utf-8", timeout: 10_000, maxBuffer: 16 * 1024 * 1024 });
    if (r.error || r.status !== 0) sources.push({ tool: a.tool, ok: false, note: r.error ? `not available (${r.error.code ?? r.error.message})` : `exit ${r.status}` });
    else { outs[a.tool] = r.stdout; sources.push({ tool: a.tool, ok: true }); }
  }
  const docker = parseDocker(outs.docker ?? "");
  const cron = observeCron({ from });
  sources.push(...cron.sources);
  return {
    at: now.toISOString(),
    cron: cron.jobs,
    listeners: [...parseSs(outs.ss ?? ""), ...docker.listeners],
    processes: [...parsePm2(outs.pm2 ?? "[]"), ...parseSystemctl(outs.systemctl ?? ""), ...docker.processes],
    sources,
  };
}

/** The last commit time of a file, in ms, or null. */
function changedAt(root) {
  return (file) => {
    try { const s = execFileSync("git", ["log", "-1", "--format=%ct", "--", file], { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim(); return s ? Number(s) * 1000 : null; } catch { return null; }
  };
}

/** The comparison against a saved or fresh observation. */
export function hostReport(root, envelope, obs) {
  const listeners = exposureFor(root, envelope).listeners;
  const deploys = deployStarts(readInfraManifests(root).facts);
  // the stated primary path, when one is stated (2026-10-28)
  let primaryPath = [];
  try { primaryPath = loadArchStore(root).primaryPath ?? []; } catch { primaryPath = []; }
  const fileOf = (id) => (envelope.entryPoints ?? []).find((e) => e.id === id)?.file;
  return { observation: obs, deploys, findings: compareHost(obs, listeners, deploys, changedAt(root), { primaryPath, fileOf }) };
}

export function runHost(args) {
  const json = args.includes("--json");
  const i = args.indexOf("--from");
  const from = i >= 0 ? resolve(args[i + 1] ?? ".") : null;
  const root = resolve(args.find((a, k) => !a.startsWith("--") && args[k - 1] !== "--from") ?? ".");
  const obs = observeHost({ from });
  try {
    mkdirSync(join(root, ".vibegraph"), { recursive: true });
    ensurePrivateIgnore(root);
    writeFileSync(join(root, ".vibegraph", "host.json"), JSON.stringify(obs, null, 2));
  } catch { /* a read-only tree: reported only */ }
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const r = hostReport(root, envelope, obs);
  const text = json ? `${JSON.stringify(r, null, 2)}\n` : [
    `# This host, compared with the code and the deploys (observed ${obs.at})`,
    "",
    `Read: ${obs.sources.map((s) => `${s.tool} ${s.ok ? "yes" : `no (${s.note})`}`).join("; ")}. ${obs.listeners.length} listening socket(s), ${obs.processes.length} process(es) under a manager, ${obs.cron?.length ?? 0} scheduled job(s); ${r.deploys.length} start(s) in the committed deploys.${obs.cron?.length ? ` \`schedule snapshot\` proposes the scheduled jobs ${whoDecidesText(inSessionAutonomous(root), "for a person to agree", "for you to agree (autonomous mode)")}.` : ""}`,
    "",
    ...(r.findings.length ? r.findings.flatMap((f) => [`- [${f.severity.toUpperCase()}] ${f.title}`, ...f.evidence.map((e) => `  ${e}`)]) : ["Nothing disagrees."]),
    "",
  ].join("\n");
  return { exitCode: r.findings.some((f) => f.severity === "high") ? 1 : 0, text };
}
