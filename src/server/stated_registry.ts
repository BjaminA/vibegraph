// THE REGISTRIES: what the parser cannot read and a person can say
// (2026-11-03, M-DECLARED; §5 of a field review on a Python research
// platform: "no project can teach the parser a resolution rule, an effect or a
// deployment source"). Three kinds, one shape, one store:
//
//   import-roots   a folder on the module search path the code does not show
//                  (.vibegraph/import-roots.json)
//   io-effects     a call that reads or writes a file the shipped catalogue
//                  does not know (.vibegraph/io-effects.json)
//   schedule       a process that runs on a schedule (.vibegraph/schedule.json)
//   fact           a stated fact quoted from a document: the goal, who decides
//                  what, the repositories (.vibegraph/facts.json, E7 2026-12-08)
//
// Every entry is cited: a project `file:line` is hashed when the entry is
// written, so an edit to the cited line makes it STALE (said, never silently
// dropped); a host source (`crontab:3`) is cited as what was observed. The
// facts (a zero-token gap report) or a model PROPOSE; a person agrees, in the
// inbox or a terminal (actor.mjs refuses it under Claude Code), and only an
// agreed entry reaches the parser. Modelled on database_binding.ts, the third
// stated file of this shape, which is why the shape is shared now.

import * as fs from "fs";
import * as path from "path";
import { createHash } from "node:crypto";

export type RegistryKind = "import-roots" | "io-effects" | "schedule" | "fact" | "connection";
export const REGISTRY_KINDS: RegistryKind[] = ["import-roots", "io-effects", "schedule", "fact", "connection"];

export interface RegistryEntry<W = Record<string, unknown>> {
  id: string;
  what: W;
  /** where it is seen: a project `file:line`, or a host source (`crontab:3`) */
  cite: string[];
  status: "proposed" | "ratified";
  /** who said it: a person, a model, or the facts (a gap report) */
  by: "human" | "agent" | "facts";
  why?: string;
  at: string;
  /** cite → a hash of the cited line when the entry was written */
  stamp?: Record<string, string>;
  decided?: { who?: string; via?: string; at: string };
}
export interface RegistryTable<W = Record<string, unknown>> { version: 1; kind: RegistryKind; entries: RegistryEntry<W>[]; unread?: unknown[] }

/** What one kind adds: where it lives, what a valid `what` is, when two
 *  entries say the same thing, and how one reads in a line. */
export interface RegistryKindDef<W> {
  kind: RegistryKind;
  file: string;
  validateWhat(w: unknown): string | null;
  same(a: W, b: W): boolean;
  describe(w: W): string;
}

const DEFS = new Map<RegistryKind, RegistryKindDef<any>>();
export function defineRegistryKind<W>(def: RegistryKindDef<W>): RegistryKindDef<W> { DEFS.set(def.kind, def); return def; }
export function registryKind(kind: RegistryKind): RegistryKindDef<any> | undefined { return DEFS.get(kind); }

const ID = /^[A-Za-z0-9][\w.:-]{0,79}$/;
const CITE = /^[^\s"'`]{1,240}$/;

export function validateEntry(def: RegistryKindDef<any>, raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "an entry is an object";
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== "string" || !ID.test(e.id)) return "an id is a short name (letters, digits, . _ : -)";
  if (!Array.isArray(e.cite) || !e.cite.length || !e.cite.every((c) => typeof c === "string" && CITE.test(c))) return "cite where it is seen: at least one `file:line` (or a host source like crontab:3)";
  if (e.status !== "proposed" && e.status !== "ratified") return "status is proposed or ratified";
  if (e.by !== "human" && e.by !== "agent" && e.by !== "facts") return "by is human, agent or facts";
  return def.validateWhat(e.what);
}

const fileOf = (root: string, def: RegistryKindDef<any>) => path.join(root, def.file);

/** The table; an entry this version cannot read is kept on disk as it was. */
export function loadRegistry<W>(root: string, kind: RegistryKind): RegistryTable<W> {
  const def = DEFS.get(kind);
  if (!def) return { version: 1, kind, entries: [] };
  try {
    const t = JSON.parse(fs.readFileSync(fileOf(root, def), "utf-8"));
    const all: unknown[] = Array.isArray(t?.entries) ? t.entries : [];
    return { version: 1, kind, entries: all.filter((e) => validateEntry(def, e) === null) as RegistryEntry<W>[], unread: all.filter((e) => validateEntry(def, e) !== null) };
  } catch { return { version: 1, kind, entries: [] }; }
}

