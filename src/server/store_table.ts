// The project's data stores, as a person ratified them (2026-10-30, a field
// review: a file zone existed only when a variable's name said "cache" or
// "data", so a project writing `dist/`, `data/<type>/*.json` and an append-only
// log had none). Which folders are records, generated output, logs, archives,
// caches or secrets differs per project, so it is STATED, not hard-coded; what
// is general is the mechanism, the architecture groups' own: VibeGraph proposes
// from facts, zero tokens, and a person agrees or rejects each entry.
//
// Proposed from:
//   - the paths the code writes and reads (receiver_types.py's fsPath), each
//     folder a store with its writers and readers;
//   - `.gitignore` entries (an ignored folder written by the code is
//     generated output, one never written a cache; a secret-shaped name is a
//     secret);
//   - folders holding a JSON Schema (`*.schema.json`) or records naming one
//     (`"$schema"`);
//   - CI comparing generated output (`git diff --exit-code -- dist`).
// The kind is read from those and from the folder's name; the evidence is kept
// on the entry. `.vibegraph/stores.json`; rules and the hooks read only the
// RATIFIED entries.

import * as fs from "fs";
import * as path from "path";
import { writePath } from "./integrity_checks.ts";
import { pathAllowed, isTestFile } from "../shared/path_match.ts";
import { readCiWorkflow, scriptLines } from "./ci_steps.ts";
import { collectionStores, type CollectionFacts } from "./store_collections.ts";

export const STORE_KINDS = ["records", "generated", "append-only", "secret", "cache", "archive", "vocabulary"] as const;
export type StoreKind = typeof STORE_KINDS[number];
export interface StoreEntry {
  glob: string;
  kind: StoreKind;
  writers: string[];
  readers: string[];
  evidence: string[];
  status: "proposed" | "ratified";
  /** 2026-10-30: a collection the data map found, with its conventions (store_collections.ts) */
  collection?: CollectionFacts;
  /** 2026-10-30: the trees and lookups a single file holds */
  vocabulary?: Array<{ at: string; kind: string; nodes: number }>;
  decided?: { who?: string; via?: string; at: string };
}
export interface StoreTable { version: 1; entries: StoreEntry[] }

const FILE = "stores.json";
const fileOf = (root: string) => path.join(root, ".vibegraph", FILE);

export function loadStores(root: string): StoreTable {
  try {
    const t = JSON.parse(fs.readFileSync(fileOf(root), "utf-8"));
    return { version: 1, entries: Array.isArray(t?.entries) ? t.entries.filter((e: StoreEntry) => typeof e?.glob === "string" && STORE_KINDS.includes(e.kind)) : [] };
  } catch { return { version: 1, entries: [] }; }
}

