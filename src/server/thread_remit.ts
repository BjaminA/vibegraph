// M-SKILL.1 — the remit index: which thread OWNS which code, deterministically.
//
// A thread's remit is provable from the IR — the nodes it walks, the files it
// reaches, the symbols it binds. This module turns latestThreads into that
// index and matches a chat question against it LEXICALLY: only exact,
// code-shaped tokens count, never a semantic guess. Zero matches means the
// caller behaves exactly as if this module did not exist — that no-op
// guarantee is the routing floor.
//
// Pure: no server state, no LLM, no fs. The caller memoizes per latestThreads
// identity (reassigned on boot parse and every M26 refreshDerived).

import { extractNodeIdTokens } from "./citations.ts";
import { LANGUAGES } from "../shared/languages.ts";

// Minimal structural inputs (ProjectThread.nodes is unknown[] on the wire;
// we read only the fields the remit needs, absent fields simply add nothing).
interface RemitNodeShape {
  kind?: unknown;
  id?: unknown;
  label?: unknown;
  irNodeId?: unknown;
  qualifiedTarget?: unknown;
  receiverBoundFrom?: unknown;
}
export interface RemitThreadInput {
  seed: { file: string; qualifiedName: string; irNodeId?: string };
  entryPointId: string | null;
  nodes: unknown[];
  filesReached: string[];
}

export interface ThreadRemit {
  entryPointId: string;
  qualifiedName: string;
  files: Set<string>;
  nodeIds: Set<string>;
  symbols: Set<string>;
  /** Symbols derived from the SEED itself — the thread OWNS these names.
   *  A seed hit outranks a pass-through mention in another thread. */
  seedSymbols: Set<string>;
  /** The seed's own IR node id (owner signal for node-click dispatch). */
  seedNodeId: string | null;
}

export interface RemitMatchToken {
  kind: "node-id" | "file" | "symbol";
  token: string;
}
export interface RemitMatch {
  entryPointId: string;
  qualifiedName: string;
  matchedOn: RemitMatchToken[];
  score: number;
}

// Specificity ranking: a structural node id names ONE construct; a seed
// symbol means the thread OWNS the name; a file names a scope; a plain
// symbol is the loosest (many threads walk the same function).
const KIND_SCORE: Record<RemitMatchToken["kind"], number> = {
  "node-id": 4,
  file: 2,
  symbol: 1,
};
const SEED_SYMBOL_SCORE = 3;

/** "db:query" also enters as "db.query" (the form a human types) plus its
 *  bare segments — which only ever match when the question writes them
 *  code-shaped (backticked / dotted / underscored / called). */
function addSymbolForms(symbols: Set<string>, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  symbols.add(trimmed);
  if (trimmed.includes(":")) symbols.add(trimmed.replace(/:/g, "."));
  for (const seg of trimmed.split(/[.:]/)) if (seg) symbols.add(seg);
}

/** A name as written, without its segments (a terminal outside the project). */
function addWholeName(symbols: Set<string>, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  symbols.add(trimmed);
  if (trimmed.includes(":")) symbols.add(trimmed.replace(/:/g, "."));
}

export function buildRemitIndex(threads: RemitThreadInput[]): ThreadRemit[] {
  const index: ThreadRemit[] = [];
  for (const thread of threads) {
    if (!thread.entryPointId) continue; // skills/agents are keyed by entry point
    const files = new Set<string>([thread.seed.file, ...thread.filesReached]);
    const nodeIds = new Set<string>();
    const symbols = new Set<string>();
    const seedSymbols = new Set<string>();
    addSymbolForms(seedSymbols, thread.seed.qualifiedName);
    for (const s of seedSymbols) symbols.add(s);
    for (const raw of thread.nodes) {
      const n = raw as RemitNodeShape;
      if (typeof n.irNodeId === "string") nodeIds.add(n.irNodeId);
      // 2026-10-19 (PLAN-M-RULES M4, class 1): a NAME's segments identify the
      // project's own code (`alerts.notify` → `notify`), not a library call's:
      // every `z.number(…)` made `number` a symbol of 22 threads on the MCP
      // SDK, and a bug report saying "`number`-typed" was routed to three
      // unrelated examples whose contracts filled the inline limit. An
      // external / dynamic / unresolved terminal keeps its whole name.
      const add = n.kind === undefined || n.kind === "seed" || n.kind === "step" ? addSymbolForms : addWholeName;
      if (typeof n.id === "string") add(symbols, n.id);
      if (typeof n.label === "string") add(symbols, n.label);
      if (typeof n.qualifiedTarget === "string") add(symbols, n.qualifiedTarget);
      if (typeof n.receiverBoundFrom === "string") add(symbols, n.receiverBoundFrom);
    }
    index.push({
      entryPointId: thread.entryPointId,
      qualifiedName: thread.seed.qualifiedName,
      files,
      nodeIds,
      symbols,
      seedSymbols,
      seedNodeId: typeof thread.seed.irNodeId === "string" ? thread.seed.irNodeId : null,
    });
  }
  return index;
}