export function saveRegistry(root: string, t: RegistryTable<any>): void {
  const def = DEFS.get(t.kind);
  if (!def) throw new Error(`no registry kind ${t.kind}`);
  const f = fileOf(root, def);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.tmp`, JSON.stringify({ version: 1, kind: t.kind, entries: [...t.entries, ...(t.unread ?? [])] }, null, 2) + "\n", "utf-8");
  fs.renameSync(`${f}.tmp`, f);
}

/** The agreed entries, the only ones the parser reads. */
export const agreedEntries = <W>(root: string | null, kind: RegistryKind): RegistryEntry<W>[] =>
  (root ? loadRegistry<W>(root, kind).entries.filter((e) => e.status === "ratified") : []);

// ── cites ──────────────────────────────────────────────────────────────

const PROJECT_CITE = /^([^:]+):(\d+)$/;
const lineHash = (text: string) => createHash("sha256").update(text.trim()).digest("hex").slice(0, 12);

function citedLine(root: string, cite: string): string | null {
  const m = PROJECT_CITE.exec(cite);
  if (!m || m[1].includes("..") || path.isAbsolute(m[1])) return null;
  try { return fs.readFileSync(path.join(root, m[1]), "utf-8").split("\n")[Number(m[2]) - 1] ?? null; } catch { return null; }
}

/** The hashes of an entry's project cites, as the files are now. */
export function stampCites(root: string, cite: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of cite) { const line = citedLine(root, c); if (line !== null) out[c] = lineHash(line); }
  return out;
}

/** Project cites whose line changed (stale) or no longer exists (gone). */
export function citeState(root: string, e: RegistryEntry<any>): { stale: string[]; gone: string[] } {
  const stale: string[] = [], gone: string[] = [];
  for (const [c, h] of Object.entries(e.stamp ?? {})) {
    const line = citedLine(root, c);
    if (line === null) gone.push(c); else if (lineHash(line) !== h) stale.push(c);
  }
  return { stale, gone };
}

// ── changes ────────────────────────────────────────────────────────────

/** The facts' proposals beside what is kept: an agreed entry, and a person's
 *  or model's proposal, are never replaced by the facts; a facts proposal an
 *  agreed or kept entry already says is not added again. */
export function withProposals<W>(t: RegistryTable<W>, proposed: RegistryEntry<W>[]): RegistryTable<W> {
  const def = DEFS.get(t.kind)!;
  const kept = t.entries.filter((e) => e.status === "ratified" || e.by !== "facts");
  const said = (p: RegistryEntry<W>) => kept.some((k) => k.id === p.id || def.same(k.what, p.what));
  return { ...t, entries: [...kept, ...proposed.filter((p) => !said(p))] };
}

/** A person's decision on one proposed entry (or every one, `*`). */
export function decideEntry<W>(t: RegistryTable<W>, id: string, agree: boolean, by: { who?: string; via?: string }, now = new Date()):
  { table?: RegistryTable<W>; error?: string; n: number } {
  const hit = (e: RegistryEntry<W>) => e.status === "proposed" && (id === "*" || e.id === id);
  const n = t.entries.filter(hit).length;
  if (!n) return { error: `no proposed ${t.kind} entry ${id === "*" ? "is waiting" : id}`, n: 0 };
  const decided = { ...(by.who ? { who: by.who } : {}), ...(by.via ? { via: by.via } : {}), at: now.toISOString() };
  const entries = agree ? t.entries.map((e) => (hit(e) ? { ...e, status: "ratified" as const, decided } : e)) : t.entries.filter((e) => !hit(e));
  return { table: { ...t, entries }, n };
}

/** An entry stated or edited: a person's lands agreed, anyone else's is a
 *  proposal (a model editing an agreed entry sends it back to proposed). */
export function stateEntry<W>(root: string, t: RegistryTable<W>, input: { id: string; what: W; cite: string[]; why?: string }, by: "human" | "agent" | "facts", now = new Date()):
  { table?: RegistryTable<W>; error?: string; entry?: RegistryEntry<W> } {
  const def = DEFS.get(t.kind);
  if (!def) return { error: `no registry kind ${t.kind}` };
  const entry: RegistryEntry<W> = {
    id: input.id, what: input.what, cite: input.cite, ...(input.why ? { why: input.why } : {}),
    status: by === "human" ? "ratified" : "proposed", by, at: now.toISOString(), stamp: stampCites(root, input.cite),
  };
  const err = validateEntry(def, entry);
  if (err) return { error: err };
  const missing = input.cite.filter((c) => PROJECT_CITE.test(c) && citedLine(root, c) === null);
  if (missing.length) return { error: `cited lines not in the project: ${missing.join(", ")}` };
  return { table: { ...t, entries: [...t.entries.filter((e) => e.id !== entry.id), entry] }, entry };
}

/** Every proposed entry of every kind, for the inbox (`<kind>:<id>`). */
export function waitingEntries(root: string): Array<{ kind: RegistryKind; entry: RegistryEntry<any>; line: string }> {
  const out: Array<{ kind: RegistryKind; entry: RegistryEntry<any>; line: string }> = [];
  for (const kind of REGISTRY_KINDS) {
    const def = DEFS.get(kind);
    if (!def) continue;
    for (const e of loadRegistry(root, kind).entries) if (e.status === "proposed") out.push({ kind, entry: e, line: def.describe(e.what) });
  }
  return out;
}
