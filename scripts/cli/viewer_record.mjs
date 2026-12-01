// WHERE A PROJECT'S VIEWER IS (2026-10-26, /vibegraph-control). `view` always
// started a new server, so a Claude Code pane opening the viewer would have
// started one per press. A viewer now leaves a record beside the project's
// envelope cache (never in the project): its pid, port and URL. `view` writes
// it when the server has bound, and removes it when the server exits;
// `view --ensure` reads it, checks the port still serves this project (the
// /vg-about answer), and only then reuses it.
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cacheDirFor } from "../cache_dir.mjs";

export const viewerRecordPath = (abs) => join(cacheDirFor(abs), "viewer.json");
export const viewerLogPath = (abs) => join(cacheDirFor(abs), "viewer.log");

/** A path as the file system names it (a symlinked checkout is one project). */
export const realOf = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

export function readViewerRecord(abs) {
  try {
    const r = JSON.parse(readFileSync(viewerRecordPath(abs), "utf-8"));
    return r && Number.isInteger(r.port) && typeof r.url === "string" ? r : null;
  } catch { return null; }
}

/** `url` is the one the server printed; the port is read from it. */
export function writeViewerRecord(abs, { pid, url, version = null, log = null, detached = false }) {
  const port = Number(/:(\d+)(?:\/|$)/.exec(url)?.[1]);
  if (!Number.isInteger(port)) return null;
  const rec = { pid: pid ?? null, port, url, project: realOf(abs), version, startedAt: new Date().toISOString(), detached, ...(log ? { log } : {}) };
  try {
    mkdirSync(cacheDirFor(abs), { recursive: true });
    writeFileSync(viewerRecordPath(abs), JSON.stringify(rec, null, 2) + "\n", "utf-8");
  } catch { return null; }
  return rec;
}

/** Remove the record when it is this pid's (another viewer may have replaced it). */
export function removeViewerRecord(abs, pid) {
  const r = readViewerRecord(abs);
  if (r && (pid === undefined || r.pid === pid) && existsSync(viewerRecordPath(abs))) rmSync(viewerRecordPath(abs), { force: true });
}
