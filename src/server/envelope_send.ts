// What a project broadcast needs to send (2026-10-26, from field use: each
// plan decision in the GUI took 83 to 154 s on a large project, about 60 s of
// it sending the model to the browser). Every broadcast re-sent the whole
// envelope, every file's IR included, though a decision changes only what the
// project STATES: the plan, the roadmap, the rules, the map drawn from them.
// Each tab then re-laid the project out and asked again for what the new
// entry points might have moved.
//
// The heavy parts (the files, the threads, the derived facts) change only
// with a parse or a derive. So a broadcast that finds them as they were at
// the last full send carries only the stated parts whose content changed:
// `project-patch`, a key with null meaning "now absent". A tab that connects
// is always sent the whole envelope.

import { createHash } from "node:crypto";
import type { EnvelopeDelta } from "../shared/envelope_delta.ts";

/** The parts of the envelope a decision can move, in the envelope's own order. */
export const STORE_KEYS = ["systemPlan", "buildPlan", "workRun", "constraints", "architecture", "observations"] as const;
export type StoreKey = (typeof STORE_KEYS)[number];
export type StoreFields = Partial<Record<StoreKey, unknown>>;

export class EnvelopeSender {
  private files = new Map<string, unknown>();
  private derived: unknown[] | null = null;
  private stores = new Map<StoreKey, string>();
  /** what the page holds: the relative files and the threads */
  private heldFiles: Map<string, unknown> | null = null;
  private heldThreads: Map<string, unknown> | null = null;
  /** each object's content hash, computed once: a pass re-links every file
   *  into new objects, so identity alone called every file changed */
  private hashes = new WeakMap<object, string>();

  private same(held: unknown, now: unknown): boolean {
    if (held === now) return true;
    if (!held || !now || typeof held !== "object" || typeof now !== "object") return false;
    return this.hashOf(held) === this.hashOf(now);
  }

  private hashOf(x: object): string {
    let h = this.hashes.get(x);
    if (!h) { h = createHash("sha1").update(JSON.stringify(x)).digest("base64"); this.hashes.set(x, h); }
    return h;
  }

  /** An envelope (whole, or as a delta) went to every tab: the page now holds these. */
  sentFull(parse: Record<string, unknown>, derived: unknown[], stores: StoreFields, held?: { files: Record<string, unknown>; threads: Array<{ entryPointId?: string }> }): void {
    this.files = new Map(Object.entries(parse));
    this.derived = [...derived];
    this.stores = new Map(STORE_KEYS.map((k) => [k, JSON.stringify(stores[k] ?? null)]));
    if (held) {
      this.heldFiles = new Map(Object.entries(held.files));
      this.heldThreads = threadIds(held.threads) ? new Map(held.threads.map((t) => [t.entryPointId!, t])) : null;
    }
  }

  /** 2026-10-26 (shared/envelope_delta.ts): the files and threads whose content
   *  is not what the page holds, or null when a whole envelope is the better send
   *  (nothing held yet, threads without a unique entry point, most files moved). */
  delta(files: Record<string, unknown>, threads: Array<{ entryPointId?: string }>): EnvelopeDelta | null {
    if (!this.heldFiles || !this.heldThreads || !threadIds(threads)) return null;
    const filesChanged: Record<string, unknown> = {};
    let changed = 0;
    for (const [f, ir] of Object.entries(files)) if (!this.same(this.heldFiles.get(f), ir)) { filesChanged[f] = ir; changed++; }
    if (changed > Object.keys(files).length / 2) return null;
    const filesRemoved = [...this.heldFiles.keys()].filter((f) => !(f in files));
    const threadsChanged = threads.filter((t) => !this.same(this.heldThreads!.get(t.entryPointId!), t)) as Array<{ entryPointId: string }>;
    return { delta: true, filesChanged, filesRemoved, threadOrder: threads.map((t) => t.entryPointId!), threadsChanged };
  }

  /** The patch to send instead of the whole envelope, or null when the heavy
   *  parts moved (or nothing was sent yet) and only the whole will do. */
  patch(parse: Record<string, unknown>, derived: unknown[], stores: StoreFields): Partial<Record<StoreKey, unknown>> | null {
    if (!this.derived || derived.length !== this.derived.length || derived.some((d, i) => d !== this.derived![i])) return null;
    const keys = Object.keys(parse);
    if (keys.length !== this.files.size || keys.some((k) => parse[k] !== this.files.get(k))) return null;
    const out: Partial<Record<StoreKey, unknown>> = {};
    for (const k of STORE_KEYS) {
      const json = JSON.stringify(stores[k] ?? null);
      if (json === this.stores.get(k)) continue;
      out[k] = stores[k] ?? null;
      this.stores.set(k, json);
    }
    return out;
  }
}

/** Every thread has an entry point id, and no two share one: a thread can be named in a delta. */
function threadIds(threads: Array<{ entryPointId?: string }>): boolean {
  const seen = new Set<string>();
  for (const t of threads) { if (!t.entryPointId || seen.has(t.entryPointId)) return false; seen.add(t.entryPointId); }
  return true;
}

/** Where a slow send's time went, by step, and how big the message was. */
export class SendTimer {
  private t0 = Date.now();
  private last = this.t0;
  private steps: Array<[string, number]> = [];
  private bytes = 0;
  mark(step: string, bytes?: number): void {
    const now = Date.now();
    this.steps.push([step, now - this.last]);
    this.last = now;
    if (bytes) this.bytes = bytes;
  }
  /** One log line when the whole took at least `minMs`, else null. */
  line(minMs: number): string | null {
    const total = this.last - this.t0;
    if (total < minMs) return null;
    const s = (ms: number) => (ms / 1000).toFixed(1);
    return `${s(total)} s: ${this.steps.map(([k, ms]) => `${k} ${s(ms)}`).join(", ")}${this.bytes ? ` (${(this.bytes / 1e6).toFixed(1)} MB)` : ""}`;
  }
}

/** One file's IR with its paths made project-relative, kept per IR object:
 *  the live map is only ever written by replacing an entry, so the same
 *  object is the same answer. Every plan, rules or inbox read used to copy
 *  every node of every file. */
export function memoRelative<T extends { edges?: unknown[]; nodes?: unknown[] }>(memo: WeakMap<object, { edges: unknown; nodes: unknown; n: number; out: T }>, ir: T, make: (ir: T) => T): T {
  const n = (ir.edges?.length ?? 0) + (ir.nodes?.length ?? 0);
  const m = memo.get(ir);
  if (m && m.edges === ir.edges && m.nodes === ir.nodes && m.n === n) return m.out;
  const out = make(ir);
  memo.set(ir, { edges: ir.edges, nodes: ir.nodes, n, out });
  return out;
}
