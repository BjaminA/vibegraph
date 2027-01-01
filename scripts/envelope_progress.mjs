// WHAT A STOPPED BUILD KEEPS (2026-12-29). A build used to
// write its cache once, at the end. A hook killed at its limit had written
// nothing, so the next one started again from the same place and was killed at
// the same limit: on a large project no hook ever finished. Now each step's
// output is a blob as soon as it exists, and `progress.json`, beside
// `meta.json` and of the same shape, names what is there so far. The next build
// reads both. A hard kill loses the step it was in: one batch of parses, one
// language's links, or the thread being written.
//
// Nothing here is trusted because it is recent. A parse is used under its
// file's content hash, a link or discovery step under the hash of everything it
// was given, a thread under the linked files it was extracted from
// (envelope_threads.mjs). Progress made in another state of the project gives
// what still matches and nothing else.
//
// THREADS. The extractor writes one line per thread. Under a cache those lines
// go to a file in the cache folder instead of a nameless one, so a stop keeps
// every whole line. The other way, extracting in batches, would send the whole
// linked project (72 MB of JSON here) through a pipe and an index of it once
// per batch; keeping the lines costs one read of them, by the next build only.
//
// `progress.json` says who wrote it. Two builds at once each write their own
// view of the same content-named blobs, whole and atomically; the last one is
// what a later build finds, and a blob the other's clean-up removed is made
// again. Progress is removed when a build completes, unless its owner runs on.
import { closeSync, openSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { getBlob, pruneBlobs, putBlob, writeAtomic } from "./envelope_store.mjs";
import { gone, hostHash } from "./temp_files.mjs";
import { readLines } from "./regen_polyglot.mjs";

const PROGRESS = "progress.json";
const LINES = /^lines-([0-9a-f]{8})-(\d+)-[0-9a-f]{12}\.ndjson$/;
const STALE_MS = 10 * 60 * 1000;

const readJson = (path) => { try { return JSON.parse(readFileSync(path, "utf-8")); } catch { return null; } };
const drop = (path) => { try { rmSync(path, { force: true }); } catch { /* left for a later run */ } };

/** Every blob a manifest names, whichever of the two it is. */
export function blobsNamed(m) {
  if (!m) return [];
  return [...Object.values(m.parsed ?? {}).map((p) => p.blob), ...Object.values(m.files ?? {}), ...Object.values(m.steps ?? {}).map((s) => s.blob),
    ...(m.threads ?? []), ...(m.done?.threads ?? []), ...(m.shell ? [m.shell] : [])];
}

/** Whether another process that is still running wrote this. */
const busy = (m) => !!m?.owner && !(m.owner.host === hostHash() && (m.owner.pid === process.pid || gone(m.owner.pid)));

/**
 * What a stopped build left, and this build's own record of itself.
 * @param dir the project's cache folder
 * @param head {{ version, root, key }} what every manifest starts with
 * @param meta the last complete build's manifest, when it still applies
 */
export function openProgress(dir, head, meta = null) {
  const found = readJson(join(dir, PROGRESS));
  const before = found?.version === head.version && found.key.tool === head.key.tool && found.key.ctx === head.key.ctx ? found : null;
  const owner = { host: hostHash(), pid: process.pid };
  // what is carried over unread must survive a stop before it is reached
  const state = { parsed: {}, files: { ...meta?.files, ...before?.files }, links: { ...meta?.links, ...before?.links }, steps: { ...meta?.steps, ...before?.steps }, done: before?.done ?? null };
  const mine = []; // lines files this build may have written to
  const save = () => writeAtomic(join(dir, PROGRESS), JSON.stringify({ ...head, owner, ...state }));

  return {
    before, state, save,
    /** Put away what nothing names any more, before adding to it: builds that
     *  are stopped again and again must not pile up. */
    tidy(last) {
      if (busy(found)) return;
      pruneBlobs(dir, new Set([...blobsNamed(last), ...blobsNamed(before)]));
      let names = [];
      try { names = readdirSync(dir); } catch { return; }
      for (const n of names) {
        const p = join(dir, n);
        const line = LINES.exec(n);
        if (line && before?.done?.lines !== n && (line[1] === hostHash() ? gone(Number(line[2])) : old(p))) drop(p);
        else if (n.endsWith(".tmp") && old(p)) drop(p);
      }
    },
    /** Threads an earlier build had finished: { state they belong to, threads by blob name or null }. */
    threadsBefore(names) {
      const done = before?.done;
      if (!done) return null;
      const threads = [];
      for (const b of done.threads ?? []) try { const t = getBlob(dir, b); names.set(t, b); threads.push(t); } catch { /* extracted again */ }
      if (done.lines) try {
        const fd = openSync(join(dir, done.lines), "r");
        // a kill can cut the last line short: it does not parse, and is not used
        try { threads.push(...readLines(fd).items.filter((t) => t?.seed && t.entryPointId !== undefined)); } finally { closeSync(fd); }
      } catch { /* gone: extracted again */ }
      return { files: done.files, facts: done.facts, threads };
    },
    /** Threads are about to be extracted from these linked files: keep the
     *  reused ones, and say where the new lines will be. */
    startThreads(facts, kept, names) {
      const lines = `lines-${owner.host}-${owner.pid}-${randomBytes(6).toString("hex")}.ndjson`;
      const threads = kept.map((t) => { const b = putBlob(dir, () => JSON.stringify(t), names.get(t) ?? null); names.set(t, b); return b; });
      const last = state.done?.lines;
      state.done = { files: { ...state.files }, facts, threads, lines };
      save();
      mine.push(lines);
      if (last && !busy(found)) drop(join(dir, last)); // its threads are blobs now
      return join(dir, lines);
    },
    /** The build is complete and its manifest written: nothing here is needed. */
    finish(last) {
      for (const n of mine) drop(join(dir, n));
      const now = readJson(join(dir, PROGRESS));
      const other = busy(now) ? now : null;
      if (now && !other) { drop(join(dir, PROGRESS)); if (now.done?.lines) drop(join(dir, now.done.lines)); }
      pruneBlobs(dir, new Set([...blobsNamed(last), ...blobsNamed(other)]));
    },
  };
}

const old = (p) => { try { return Date.now() - statSync(p).mtimeMs > STALE_MS; } catch { return false; } };
