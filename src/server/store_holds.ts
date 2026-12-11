// What VibeGraph knows a path holds, for a guard that runs BEFORE a command
// (2026-12-10, from the gstack review: an agent gate checks a destructive
// shell command before it runs, and needs to know whether its target is the
// project's data). Zero tokens and NO parse: it reads `.vibegraph/stores.json`
// and the folder, so it answers in milliseconds where a derived answer (the
// data zones) would take a pass over the project.
//
// Answers, per path:
//   store          the RATIFIED store that covers it (store_table.ts)
//   stated         it is one of the files a person stated under .vibegraph/
//   contains       ratified stores under it, when it is a folder
//   containsStated stated files under it
//   coversProject  it is the project root, or a folder above it
//
// Limits, said in the output too: a PROPOSED store is not counted (nobody
// agreed it); the data zones the code derives are not read here; a store
// whose glob fixes no folder (`**/.env`) is found under a folder only by a
// bounded walk of what is on disk now, and `partly` says when the bound hit.
// VibeGraph blocks nothing with this: the caller decides.

import fs from "node:fs";
import path from "node:path";
import { loadStores, storeFor, type StoreEntry } from "./store_table.ts";
import { pathAllowed } from "../shared/path_match.ts";
import { STATED_FILES, STATED_DIRS } from "./stated_files.ts";

/** Agreed by a person, kept beside STATED_FILES' rules and plans. Listed here
 *  and not in stated_files.ts: that list also decides what a hooked run
 *  snapshots, which this command must not change. */
const AGREED_FILES = ["stores.json", "databases.json", "import-roots.json", "io-effects.json", "schedule.json", "claims.json"];
const STATED = new Set([...STATED_FILES, ...AGREED_FILES]);

const WALK_LIMIT = 5000;
const SKIP = new Set([".git", "node_modules"]);

export interface HeldStore { glob: string; kind: string }
export interface Held {
  /** as given */
  path: string;
  /** project-relative, posix; "" is the root; null outside the project */
  rel: string | null;
  outside: boolean;
  exists: boolean;
  directory: boolean;
  coversProject: boolean;
  stated: string | null;
  store: HeldStore | null;
  contains: HeldStore[];
  containsStated: string[];
  /** the walk for a store with no fixed folder stopped at its bound */
  partly: boolean;
}
export interface HoldsReport { root: string; ratified: number; proposedNotCounted: number; paths: Held[]; limits: string }

export const HOLDS_LIMITS = "Ratified stores (.vibegraph/stores.json) and stated files only: a proposed store is not counted, and the data zones the code derives are not read (run `data-zones` for those). A store whose glob fixes no folder is found under a folder by a walk of at most 5,000 entries.";

/** The real path of the nearest part of `p` that exists, with the rest kept. */
function realish(p: string): string {
  let at = path.resolve(p);
  const rest: string[] = [];
  for (;;) {
    try { return path.join(fs.realpathSync(at), ...rest); } catch { /* not there: try its parent */ }
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    rest.unshift(path.basename(at));
    at = up;
  }
}

const posix = (p: string) => p.split(path.sep).join("/");
const brief = (e: StoreEntry): HeldStore => ({ glob: e.glob, kind: e.kind });

/** The folder a glob fixes: `data/` of `data/**`, `` of `**\/.env`; a plain
 *  path is its own prefix. */
