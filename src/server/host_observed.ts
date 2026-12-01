// WHAT IS DECLARED, DEPLOYED AND RUNNING, COMPARED (2026-10-23, from a field
// review: the architecture said a process listens on 3542, no deploy workflow
// started it, and the host had it bound to every interface; each fact was
// available, each disagreed with another, and the disagreement was the
// finding nobody computed).
//
// Read-only adapters, run only on an explicit `vibegraph-knowledge host` (never
// in the pipeline or a hook: what a host runs is not a fact about the code):
//   ss -ltnp                 the listening sockets (host, port, process)
//   pm2 jlist                the process manager's apps (name, script, cwd, start)
//   systemctl list-units     running services
//   docker ps                containers and their published ports
// or the same outputs saved to a folder (`--from`), so a host's state can be
// compared away from it. Compared with what the code starts (listeners.ts),
// what the deploys start (workflow steps, ecosystem files, compose), the
// findings are: a listener bound wider than its configuration says; a
// listener no committed deploy starts; a declared process that is not running;
// a process running code older than the last change to it.

import type { Listener } from "./listeners.ts";

export interface ObservedListener { host: string; port: number; process?: string; pid?: number }
export interface ObservedProcess { name: string; manager: "pm2" | "systemd" | "docker"; status: string; script?: string; cwd?: string; startedAt?: number; pid?: number }
export interface HostObservation { at: string; listeners: ObservedListener[]; processes: ObservedProcess[]; sources: Array<{ tool: string; ok: boolean; note?: string }> }
/** `script` (2026-10-29): what an ecosystem app runs, relative to its file's folder */
export interface DeployStart { name: string; file: string; line: number; how: string; script?: string }
export interface HostFinding { severity: "high" | "review"; kind: "wider-than-configured" | "not-deployed" | "declared-not-running" | "stale-code" | "stated-path-stale"; title: string; evidence: string[]; file?: string }

const ALL = /^(0\.0\.0\.0|\*|::|\[::\])$/;
const LOOP = /^(127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/;

/** `ss -ltnp`: State Recv-Q Send-Q Local:Port Peer:Port Process. */
export function parseSs(text: string): ObservedListener[] {
  const out: ObservedListener[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] !== "LISTEN" || cols.length < 4) continue;
    const local = cols[3];
    const m = /^(.*):(\d+)$/.exec(local);
    if (!m) continue;
    const proc = /users:\(\("([^"]+)",pid=(\d+)/.exec(line);
    out.push({ host: m[1].replace(/%\w+$/, ""), port: Number(m[2]), ...(proc ? { process: proc[1], pid: Number(proc[2]) } : {}) });
  }
  return out;
}

/** `pm2 jlist`: a JSON array of apps. */
export function parsePm2(text: string): ObservedProcess[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return []; }
  return (Array.isArray(raw) ? raw : []).flatMap((a: any) => a?.name ? [{
    name: String(a.name), manager: "pm2" as const, status: String(a.pm2_env?.status ?? "unknown"),
    ...(a.pm2_env?.pm_exec_path ? { script: String(a.pm2_env.pm_exec_path) } : {}),
    ...(a.pm2_env?.pm_cwd ? { cwd: String(a.pm2_env.pm_cwd) } : {}),
    ...(typeof a.pm2_env?.pm_uptime === "number" ? { startedAt: a.pm2_env.pm_uptime } : {}),
    ...(typeof a.pid === "number" ? { pid: a.pid } : {}),
  }] : []);
}

/** `systemctl list-units --type=service --no-pager --plain`: unit load active sub description. */
export function parseSystemctl(text: string): ObservedProcess[] {
  return text.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((c) => /\.service$/.test(c[0] ?? "") && c.length >= 4)
    .map((c) => ({ name: c[0].replace(/\.service$/, ""), manager: "systemd" as const, status: `${c[2]}/${c[3]}` }));
}

/** `docker ps --format '{{json .}}'`: one JSON object per line; its published ports are listeners too. */
export function parseDocker(text: string): { processes: ObservedProcess[]; listeners: ObservedListener[] } {
  const processes: ObservedProcess[] = [], listeners: ObservedListener[] = [];
  for (const line of text.split(/\r?\n/)) {
    let c: any;
    try { c = JSON.parse(line); } catch { continue; }
    if (!c?.Names) continue;
    processes.push({ name: String(c.Names), manager: "docker", status: String(c.State ?? c.Status ?? "running") });
    for (const m of String(c.Ports ?? "").matchAll(/([\d.:[\]]+?):(\d+)->\d+\/tcp/g)) listeners.push({ host: m[1], port: Number(m[2]), process: String(c.Names) });
  }
  return { processes, listeners };
}