// ── question tokenization (false-positive-hostile) ─────────────────────
// A bare English word never matches: a symbol candidate must be backticked,
// dotted, underscored, or written as a call. File tokens must be shaped
// like a REGISTERED language's source file (M-LANG6: the extension
// alternation is built from the registry, so a question naming
// deploy.sh or db.ts routes exactly like one naming app.py).
// Node-id tokens use the pinned grammar from citations.ts.

const SOURCE_EXT_ALTERNATION = LANGUAGES
  .flatMap((l) => l.extensions)
  .map((e) => e.slice(1))
  .join("|");
// 2026-10-20 (live setup run): a path segment may carry the folder
// conventions frameworks route by — Next.js `(group)`, `[id]`, `[...slug]`,
// `@slot`, SvelteKit `+page` — or a question naming
// `app/(chat)/api/vote/route.ts` matched only `api/vote/route.ts`, which no
// file is, and the thread it names was never routed. The file part may hold
// dots (`a.test.ts`, `[...slug].tsx`).
const FILE_TOKEN_RE = new RegExp(
  `(?:[A-Za-z0-9_\\-.()\\[\\]@+]+\\/)*[A-Za-z0-9_\\-.()\\[\\]@+]+\\.(?:${SOURCE_EXT_ALTERNATION})\\b`,
  "g",
);
/** A file token without the prose around it: "(see app/x.ts" loses its "(". */
const trimFileToken = (t: string): string => {
  let s = t;
  const opens = (x: string) => (x.match(/\(/g) ?? []).length - (x.match(/\)/g) ?? []).length;
  while (s.startsWith("(") && opens(s) > 0) s = s.slice(1);
  return s;
};
// One line only: a stray backtick, or a fence, must not pair with the next
// line's and turn every span after it inside out (2026-12-28, h034).
const BACKTICK_RE = /`([^`\n]+)`/g;
// Written like a path or a file name, whatever its ending. A workflow, a
// Dockerfile and a program with no extension are read too; such a token counts
// only when a thread reaches a file of exactly that name (2026-12-28, h034).
const PATHLIKE_RE = /[A-Za-z0-9_\-.()[\]@+]+(?:\/[A-Za-z0-9_\-.()[\]@+]+)+|[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/g;
const WORD_TOKEN_RE = /[A-Za-z_][A-Za-z0-9_]*(?:[.:][A-Za-z_][A-Za-z0-9_]*)*(?:\(\))?/g;

interface QuestionTokens {
  nodeIds: Set<string>;
  files: Set<string>;
  symbols: Set<string>;
  /** written like a file under no registered extension; a file only if a remit holds it */
  paths: Set<string>;
}

function stripCall(token: string): string {
  return token.endsWith("()") ? token.slice(0, -2) : token;
}

export function tokenizeQuestion(question: string): QuestionTokens {
  const nodeIds = new Set(extractNodeIdTokens(question));
  const files = new Set((question.match(FILE_TOKEN_RE) ?? []).map(trimFileToken));
  const symbols = new Set<string>();
  // Backticked spans: the author marked it as code — accept any single token.
  for (const m of question.matchAll(BACKTICK_RE)) {
    const inner = stripCall(m[1].trim());
    if (inner && !inner.includes(" ") && !nodeIds.has(inner) && !files.has(inner)) {
      symbols.add(inner);
    }
  }
  // Un-backticked: only tokens that are code-shaped on their own.
  for (const m of question.matchAll(WORD_TOKEN_RE)) {
    const raw = m[0];
    // camelCase is code too (`getVotesByChatId`, written with its arguments)
    const codeShaped = raw.endsWith("()") || raw.includes("_") || raw.includes(".") || raw.includes(":") || /^[a-z][a-z0-9]*[A-Z]/.test(raw);
    if (!codeShaped) continue;
    const token = stripCall(raw);
    // M-LANG6 — a token shaped like ANY registered language's source
    // file is a file token, never a symbol (was `.py`-only).
    const isSourceToken = LANGUAGES.some((l) =>
      l.extensions.some((ext) => token.endsWith(ext)));
    if (token && !nodeIds.has(token) && !files.has(token) && !isSourceToken) {
      symbols.add(token);
    }
  }
  const paths = new Set<string>();
  for (const raw of [...[...question.matchAll(BACKTICK_RE)].map((m) => m[1].trim()), ...(question.match(PATHLIKE_RE) ?? [])]) {
    const t = trimFileToken(raw).replace(/^\.\//, "").replace(/[.)]+$/, "");
    if (t && !/\s/.test(t) && !files.has(t) && !nodeIds.has(t)) paths.add(t);
  }
  return { nodeIds, files, symbols, paths };
}

export function fileMatches(token: string, files: Set<string>): boolean {
  if (files.has(token)) return true;
  // A bare basename — or the tail of a path ("api/vote/route.ts") — matches
  // iff exactly one remit file ends with it.
  const hits = [...files].filter((f) => f === token || f.endsWith(`/${token}`));
  return hits.length === 1;
}

export interface MatchOptions {
  /** entryPointIds to drop from results (e.g. the already-in-context active thread). */
  exclude?: string[];
  /** Max matches returned (default 3). */
  limit?: number;
}

export function matchQuestion(
  question: string,
  index: ThreadRemit[],
  opts: MatchOptions = {},
): RemitMatch[] {
  const { exclude = [], limit = 3 } = opts;
  const excluded = new Set(exclude);
  const tokens = tokenizeQuestion(question);
  const matches: RemitMatch[] = [];
  for (const remit of index) {
    if (excluded.has(remit.entryPointId)) continue;
    const matchedOn: RemitMatchToken[] = [];
    let score = 0;
    for (const t of tokens.nodeIds) if (remit.nodeIds.has(t)) { matchedOn.push({ kind: "node-id", token: t }); score += KIND_SCORE["node-id"]; }
    for (const t of tokens.files) if (fileMatches(t, remit.files)) { matchedOn.push({ kind: "file", token: t }); score += KIND_SCORE.file; }
    for (const t of tokens.paths) if (fileMatches(t, remit.files)) { matchedOn.push({ kind: "file", token: t }); score += KIND_SCORE.file; }
    for (const t of tokens.symbols) {
      if (remit.seedSymbols.has(t)) { matchedOn.push({ kind: "symbol", token: t }); score += SEED_SYMBOL_SCORE; }
      else if (remit.symbols.has(t)) { matchedOn.push({ kind: "symbol", token: t }); score += KIND_SCORE.symbol; }
    }
    if (matchedOn.length === 0) continue;
    matches.push({ entryPointId: remit.entryPointId, qualifiedName: remit.qualifiedName, matchedOn, score });
  }
  matches.sort((a, b) => b.score - a.score || (a.entryPointId < b.entryPointId ? -1 : a.entryPointId > b.entryPointId ? 1 : 0));
  return matches.slice(0, limit);
}

// ── M-SKILL.6 — node-click dispatch ────────────────────────────────────
// A question asked FROM a node needs no text matching at all: the node's IR
// id names it, and the remit index knows exactly which threads walk it. The
// thread whose SEED the node is OWNS it and outranks mere walkers. IR node
// ids are file-scoped ("module/query.fn" can exist in several files), so
// when the caller knows the node's file, a thread only matches if its remit
// reaches that file.

const NODE_OWNER_SCORE = 4;
const NODE_WALKER_SCORE = 2;

export function matchNode(
  irNodeId: string,
  file: string | null,
  index: ThreadRemit[],
  opts: MatchOptions = {},
): RemitMatch[] {
  const { exclude = [], limit = 3 } = opts;
  const excluded = new Set(exclude);
  const matches: RemitMatch[] = [];
  for (const remit of index) {
    if (excluded.has(remit.entryPointId)) continue;
    if (file && !remit.files.has(file)) continue;
    const score = remit.seedNodeId === irNodeId
      ? NODE_OWNER_SCORE
      : remit.nodeIds.has(irNodeId) ? NODE_WALKER_SCORE : 0;
    if (score === 0) continue;
    matches.push({
      entryPointId: remit.entryPointId,
      qualifiedName: remit.qualifiedName,
      matchedOn: [{ kind: "node-id", token: irNodeId }],
      score,
    });
  }
  matches.sort((a, b) => b.score - a.score || (a.entryPointId < b.entryPointId ? -1 : a.entryPointId > b.entryPointId ? 1 : 0));
  return matches.slice(0, limit);
}

/** Combine node-dispatch and text matches: a thread hit by BOTH sums its
 *  scores (two independent signals) and unions its matched tokens; the
 *  result re-ranks deterministically under one limit. */
export function mergeMatches(a: RemitMatch[], b: RemitMatch[], limit = 3): RemitMatch[] {
  const byId = new Map<string, RemitMatch>();
  for (const m of [...a, ...b]) {
    const prev = byId.get(m.entryPointId);
    if (!prev) {
      byId.set(m.entryPointId, { ...m, matchedOn: [...m.matchedOn] });
    } else {
      prev.score += m.score;
      for (const t of m.matchedOn) {
        if (!prev.matchedOn.some((p) => p.kind === t.kind && p.token === t.token)) prev.matchedOn.push(t);
      }
    }
  }
  const merged = [...byId.values()];
  merged.sort((x, y) => y.score - x.score || (x.entryPointId < y.entryPointId ? -1 : x.entryPointId > y.entryPointId ? 1 : 0));
  return merged.slice(0, limit);
}

// ── M-SKILL.2 — routing budget + session dedup ─────────────────────────
// What actually rides the prompt for each matched thread. `skill` carries the
// authoritative body ONLY; when a ratified skill exists but is not injected,
// `skillOmitted` names the honest reason (never a silent drop, never a
// mid-body truncation). A match with NO ratified skill at all has skill:null
// and no skillOmitted — the thread is still named so the agent can spawn its
// bounded agent or read the draft itself.

export interface RoutedThreadContext {
  entryPointId: string;
  qualifiedName: string;
  /** Human-readable matched tokens, e.g. "`db.query`", "db.py". */
  matchedOn: string[];
  skill: string | null;
  skillOmitted?: "over-budget" | "already-in-session" | "stale";
  /** Sitting-2 honesty — the thread routed but carries NO injectable skill
   *  because none was ever ratified: "absent" (never drafted) or "draft"
   *  (drafted, awaiting human ratification). Distinct from skillOmitted,
   *  which withholds a skill that IS ratified. */
  skillMissing?: "absent" | "draft";
}

export interface RoutingCandidate extends RemitMatch {
  /** Injectable (ratified + fresh, or auto-reaffirmed w/ caveat) body, or null. */
  skillBody: string | null;
  /** sourceHash of that body (dedup key), or null. */
  sourceHash: string | null;
  /** A ratified skill EXISTS but is stale and not auto-reaffirmed — withheld,
   *  never reported as "no skill exists" (M-SKILL.7 honesty). */
  staleRatified?: boolean;
  /** Sitting-2 — no ratified skill exists for this thread at all. */
  skillState?: "absent" | "draft";
}

function describeToken(t: RemitMatchToken): string {
  return t.kind === "symbol" ? `\`${t.token}\`` : t.token;
}

