// `view --ensure` / `view --stop` (2026-10-26, /vibegraph-control). The pane
// beside a Claude Code chat opens the viewer on whatever is being discussed;
// it must find the viewer already serving this project, not start one per
// press. In order:
//   1. the record a viewer left (viewer_record.mjs), if its port still says
//      it serves this project (`/vg-about`);
//   2. any viewer on the next 20 ports that serves this project (one started
//      in a terminal or by runVis.sh, which leaves no record);
//   3. else a new server, detached from this command, its output in
//      viewer.log beside the record; the URL is the one it printed, confirmed
//      by asking it.
// `--stop` stops only a viewer --ensure started whose port still serves this
// project. Nothing here is written into the project.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { cliPath } from "./winpath.mjs";
import { cacheDirFor } from "../cache_dir.mjs";
import { probeOtherServer } from "../../src/server/serve_address.ts";
import { detectHost } from "../../src/server/host_os.ts";
import { NOT_BUILT, serverPath, servedUrlFrom, viewerEnv } from "./view.mjs";
import { readViewerRecord, realOf, removeViewerRecord, viewerLogPath, writeViewerRecord } from "./viewer_record.mjs";
import { isViewerProcess, viewerProcesses } from "./viewer_procs.mjs";

const SCAN = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const serves = (about, abs) => !!about && realOf(about.project) === realOf(abs);

/** The viewer serving `abs` now, or null. */
export async function findViewer(abs, { basePort = Number(process.env.PORT ?? 4200) } = {}) {
  const rec = readViewerRecord(abs);
  if (rec) {
    const a = await probeOtherServer(rec.port);
    if (serves(a, abs)) return { url: rec.url, port: rec.port, project: a.project, version: a.version, pid: rec.pid, log: rec.log ?? null, detached: !!rec.detached };
  }
  const ports = Array.from({ length: SCAN }, (_, i) => basePort + i).filter((p) => p !== rec?.port);
  const found = await Promise.all(ports.map(async (port) => ({ port, a: await probeOtherServer(port, 600) })));
  const hit = found.find((f) => serves(f.a, abs));
  return hit ? { url: `http://127.0.0.1:${hit.port}`, port: hit.port, project: hit.a.project, version: hit.a.version, pid: null, log: null, detached: false } : null;
}

/** The viewer for `abs`, reused or started. Resolves `{ ok, exitCode, info | error }`. */
export async function ensureViewer({ loc, target, port, timeoutMs = 60000, log = () => {} }) {
  const abs = resolve(cliPath(target ?? "."));
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return { ok: false, exitCode: 2, error: `${abs} is not a project folder` };
  const found = await findViewer(abs, port ? { basePort: Number(port) } : {});
  if (found) return { ok: true, exitCode: 0, info: { ...found, started: false } };
  const server = serverPath(loc);
  if (!server) return { ok: false, exitCode: 3, error: NOT_BUILT };
  const ve = viewerEnv(loc, port, log);
  if (ve.error) return { ok: false, exitCode: 3, error: ve.error };
  const logFile = viewerLogPath(abs);
  mkdirSync(cacheDirFor(abs), { recursive: true });
  const fd = openSync(logFile, "w");
  const child = spawn(process.execPath, [server, abs], { detached: true, stdio: ["ignore", fd, fd], env: ve.env });
  child.unref();
  closeSync(fd);
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await sleep(250);
    let text = "";
    try { text = readFileSync(logFile, "utf-8"); } catch { /* not yet */ }
    const url = servedUrlFrom(text);
    if (url) {
      const portNow = Number(/:(\d+)(?:\/|$)/.exec(url)?.[1]);
      const a = await probeOtherServer(portNow, 2000);
      if (!serves(a, abs)) return { ok: false, exitCode: 1, error: `the viewer said ${url}, and that port does not serve ${abs}` };
      const rec = writeViewerRecord(abs, { pid: child.pid, url, version: ve.version, log: logFile, detached: true });
      return { ok: true, exitCode: 0, info: { url, port: rec?.port ?? portNow, project: a.project, version: a.version, pid: child.pid, log: logFile, detached: true, started: true } };
    }
    if (!alive(child.pid)) return { ok: false, exitCode: 1, error: `the viewer stopped before it served:\n${tail(text)}` };
  }
  return { ok: false, exitCode: 1, error: `the viewer did not start within ${Math.round(timeoutMs / 1000)} s (it may still be starting); its log:\n${tail(readSafe(logFile))}` };
}

/** Stop the background viewer for `abs`: one --ensure started, still serving
 *  this project. 2026-12-07: found by its record AND by its process
 *  (viewer_procs.mjs), so a viewer whose record was lost or replaced (an
 *  upgrade, a busy server missing the probe) is stopped too; a viewer a
 *  terminal still owns is left to that terminal, as before. */