/** What the committed deploys start: pm2 / systemctl / compose in workflow steps and scripts, ecosystem apps. */
export function deployStarts(facts: ReadonlyArray<{ file: string; line: number; kind: string; name: string; detail?: string }>): DeployStart[] {
  const out: DeployStart[] = [];
  for (const f of facts) {
    if (f.kind === "pm2-app") {
      const script = facts.find((x) => x.kind === "exec" && x.file === f.file && x.name === f.name)?.detail;
      out.push({ name: f.name, file: f.file, line: f.line, how: "an ecosystem app", ...(script ? { script } : {}) });
    }
    if (f.kind === "service" && /compose/i.test(f.file)) out.push({ name: f.name, file: f.file, line: f.line, how: "a compose service" });
    const text = f.detail ?? "";
    for (const m of text.matchAll(/\bpm2\s+(?:start|restart|reload)\s+(?:[\w./-]+\s+--name\s+)?["']?([\w.@-]+)/g)) out.push({ name: m[1].replace(/\.(json|config\.c?js)$/, ""), file: f.file, line: f.line, how: "pm2 in a deploy step" });
    for (const m of text.matchAll(/\bsystemctl\s+(?:start|restart|enable(?:\s+--now)?)\s+([\w.@-]+)/g)) out.push({ name: m[1].replace(/\.service$/, ""), file: f.file, line: f.line, how: "systemctl in a deploy step" });
  }
  return out;
}

const portsOf = (l: Listener) => [...new Set(l.port.values.map((v) => Number(v.value)).filter((n) => Number.isInteger(n) && n > 0))];

/** `a/b/../c` → `a/c` (a deploy file's folder joined with what it runs) */
function joinRel(dir: string, rel: string): string {
  const out: string[] = [];
  for (const seg of `${dir ? `${dir}/` : ""}${rel}`.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") out.pop(); else out.push(seg);
  }
  return out.join("/");
}

/** The committed deploy that runs `file`: an ecosystem app whose script is the
 *  file, or its build (`build/http.js` is `src/http.ts`), from the deploy
 *  file's own folder. */
export function deployOf(deploys: readonly DeployStart[], file: string): DeployStart | undefined {
  const own = file.replace(/\.(tsx?|mts|m?js|cjs|py)$/, "");
  return deploys.find((d) => {
    if (!d.script || /\s/.test(d.script.trim())) return false;
    const dir = d.file.includes("/") ? d.file.slice(0, d.file.lastIndexOf("/")) : "";
    const stem = (d.script.startsWith("/") ? d.script : joinRel(dir, d.script)).replace(/\.(m?js|cjs|tsx?|py)$/, "");
    const forms = [stem, stem.replace(/\/(build|dist|out)\//, "/"), stem.replace(/\/(build|dist|out)\//, "/src/"), stem.replace(/^(build|dist|out)\//, "src/")];
    return forms.some((s) => s === own || (d.script!.startsWith("/") && s.endsWith(`/${own}`)));
  });
}

/** What a saved observation says, for a reader who did not see it (the
 *  architecture proposal's evidence): what runs, and each committed deploy
 *  that is not running. */
export function hostSummaryLines(obs: HostObservation, deploys: readonly DeployStart[]): string[] {
  const read = obs.sources.filter((s) => s.ok).map((s) => s.tool);
  const lines = [`observed ${obs.at}; read: ${read.join(", ") || "nothing"} (what was not read says nothing about what runs)`];
  for (const p of obs.processes) lines.push(`${p.manager} runs ${p.name} (${p.status})${p.script ? `: ${p.script}` : p.cwd ? ` in ${p.cwd}` : ""}`);
  for (const d of deploys) {
    const manager = d.how === "an ecosystem app" || d.how.startsWith("pm2") ? "pm2" : d.how.startsWith("systemctl") ? "systemd" : null;
    if (!manager || !read.includes(manager === "pm2" ? "pm2" : "systemctl")) continue;
    if (!obs.processes.some((p) => p.manager === manager && p.name === d.name && /^(online|running|active|up)/i.test(p.status))) {
      lines.push(`${d.name}, started by ${d.how} at ${d.file}:${d.line}${d.script ? ` (script ${d.script})` : ""}, is NOT running`);
    }
  }
  for (const l of obs.listeners.slice(0, 12)) lines.push(`listening ${l.host}:${l.port}${l.process ? ` (${l.process}${l.pid ? `, pid ${l.pid}` : ""})` : ""}`);
  return lines;
}

/** Does a managed process run this file: its script is the file (or its build), or its folder is the file's package. */
function runsFile(p: ObservedProcess, file: string): boolean {
  const own = file.replace(/\.(tsx?|mts|m?js|cjs)$/, "");
  const stems = p.script ? [p.script, ...["/", "/src/"].map((to) => p.script!.replace(/\.(m?js|cjs)$/, "").replace(/\/(build|dist|out)\//, to))] : [];
  if (stems.some((s) => s.endsWith(`/${file}`) || s === file || s.endsWith(`/${own}`))) return true;
  const top = file.includes("/") ? file.split("/")[0] : "";
  return !!top && !!p.cwd && !p.script && p.cwd.replace(/\/+$/, "").endsWith(`/${top}`);
}

/** The comparison. `changedAt(file)` is the last commit time (ms) of a file, when git says.
 *  `stated`: the architecture's stated primary path, with each entry point's file. */
export function compareHost(obs: HostObservation, code: readonly Listener[], deploys: readonly DeployStart[], changedAt: (file: string) => number | null = () => null, stated?: { primaryPath: readonly string[]; fileOf: (entryPointId: string) => string | undefined }): HostFinding[] {
  const out: HostFinding[] = [];
  const deployed = new Set(deploys.map((d) => d.name));
  // 2026-10-28 (a field review: a port matched alone pinned another process's
  // listener on this server): a live listener is this server's only when its
  // process is; another's is not, and one whose owner cannot be read is said so
  const managed = obs.processes.filter((p) => p.manager === "pm2" || p.manager === "docker");
  const ownerOf = (o: ObservedListener) => (o.pid ? managed.find((p) => p.pid === o.pid) : undefined) ?? (o.process ? managed.find((p) => p.name === o.process) : undefined);
  for (const l of code) {
    // its own process, under a manager that was read, is stopped: a listener on its port is not it
    const mine = managed.filter((p) => runsFile(p, l.file));
    const stopped = mine.length > 0 && mine.every((p) => !/^(online|running|up)/i.test(p.status));
    for (const port of portsOf(l)) {
      const live = obs.listeners.filter((o) => o.port === port);
      if (!live.length) continue;
      const wide = live.find((o) => ALL.test(o.host));
      const configured = l.host.values.filter((v) => !/default when no host is given/.test(v.from));
      if (!wide || !(l.exposure === "loopback" || l.exposure === "depends" || configured.some((v) => LOOP.test(v.value)))) continue;
      const owner = ownerOf(wide);
      if (owner && !runsFile(owner, l.file)) continue;
      const running = `running: ${wide.host}:${port}${wide.process ? ` (${wide.process}${wide.pid ? `, pid ${wide.pid}` : ""})` : ""}`;
      if (stopped) continue;
      if (!owner) {
        out.push({
          severity: "review", kind: "wider-than-configured", file: l.file,
          title: `a server on every interface holds port ${port}, which ${l.file} also uses; which process it is could not be read`,
          evidence: [running, `configured: ${l.host.values.map((v) => `${v.value} (${v.from})`).join("; ")}`, "unattributed: no process manager that was read names its process, so it may be another program on the same port"],
        });
        continue;
      }
      out.push({
        severity: "high", kind: "wider-than-configured", file: l.file,
        title: `${l.file}'s server is bound to every interface on port ${port}, wider than its configuration says`,
        evidence: [running, `its process: ${owner.manager} ${owner.name}${owner.script ? ` runs ${owner.script}` : owner.cwd ? ` in ${owner.cwd}` : ""}`, `configured: ${l.host.values.map((v) => `${v.value} (${v.from})`).join("; ")}`, "the process took the value that was not the deploy's (a .env it did not load, or the code's default)"],
      });
    }
  }
  // 2026-10-28: the stated primary path runs through a process nothing here runs
  // (2026-10-29, a field review: only its FIRST entry was checked, and only
  // through a listener in that file; every entry is checked now, first through
  // the committed deploy that runs its file, then through its listener)
  const read = (tool: string) => obs.sources.some((s) => s.tool === tool && s.ok);
  const online = (p: ObservedProcess) => /^(online|running|up)/i.test(p.status);
  if (stated?.primaryPath.length && (read("pm2") || read("docker"))) {
    const said = new Set<string>();
    for (const entry of stated.primaryPath) {
      const file = stated.fileOf(entry);
      if (!file || said.has(file)) continue;
      const d = deployOf(deploys, file);
      if (d && read("pm2") && (d.how === "an ecosystem app" || d.how.startsWith("pm2"))) {
        if (managed.some((p) => p.name === d.name && online(p))) continue;
        said.add(file);
        const listed = managed.filter((p) => p.manager === "pm2").map((p) => `${p.name} (${p.status})`);
        out.push({
          severity: "review", kind: "stated-path-stale", file,
          title: `the stated primary path runs through ${d.name} (${entry}), which the host observed not running`,
          evidence: [`stated: ${entry} (.vibegraph/architecture.json primaryPath)`, `declared at ${d.file}:${d.line}${d.script ? ` (script ${d.script})` : ""}`, `observed ${obs.at}: pm2 lists ${listed.slice(0, 8).join(", ") || "nothing"}`, "is it retired or paused? Re-point the primary path (a person's step), or start the process"],
        });
        continue;
      }
      const server = code.find((l) => l.file === file);
      if (server && !managed.some((p) => runsFile(p, file) && online(p)) && !portsOf(server).some((port) => obs.listeners.some((o) => o.port === port && (!ownerOf(o) || runsFile(ownerOf(o)!, file))))) {
        said.add(file);
        out.push({
          severity: "review", kind: "stated-path-stale", file,
          title: `the stated primary path runs through ${entry}, which is not running on this host`,
          evidence: [`no ${["pm2", "docker"].filter(read).join(" or ")} process runs ${file}, and nothing listens on ${portsOf(server).join(" or ") || "its port"} for it`, `the committed deploys start: ${[...deployed].slice(0, 8).join(", ") || "nothing"}`, "re-point the primary path in .vibegraph/architecture.json (a person's step), or start the process"],
        });
      }
    }
  }
  for (const p of obs.processes) {
    if (p.manager !== "pm2" && p.manager !== "docker") continue;
    // a built script is its source: `…/build/http.js` is `http.ts` beside or under src/
    const stems = p.script ? [p.script, ...["/", "/src/"].map((to) => p.script!.replace(/\.(m?js|cjs)$/, "").replace(/\/(build|dist|out)\//, to))] : [];
    const serving = code.find((l) => { const own = l.file.replace(/\.(tsx?|mts|m?js|cjs)$/, ""); return stems.some((s) => s.endsWith(`/${l.file}`) || s === l.file || s.endsWith(`/${own}`)); });
    if (!deployed.has(p.name) && (serving || obs.listeners.some((o) => o.pid && o.pid === p.pid))) {
      out.push({ severity: "review", kind: "not-deployed", ...(serving ? { file: serving.file } : {}), title: `${p.manager} runs ${p.name}${serving ? ` (${serving.file})` : ""}, which no committed deploy starts`, evidence: [`running: ${p.name} (${p.status})${p.script ? `, ${p.script}` : ""}`, "started by hand, by another repository, or by a deploy that is not committed: who restarts it, and with what environment?"] });
    }
    if (serving && p.startedAt) {
      const changed = changedAt(serving.file);
      if (changed && changed > p.startedAt) out.push({ severity: "review", kind: "stale-code", file: serving.file, title: `${p.name} has run since before ${serving.file} last changed`, evidence: [`started ${new Date(p.startedAt).toISOString()}; ${serving.file} changed ${new Date(changed).toISOString()}`, "it serves the code as it was: a restart picks the change up"] });
    }
  }
  // a declared process that is not running: only where its manager was read
  const seen = (tool: string) => obs.sources.some((s) => s.tool === tool && s.ok);
  for (const d of deploys) {
    const manager = d.how === "an ecosystem app" || d.how.startsWith("pm2") ? "pm2" : d.how.startsWith("systemctl") ? "systemd" : null;
    if (!manager || !seen(manager === "pm2" ? "pm2" : "systemctl")) continue;
    const listed = obs.processes.filter((p) => p.manager === manager);
    if (listed.some((p) => p.name === d.name)) continue;
    out.push({ severity: "review", kind: "declared-not-running", title: `${d.name} is started by ${d.how} (${d.file}:${d.line}) and is not running`, evidence: [`${manager} lists ${listed.map((p) => p.name).slice(0, 8).join(", ") || "nothing"}`] });
  }
  return out;
}
