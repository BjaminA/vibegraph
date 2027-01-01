// SCRATCH FILES THAT A KILLED PROCESS CANNOT LEAVE BEHIND.
// The thread extractor's output goes through a file, up to about 134 MB
// for this repository, and a hook that is too slow is ended with SIGKILL: no
// `finally` runs, and 20 such files filled /tmp in about 75 minutes. So on
// POSIX the file loses its name as soon as it is open. The data lives as long
// as an open descriptor does, and the system frees it however the process ends.
//
// Windows keeps the name until release(), so a killed run can still leave a
// file there; the next run's sweep removes it. The sweep also removes the
// folders older versions left, which carry no owner.
//
// A throwaway COPY of a whole project (the app's run sandbox and its changeset
// check) is a folder and cannot lose its name, so the name says who owns it
// and the next sweep removes one whose owner has gone.
//
// The server's CommonJS bundle carries this file: no import.meta here.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, readlinkSync, rmSync, rmdirSync, unlinkSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";

/** Which machine a pid means something on. Containers can share one /tmp and
 *  each number their processes from 1, so on Linux the process namespace is
 *  part of it: an entry from another container is never judged here. */
export function hostHash() {
  let space = "";
  try { space = readlinkSync("/proc/self/ns/pid"); } catch { /* not Linux */ }
  return createHash("sha1").update(`${hostname()}\n${space}`).digest("hex").slice(0, 8);
}

/**
 * A private file, open for reading and writing, for this process's use.
 * @param {string} kind the part of the name that says whose it is (`lines`)
 * @param {{ dir?: string, keepName?: boolean }} [opts] keepName: as on Windows
 * @returns {{ fd: number, path: string | null, release: () => void }} `path` is
 *   null when the file has no name. release() may be called more than once.
 */
export function openScratch(kind, { dir = tmpdir(), keepName = process.platform === "win32" } = {}) {
  let path = join(dir, `vg-${kind}-${hostHash()}-${process.pid}-${randomBytes(6).toString("hex")}`);
  let fd = openSync(path, "wx+", 0o600); // exclusive: never someone else's file or link
  if (!keepName) try { unlinkSync(path); path = null; } catch { /* release() tries again */ }
  const release = () => {
    if (fd !== null) { const open = fd; fd = null; closeSync(open); }
    if (path !== null) try { unlinkSync(path); path = null; } catch { /* left for the sweep */ }
    process.off("exit", release);
  };
  // a stop that still runs exit handlers (process.exit, an uncaught error)
  if (path !== null) process.on("exit", release);
  return { fd, path, release };
}

/**
 * A private folder for a throwaway project copy; the caller removes it. The
 * first one a process makes sweeps what killed processes left.
 * @param {"run-sandbox" | "changeset"} kind
 * @returns {string} its path
 */
export function ownedFolder(kind, { dir = tmpdir() } = {}) {
  sweepOnce();
  const path = join(dir, `vg-${kind}-${hostHash()}-${process.pid}-${randomBytes(6).toString("hex")}`);
  mkdirSync(path, { mode: 0o700 }); // fails if the name exists: never someone else's folder
  return path;
}

const NEW_NAME = /^vg-lines-([0-9a-f]{8})-(\d+)-[0-9a-f]{12}$/;
/** A project copy with an owner. One an older version made has none, and stays. */
const COPY_NAME = /^vg-(?:run-sandbox|changeset)-([0-9a-f]{8})-(\d+)-[0-9a-f]{12}$/;
const OLD_NAME = /^vg-lines-[A-Za-z0-9]{6}$/;
/** An older version's folder names no owner. A run writes to it as each thread
 *  is extracted, so an hour without a write means nobody is using it. */
const OLD_IDLE_MS = 60 * 60 * 1000;

/** Whether nothing runs under this pid. A pid used again by another program
 *  reads as running, so its entry stays: too much kept, never too much removed. */
export function gone(pid) {
  try { process.kill(pid, 0); return false; } catch (e) { return e.code === "ESRCH"; }
}

/**
 * Remove what killed runs left: the thread extractor's output and throwaway
 * project copies, only this user's, and only of the exact shapes a run makes.
 * Anything else stays (`vg-spec-` above all: it can hold a person's words).
 * Never throws: what cannot be read or removed is left.
 * @returns {string[]} the names removed
 */
export function sweepAbandoned({ dir = tmpdir(), now = Date.now() } = {}) {
  const removed = [];
  let names;
  try { names = readdirSync(dir).filter((n) => n.startsWith("vg-lines-") || COPY_NAME.test(n)); } catch { return removed; }
  const uid = process.getuid?.();
  const host = hostHash();
  for (const name of names) {
    try {
      const path = join(dir, name);
      const s = lstatSync(path); // never through a link
      if (uid !== undefined && s.uid !== uid) continue;
      const owned = NEW_NAME.exec(name);
      const copy = COPY_NAME.exec(name);
      if (copy) {
        if (!s.isDirectory() || copy[1] !== host || !gone(Number(copy[2]))) continue;
        rmSync(path, { recursive: true, force: true }); // a link inside is removed, never followed
      } else if (owned) {
        if (!s.isFile() || owned[1] !== host || !gone(Number(owned[2]))) continue;
        unlinkSync(path);
      } else {
        if (!OLD_NAME.test(name) || !s.isDirectory()) continue;
        const inside = readdirSync(path);
        if (inside.length > 1 || (inside.length === 1 && inside[0] !== "out.ndjson")) continue;
        const file = inside.length ? lstatSync(join(path, "out.ndjson")) : null;
        if (file && !file.isFile()) continue;
        if (now - Math.max(s.mtimeMs, file?.mtimeMs ?? 0) <= OLD_IDLE_MS) continue;
        if (file) unlinkSync(join(path, "out.ndjson"));
        rmdirSync(path); // not recursive: a file that has just appeared keeps it
      }
      removed.push(name);
    } catch { /* gone meanwhile, or not ours to remove */ }
  }
  return removed;
}

let swept = false;
/** The sweep, once per process. */
export function sweepOnce() {
  if (swept) return;
  swept = true;
  sweepAbandoned();
}