export async function stopViewer({ target }) {
  const abs = resolve(cliPath(target ?? "."));
  const rec = readViewerRecord(abs);
  if (rec && !rec.detached && alive(rec.pid)) return { ok: false, exitCode: 1, error: `the viewer at ${rec.url} was started in a terminal: stop it there, with Ctrl-C` };
  const stopped = [];
  const stop = async (pid) => {
    try { process.kill(pid, "SIGTERM"); } catch (e) { return e.message; }
    for (let i = 0; i < 20 && alive(pid); i++) await sleep(150);
    stopped.push(pid);
    return null;
  };
  if (rec?.pid && alive(rec.pid)) {
    // the record's pid is stopped when its port answers for this project or
    // its process says it is this project's viewer (a busy one may not answer)
    const mine = serves(await probeOtherServer(rec.port, 3000), abs) || isViewerProcess(rec.pid, abs) === true;
    if (mine) { const err = await stop(rec.pid); if (err) return { ok: false, exitCode: 1, error: `could not stop pid ${rec.pid}: ${err}` }; }
  }
  const owned = [];
  for (const p of viewerProcesses(abs)) {
    if (stopped.includes(p.pid)) continue;
    if (p.terminal) { owned.push(p.pid); continue; }
    const err = await stop(p.pid);
    if (err) return { ok: false, exitCode: 1, error: `could not stop pid ${p.pid}: ${err}` };
  }
  if (rec) removeViewerRecord(abs);
  if (stopped.length) return { ok: true, exitCode: 0, info: { stopped: true, pid: stopped[0], url: rec && stopped.includes(rec.pid) ? rec.url : null, pids: stopped, ...(owned.length ? { terminal: owned } : {}) } };
  if (owned.length) return { ok: false, exitCode: 1, error: `a viewer started in a terminal serves this project (pid ${owned.join(", ")}): stop it there, with Ctrl-C` };
  if (!rec) return { ok: false, exitCode: 1, error: "no viewer serves this project (a viewer started in a terminal is stopped there, with Ctrl-C)" };
  return { ok: true, exitCode: 0, info: { stopped: false, note: "it was not running; the record is removed" } };
}

/** 2026-12-04 (plan feedback 14): is a viewer serving this project, and since
 *  when. Read-only: never starts one. exit 0 = running, 1 = not. */
export async function viewerStatus({ target, port }) {
  const abs = resolve(cliPath(target ?? "."));
  const found = await findViewer(abs, port ? { basePort: Number(port) } : {});
  const rec = readViewerRecord(abs);
  if (found) return { ok: true, exitCode: 0, info: { running: true, ...found, ...(rec && rec.port === found.port ? { startedAt: rec.startedAt } : {}) } };
  return { ok: true, exitCode: 1, info: { running: false, ...(rec ? { lastRecord: { url: rec.url, pid: rec.pid, startedAt: rec.startedAt, log: rec.log ?? null } } : {}) } };
}

/** How long a background viewer lives, said where it is started (plan
 *  feedback 14: one started through wsl.exe was gone the next day). */
export function viewerLifetime(host = detectHost()) {
  const base = "it runs until `view --stop`, the machine restarts, or its process is killed";
  return host.kind === "wsl"
    ? `${base}; on WSL also until the distribution shuts down (\`wsl --shutdown\`, a Windows update, or WSL stopping a distribution nothing on the Windows side keeps open). \`view --status\` says whether it is still up; \`view --ensure\` starts it again`
    : `${base}. \`view --status\` says whether it is still up`;
}

const readSafe = (f) => { try { return readFileSync(f, "utf-8"); } catch { return ""; } };
const tail = (text) => text.trim().split("\n").slice(-12).join("\n");

/** The command's output: JSON, or a line for a person. */
export function viewEnsureText(r, json, what) {
  if (json) return JSON.stringify(r.ok ? r.info : { error: r.error }, null, 2);
  if (!r.ok) return r.error;
  if (what === "stop") {
    if (!r.info.stopped) return r.info.note;
    const pids = (r.info.pids ?? [r.info.pid]).join(", ");
    const where = r.info.url ? ` at ${r.info.url}` : " (found by its process; it had no record)";
    const left = r.info.terminal?.length ? `\na viewer started in a terminal still serves this project (pid ${r.info.terminal.join(", ")}): stop it there, with Ctrl-C` : "";
    return `stopped the viewer${where} (pid ${pids})${left}`;
  }
  if (what === "status") {
    if (r.info.running) return `running: ${r.info.url}${r.info.pid ? ` (pid ${r.info.pid}${r.info.detached ? ", in the background" : ""})` : " (started in a terminal or by runVis.sh)"}${r.info.startedAt ? `, since ${r.info.startedAt}` : ""}${r.info.log ? `\nlog: ${r.info.log}` : ""}`;
    const last = r.info.lastRecord;
    return `not running${last ? ` — the last one served ${last.url}${last.startedAt ? `, started ${last.startedAt}` : ""}${last.log ? `; its log: ${last.log}` : ""}` : ""}\n\`view --ensure\` starts one in the background`;
  }
  return `${r.info.started ? "started" : "already running"}: ${r.info.url}${r.info.log ? `  (log: ${r.info.log})` : ""}${r.info.started && r.info.detached ? `\n${viewerLifetime()}` : ""}`;
}