function fixedPrefix(glob: string): string {
  const cut = glob.search(/[*?[{]/);
  if (cut < 0) return glob;
  return glob.slice(0, glob.lastIndexOf("/", cut) + 1);
}

function statedAt(rel: string): string | null {
  if (!rel.startsWith(".vibegraph/")) return null;
  const inner = rel.slice(".vibegraph/".length);
  if (STATED.has(inner)) return rel;
  const top = inner.split("/")[0];
  return STATED_DIRS.includes(top) ? `.vibegraph/${top}/` : null;
}

function statedUnder(root: string, rel: string): string[] {
  const vg = path.join(root, ".vibegraph");
  const all = [
    ...[...STATED].filter((f) => fs.existsSync(path.join(vg, f))).map((f) => `.vibegraph/${f}`),
    ...STATED_DIRS.filter((d) => fs.existsSync(path.join(vg, d))).map((d) => `.vibegraph/${d}/`),
  ].sort();
  return rel === "" ? all : all.filter((s) => s.startsWith(`${rel}/`));
}

/** Files under a folder, project-relative, up to the bound. */
function filesUnder(root: string, rel: string): { files: string[]; partly: boolean } {
  const files: string[] = [];
  let seen = 0;
  let partly = false;
  const walk = (dir: string, at: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (partly) return;
      if (++seen > WALK_LIMIT) { partly = true; return; }
      const r = at ? `${at}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), r); } else files.push(r);
    }
  };
  walk(path.join(root, rel), rel);
  return { files, partly };
}

export function holdsFor(rootIn: string, paths: readonly string[], cwd = process.cwd()): HoldsReport {
  const root = realish(rootIn);
  const table = loadStores(root);
  const ratified = table.entries.filter((e) => e.status === "ratified");
  const out: Held[] = [];
  for (const given of paths) {
    const abs = realish(path.resolve(cwd, given));
    const relRaw = posix(path.relative(root, abs));
    const down = path.relative(abs, root); // from the path to the root: no ".." when the path is above it
    const coversProject = relRaw === "" || (down !== "" && !down.startsWith("..") && !path.isAbsolute(down));
    const outside = relRaw.startsWith("..") || path.isAbsolute(relRaw);
    let st: fs.Stats | null = null;
    try { st = fs.statSync(abs); } catch { /* not there */ }
    const held: Held = { path: given, rel: outside ? null : relRaw, outside, exists: !!st, directory: !!st?.isDirectory(), coversProject, stated: null, store: null, contains: [], containsStated: [], partly: false };
    if (coversProject) {
      // everything the project states and stores is under it
      held.contains = ratified.map(brief);
      held.containsStated = statedUnder(root, "");
    } else if (!outside) {
      const rel = relRaw;
      held.stated = statedAt(rel);
      const own = storeFor(ratified, rel);
      held.store = own ? brief(own) : null;
      held.containsStated = rel === ".vibegraph" || rel.startsWith(".vibegraph/") ? statedUnder(root, rel) : [];
      // a folder (or a path not there yet, which may be named as one)
      if (!st || st.isDirectory()) {
        let walked: { files: string[]; partly: boolean } | null = null;
        for (const e of ratified) {
          if (e === own) continue;
          const prefix = fixedPrefix(e.glob);
          if (prefix.startsWith(`${rel}/`)) { held.contains.push(brief(e)); continue; }
          // no fixed folder, or one above this folder: only the disk can say
          if (st && (prefix === "" || `${rel}/`.startsWith(prefix))) {
            walked ??= filesUnder(root, rel);
            if (walked.files.some((f) => pathAllowed(f, [e.glob]))) held.contains.push(brief(e));
            held.partly = held.partly || walked.partly;
          }
        }
      }
    }
    out.push(held);
  }
  return { root: posix(root), ratified: ratified.length, proposedNotCounted: table.entries.length - ratified.length, paths: out, limits: HOLDS_LIMITS };
}

/** One line a person reads, per path. */
export function holdsLine(h: Held): string {
  if (h.coversProject) return `${h.path}: the project itself${h.rel === "" ? "" : ", or a folder above it"}: ${h.contains.length} ratified store(s) and ${h.containsStated.length} stated file(s) are under it`;
  if (h.outside) return `${h.path}: outside the project`;
  const said: string[] = [];
  if (h.stated) said.push(`a stated file (${h.stated})`);
  if (h.store) said.push(`in the ratified ${h.store.kind} store ${h.store.glob}`);
  if (h.contains.length) said.push(`holds ${h.contains.map((s) => `${s.glob} (${s.kind})`).join(", ")}`);
  if (h.containsStated.length && !h.stated) said.push(`holds ${h.containsStated.length} stated file(s)`);
  if (h.partly) said.push("partly walked");
  return `${h.path}: ${said.length ? said.join("; ") : "no ratified store and no stated file"}`;
}
