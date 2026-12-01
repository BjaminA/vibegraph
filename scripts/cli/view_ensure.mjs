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
import { NOT_BUILT, serverPath, servedUrlFrom, viewerEnv } from "./view.mjs";
import { readViewerRecord, realOf, removeViewerRecord, viewerLogPath, writeViewerRecord } from "./viewer_record.mjs";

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

/** Stop the background viewer for `abs`: only one --ensure started, still serving this project. */
export async function stopViewer({ target }) {
  const abs = resolve(cliPath(target ?? "."));
  const rec = readViewerRecord(abs);
  if (!rec) return { ok: false, exitCode: 1, error: "no viewer record for this project (a viewer started in a terminal is stopped there, with Ctrl-C)" };
  if (!rec.detached) return { ok: false, exitCode: 1, error: `the viewer at ${rec.url} was started in a terminal: stop it there, with Ctrl-C` };
  const a = await probeOtherServer(rec.port);
  if (!serves(a, abs) || !alive(rec.pid)) { removeViewerRecord(abs); return { ok: true, exitCode: 0, info: { stopped: false, note: "it was not running; the record is removed" } }; }
  try { process.kill(rec.pid, "SIGTERM"); } catch (e) { return { ok: false, exitCode: 1, error: `could not stop pid ${rec.pid}: ${e.message}` }; }
  for (let i = 0; i < 20 && alive(rec.pid); i++) await sleep(150);
  removeViewerRecord(abs, rec.pid);
  return { ok: true, exitCode: 0, info: { stopped: true, pid: rec.pid, url: rec.url } };
}

const readSafe = (f) => { try { return readFileSync(f, "utf-8"); } catch { return ""; } };
const tail = (text) => text.trim().split("\n").slice(-12).join("\n");

/** The command's output: JSON, or a line for a person. */
export function viewEnsureText(r, json, what) {
  if (json) return JSON.stringify(r.ok ? r.info : { error: r.error }, null, 2);
  if (!r.ok) return r.error;
  if (what === "stop") return r.info.stopped ? `stopped the viewer at ${r.info.url} (pid ${r.info.pid})` : r.info.note;
  return `${r.info.started ? "started" : "already running"}: ${r.info.url}${r.info.log ? `  (log: ${r.info.log})` : ""}`;
}