export function saveStores(root: string, t: StoreTable): void {
  fs.mkdirSync(path.dirname(fileOf(root)), { recursive: true });
  const tmp = `${fileOf(root)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(t, null, 2) + "\n", "utf-8");
  fs.renameSync(tmp, fileOf(root));
}

export const ratifiedStores = (root: string): StoreEntry[] => loadStores(root).entries.filter((e) => e.status === "ratified");

/** The most specific entry covering a project path. */
export function storeFor(entries: readonly StoreEntry[], rel: string): StoreEntry | null {
  const hits = entries.filter((e) => pathAllowed(rel, [e.glob]));
  return hits.sort((a, b) => b.glob.length - a.glob.length)[0] ?? null;
}

// ── what the name says ───────────────────────────────────────────────

const BY_NAME: Array<[RegExp, StoreKind]> = [
  [/(^|\/)(\.env[^/]*|secrets?|credentials?)(\/|$)|\.(pem|key|p12|pfx)$/i, "secret"],
  [/(^|\/)_?(archive|archives|archived|attic)(\/|$)/i, "archive"],
  [/(^|\/)(logs?|ledgers?|journal|audit)(\/|$)|\.log$|(^|\/)(log|journal|ledger)\.(md|txt|jsonl)$/i, "append-only"],
  [/(^|\/)(\.?cache|tmp|temp)(\/|$)/i, "cache"],
  [/(^|\/)(dist|build|out|generated|gen)(\/|$)/i, "generated"],
];
const kindByName = (glob: string): StoreKind | null => BY_NAME.find(([re]) => re.test(glob))?.[1] ?? null;

// 2026-11-03 (M-BINDINGS, a field review read a `.pem` the store proposal
// called a secret as a leaked secret; it held one certificate and no key):
// a PEM file is read by its ARMOR lines only (`-----BEGIN X-----`), never its
// body. A certificate, a public key or a request is public material.
const PEM_FILE = /\.(pem|crt|cer)$/i;
const PUBLIC_PEM = /^(CERTIFICATE|TRUSTED CERTIFICATE|X509 CRL|CERTIFICATE REQUEST|NEW CERTIFICATE REQUEST|PUBLIC KEY)$/;
/** "public", "private", or null when the file cannot be read as PEM (the name decides, as before). */
function pemHolds(root: string, rel: string): "public" | "private" | null {
  try {
    const p = path.join(root, rel);
    if (fs.statSync(p).size > 1_000_000) return null;
    const kinds = [...fs.readFileSync(p, "utf-8").matchAll(/^-----BEGIN ([A-Z0-9 ]{1,40})-----\s*$/gm)].map((m) => m[1]);
    if (!kinds.length) return null;
    return kinds.every((k) => PUBLIC_PEM.test(k)) ? "public" : "private";
  } catch { return null; }
}
/** tooling folders that hold no project data */
const TOOLING = /^(node_modules|\.venv|venv|env|__pycache__|\.git|\.idea|\.vscode|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.tox|\.vibegraph|\.claude|\.next|\.turbo|target|coverage|\.nyc_output|\.pydeps|site-packages)$/;

// ── inference ────────────────────────────────────────────────────────

interface IrLike { nodes?: Array<{ id: string; effectKind?: string; effectOp?: string; fsPath?: string }> }
interface Candidate { glob: string; kind: StoreKind | null; writers: Set<string>; readers: Set<string>; evidence: Set<string> }

/** A path's store glob: its folder (`data/orgs/**`), or the file itself at the root. */
function globOf(p: string): string | null {
  // a part the code computes that the parser's text cut short is no path
  if (/[{}()[\]"'`]/.test(p)) return null;
  const segs = p.split("/").filter(Boolean);
  if (!segs.length) return null;
  const last = segs[segs.length - 1];
  // `out.json` and `*.json` are files; `.cache` is a dot-folder
  const isFile = /\*/.test(last) || /.\.[A-Za-z0-9]+$/.test(last);
  const dir = isFile ? segs.slice(0, -1) : segs;
  if (!dir.length) return isFile && !last.includes("*") ? last : null;
  if (TOOLING.test(dir[0])) return null;
  return `${dir.join("/")}/**`;
}

function walkFiles(root: string, max = 20000): string[] {
  const out: string[] = [];
  const visit = (rel: string, depth: number) => {
    if (out.length >= max || depth > 5) return;
    let list: fs.Dirent[];
    try { list = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (e.name.startsWith(".") && e.name !== ".github") continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!TOOLING.test(e.name)) visit(r, depth + 1); }
      else if (e.isFile()) out.push(r);
    }
  };
  visit("", 0);
  return out;
}

export function proposeStores(root: string, files: Readonly<Record<string, IrLike>>, notes: string[] = []): Omit<StoreEntry, "status">[] {
  const by = new Map<string, Candidate>();
  const at = (glob: string) => { let c = by.get(glob); if (!c) { c = { glob, kind: null, writers: new Set(), readers: new Set(), evidence: new Set() }; by.set(glob, c); } return c; };
  // the code's own paths
  for (const [file, ir] of Object.entries(files)) {
    if (isTestFile(file)) continue;
    for (const n of ir.nodes ?? []) {
      if (n.effectKind !== "fs" || !n.effectOp) continue;
      const w = writePath(file, n.fsPath);
      // a path whose folder the code computes says nothing about where it is
      const glob = w && w.base !== "computed" ? globOf(w.path) : null;
      if (!glob) continue;
      const c = at(glob);
      (n.effectOp === "read" ? c.readers : c.writers).add(file);
      c.evidence.add(`code: ${file} ${n.effectOp}s ${w!.path}`);
    }
  }
  // .gitignore
  let gi: string[] = [];
  try { gi = fs.readFileSync(path.join(root, ".gitignore"), "utf-8").split(/\r?\n/); } catch { gi = []; }
  gi.forEach((raw, i) => {
    const line = raw.trim().replace(/^\//, "");
    if (!line || line.startsWith("#") || line.startsWith("!") || /[[\]?]/.test(line)) return;
    const name = line.replace(/\/$/, "");
    if (TOOLING.test(name.split("/")[0])) return;
    let secret = kindByName(name) === "secret";
    const folder = line.endsWith("/") || (!name.includes(".") && !name.includes("*"));
    // a certificate on disk is public material, whatever its name says
    if (secret && !folder && PEM_FILE.test(name) && !name.includes("*") && pemHolds(root, name) === "public") {
      notes.push(`${name} is not proposed as a secret: it holds a certificate or a public key and no private key (read by its PEM armor lines only)`);
      secret = false;
    }
    if (!secret && !folder) return; // one ignored file that is not a secret: not a store
    // an unanchored gitignore line matches at any depth
    const glob = folder ? `${name}/**` : name.includes("/") || raw.trim().startsWith("/") ? name : `**/${name}`;
    const c = at(glob);
    c.evidence.add(`.gitignore:${i + 1}`);
    if (secret) c.kind = "secret";
  });
  // JSON Schemas and CI comparisons, from the files on disk
  const all = walkFiles(root);
  for (const f of all.filter((x) => /\.schema\.json$/.test(x))) {
    const glob = globOf(f);
    if (glob) { const c = at(glob); c.kind ??= "records"; c.evidence.add(`schema: ${f}`); }
  }
  const jsonDirs = new Map<string, string[]>();
  for (const f of all) if (f.endsWith(".json") && !f.endsWith(".schema.json")) { const d = f.split("/").slice(0, -1).join("/"); if (d) jsonDirs.set(d, [...(jsonDirs.get(d) ?? []), f]); }
  for (const [d, list] of jsonDirs) {
    if (list.length < 2) continue;
    const named = list.slice(0, 2).every((f) => { try { return /"\$schema"\s*:/.test(fs.readFileSync(path.join(root, f), "utf-8").slice(0, 2048)); } catch { return false; } });
    if (named) { const c = at(`${d}/**`); c.kind ??= "records"; c.evidence.add(`records naming a $schema: ${list[0]}`); }
  }
  for (const f of all.filter((x) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(x))) {
    let text = "";
    try { text = fs.readFileSync(path.join(root, f), "utf-8"); } catch { continue; }
    // the scripts the workflow runs (ci_steps.ts), not its comments or names
    const wf = readCiWorkflow(f, text);
    for (const { text: l, line } of wf ? scriptLines(wf) : []) {
      if (l.trim().startsWith("#")) continue; // a shell comment runs nothing
      for (const m of l.matchAll(/git diff --exit-code(?:\s+--)?\s+([^\s|;&]+)/g)) {
        const target = m[1].replace(/^\.\//, "").replace(/\/$/, "");
        const glob = target.includes(".") ? target : `${target}/**`;
        const c = at(glob); c.kind = "generated"; c.evidence.add(`ci: ${f}:${line}`);
      }
    }
  }
  const out: Omit<StoreEntry, "status">[] = [...by.values()].map((c) => ({
    glob: c.glob,
    kind: c.kind ?? kindByName(c.glob) ?? (c.evidence.size && [...c.evidence].every((e) => e.startsWith(".gitignore")) ? (c.writers.size ? "generated" : "cache") : "records"),
    writers: [...c.writers].sort(), readers: [...c.readers].sort(), evidence: [...c.evidence].slice(0, 6),
  }));
  // 2026-10-30: the data map's collections and vocabularies, their conventions attached;
  // a collection in a folder already proposed as records joins that entry
  for (const p of collectionStores(root, files)) {
    const folder = p.glob.replace(/\/\*$/, "");
    const same = out.find((e) => e.glob === p.glob || (p.kind === "records" && e.kind === "records" && e.glob === `${folder}/**` && !folder.includes("*")));
    if (same) {
      same.collection ??= p.collection; same.vocabulary ??= p.vocabulary;
      same.evidence = [...p.evidence, ...same.evidence].slice(0, 6);
      same.writers = [...new Set([...same.writers, ...p.writers])].sort(); same.readers = [...new Set([...same.readers, ...p.readers])].sort();
    } else out.push(p);
  }
  return out.sort((a, b) => a.glob.localeCompare(b.glob));
}

/** The table with this proposal: ratified entries stay as they are; earlier
 *  proposals are replaced by the new ones. */
export function withProposal(t: StoreTable, proposed: Omit<StoreEntry, "status">[]): StoreTable {
  const kept = t.entries.filter((e) => e.status === "ratified");
  const fresh = proposed.filter((p) => !kept.some((k) => k.glob === p.glob)).map((p) => ({ ...p, status: "proposed" as const }));
  return { version: 1, entries: [...kept, ...fresh] };
}

/** A person's decision on one entry (or every proposed one, `*`). */
export function decideStore(t: StoreTable, glob: string, agree: boolean, by: { who?: string; via?: string }, now = new Date()):
  { table?: StoreTable; error?: string; n: number } {
  const hit = (e: StoreEntry) => e.status === "proposed" && (glob === "*" || e.glob === glob);
  const n = t.entries.filter(hit).length;
  if (!n) return { error: `no proposed store ${glob === "*" ? "is waiting" : glob}`, n: 0 };
  const decided = { ...(by.who ? { who: by.who } : {}), ...(by.via ? { via: by.via } : {}), at: now.toISOString() };
  const entries = agree ? t.entries.map((e) => (hit(e) ? { ...e, status: "ratified" as const, decided } : e)) : t.entries.filter((e) => !hit(e));
  return { table: { version: 1, entries }, n };
}