// Sitting-2 — was 6000, which a single REAL drafted skill exceeds (the
// live pump-lab train skill is ~6.9k chars), silently starving the very
// first injection. The budget exists to stop PILES of skills riding one
// turn, not the top match; 12000 fits one large skill + a small second.
// Exported (skill-contract) so the draft-time body ceiling and this
// routing budget can never drift apart: a skill the gate persists is a
// skill the router can actually inject.
export const SKILL_INJECTION_BUDGET_CHARS = 12000;

/** Applies the injection budget (chars of skill text a single turn may carry)
 *  and the per-session dedup (an identical skill already sent this session
 *  re-routes as a reference, not a re-paste). Mutates nothing; returns the
 *  routed contexts plus the (entryPointId → sourceHash) pairs the caller
 *  should record as injected AFTER the turn is actually sent. */
export function applyRoutingBudget(
  candidates: RoutingCandidate[],
  alreadyInjected: ReadonlyMap<string, string>,
  budgetChars = SKILL_INJECTION_BUDGET_CHARS,
): { routed: RoutedThreadContext[]; injected: Array<[string, string]> } {
  const routed: RoutedThreadContext[] = [];
  const injected: Array<[string, string]> = [];
  let remaining = budgetChars;
  for (const c of candidates) {
    const base = {
      entryPointId: c.entryPointId,
      qualifiedName: c.qualifiedName,
      matchedOn: c.matchedOn.map(describeToken),
    };
    if (!c.skillBody || !c.sourceHash) {
      routed.push({
        ...base, skill: null,
        ...(c.staleRatified ? { skillOmitted: "stale" as const } : {}),
        ...(!c.staleRatified && c.skillState ? { skillMissing: c.skillState } : {}),
      });
    } else if (alreadyInjected.get(c.entryPointId) === c.sourceHash) {
      routed.push({ ...base, skill: null, skillOmitted: "already-in-session" });
    } else if (c.skillBody.length > remaining) {
      routed.push({ ...base, skill: null, skillOmitted: "over-budget" });
    } else {
      remaining -= c.skillBody.length;
      routed.push({ ...base, skill: c.skillBody });
      injected.push([c.entryPointId, c.sourceHash]);
    }
  }
  return { routed, injected };
}
