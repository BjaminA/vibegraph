// IS THIS DOCUMENT TRUSTWORTHY? (2026-10-27, Ben: "vibegraph should ask the
// user whether the readme is trustable"; the question PLAN-M-PLANFLOW C2 left
// open.) A document VibeGraph reads by itself (README, CLAUDE.md, HANDOVER.md,
// docs/) is something a draft may quote only once a person has said it can be
// trusted. Until then it is left out of every draft, and the draft says so.
// The answer is bound to the document's content: an edited README is asked
// about again. A document a person hands over themselves (`plan draft --from`,
// a spec's URL) is trusted by that act and is not gated here.
//
// Kept in .vibegraph/document-trust.json, a stated file (carried by git).

import * as fs from "fs";
import * as path from "path";
import { createHash } from "node:crypto";
import { docFiles } from "./doc_files.ts";
import { projectIgnore } from "./project_ignore.ts";
import type { DecisionDoor } from "../shared/decision_door.ts";

export const DOC_TRUST_FILE = path.join(".vibegraph", "document-trust.json");

export interface DocTrustRecord { trusted: boolean; hash: string; who: string; via?: DecisionDoor; at: string }
export interface DocTrustStore { version: "1"; documents: Record<string, DocTrustRecord> }
/** trusted (as it is now) / not trusted / changed since a person answered / never asked */
export type DocTrustState = "trusted" | "distrusted" | "changed" | "unasked";

export interface ProjectDocument { rel: string; state: DocTrustState; bytes: number; head: string }

const hashOf = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);
const relOf = (root: string, abs: string) => path.relative(root, abs).split(path.sep).join("/");
function readText(abs: string): string | null {
  try { return fs.statSync(abs).size > 512 * 1024 ? null : fs.readFileSync(abs, "utf-8"); } catch { return null; }
}

export function loadDocTrust(root: string): DocTrustStore {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, DOC_TRUST_FILE), "utf-8"));
    if (raw?.version === "1" && raw.documents && typeof raw.documents === "object") return { version: "1", documents: raw.documents };
  } catch { /* none yet, or unreadable: nothing is trusted */ }
  return { version: "1", documents: {} };
}

function saveDocTrust(root: string, s: DocTrustStore): void {
  const file = path.join(root, DOC_TRUST_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(s, null, 2) + "\n", "utf-8");
  fs.renameSync(`${file}.tmp`, file);
}

export function docTrustState(store: DocTrustStore, rel: string, text: string): DocTrustState {
  const r = store.documents[rel];
  if (!r) return "unasked";
  if (r.hash !== hashOf(text)) return "changed";
  return r.trusted ? "trusted" : "distrusted";
}

/** The documents VibeGraph reads by itself, each with where it stands; the
 *  root's README, CLAUDE.md and HANDOVER.md first. */
export function projectDocuments(root: string): ProjectDocument[] {
  const store = loadDocTrust(root);
  const first = ["README.md", "CLAUDE.md", "HANDOVER.md"];
  const out: ProjectDocument[] = [];
  for (const abs of docFiles(root, { maxFiles: 80, depth: 3, ig: projectIgnore(root) })) {
    const text = readText(abs);
    if (text === null) continue;
    const rel = relOf(root, abs);
    const head = (text.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? "").replace(/^#+\s*/, "").slice(0, 120);
    out.push({ rel, state: docTrustState(store, rel, text), bytes: Buffer.byteLength(text), head });
  }
  const rank = (r: string) => { const i = first.indexOf(r); return i < 0 ? first.length : i; };
  return out.sort((a, b) => rank(a.rel) - rank(b.rel) || a.rel.localeCompare(b.rel));
}

/** The finder, keeping only documents a person confirmed, as they were when confirmed. */
export function trustedDocFiles(root: string, opts: { maxFiles?: number; depth?: number } = {}): string[] {
  const store = loadDocTrust(root);
  return docFiles(root, { ...opts, ig: projectIgnore(root) }).filter((abs) => { const t = readText(abs); return t !== null && docTrustState(store, relOf(root, abs), t) === "trusted"; });
}

/** Is this project-relative document trusted as it is now? */
export function isDocTrusted(root: string, rel: string, text?: string): boolean {
  const t = text ?? readText(path.join(root, rel));
  return t !== null && docTrustState(loadDocTrust(root), rel, t) === "trusted";
}

/** What a draft leaves out: the documents never answered, or changed since. */
export function unconfirmedDocs(root: string): string[] {
  return projectDocuments(root).filter((d) => d.state === "unasked" || d.state === "changed").map((d) => d.rel);
}

/** One line a draft adds to what it left out, or null when nothing waits. */
export function unconfirmedNote(root: string): string | null {
  const u = unconfirmedDocs(root);
  if (!u.length) return null;
  return `${u.length} project document${u.length === 1 ? "" : "s"} not confirmed as trustworthy, left out of this draft (${u.slice(0, 4).join(", ")}${u.length > 4 ? ", …" : ""}): confirm them in the inbox or with \`vibegraph-knowledge sources trust <file>\``;
}

/** A person's answer for some documents (`all`: every one not yet trusted). */
export function decideDocTrust(root: string, rels: readonly string[] | "all", trusted: boolean, by: { who: string; via?: DecisionDoor }, now: Date = new Date()): { ok: boolean; detail: string } {
  const docs = projectDocuments(root);
  const known = new Map(docs.map((d) => [d.rel, d]));
  const targets = rels === "all" ? docs.filter((d) => d.state !== (trusted ? "trusted" : "distrusted")).map((d) => d.rel) : [...new Set(rels)];
  if (!targets.length) return { ok: false, detail: rels === "all" ? "no document waits for that answer" : "name a document" };
  // any document file inside the project (the direction draft reads docs/ deeper than the finder)
  const isDoc = (r: string) => /\.(md|mdx|txt|rst)$/i.test(r) && !path.isAbsolute(r) && !r.split(/[\\/]/).includes("..") && readText(path.join(root, r)) !== null;
  const unknown = targets.filter((r) => !known.has(r) && !isDoc(r));
  if (unknown.length) return { ok: false, detail: `not a project document VibeGraph reads: ${unknown.join(", ")} (\`vibegraph-knowledge sources\` lists them)` };
  const store = loadDocTrust(root);
  for (const rel of targets) {
    const text = readText(path.join(root, rel));
    if (text === null) continue;
    store.documents[rel] = { trusted, hash: hashOf(text), who: by.who, ...(by.via ? { via: by.via } : {}), at: now.toISOString() };
  }
  saveDocTrust(root, store);
  return { ok: true, detail: `${trusted ? "trusted" : "not trusted"}: ${targets.join(", ")}${trusted ? "; drafts may quote them as they are now (an edit asks again)" : "; drafts leave them out"}` };
}
