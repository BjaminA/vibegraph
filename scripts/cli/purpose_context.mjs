// WHAT EACH PART IS FOR, in the prompt hook (2026-12-09). A routed thread's
// boxes (the process it runs in, the tools and SDKs it calls) each with the
// one sentence a person ratified about what the box is FOR: a Brief purpose
// line, or a full scope's summary, from `.vibegraph/architecture.json`.
//
//   * only RATIFIED scopes are sent (a pending proposal is not decided);
//   * once per box per session (state.arch.purposes), at most PER_THREAD
//     boxes a thread, the process first;
//   * a scope whose code moved since says STALE (node_scope.ts basis), so a
//     sentence about old code is never passed off as current.
//
// Zero tokens. The derived map costs seconds on a large project, so it is
// built only when something must be judged: the boxes each thread touches are
// cached on the threads (as arch_context.mjs caches placement), and a box's
// freshness on the hashes of the files its scope rests on (scopeFiles), so a
// prompt after no edit reads a few small files and no map.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cacheDirFor } from "../envelope_cache.mjs";
import { loadArchStore } from "../../src/server/arch_store.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { basisJudged, scopeFiles } from "../../src/server/node_scope.ts";
import { scopesNow } from "../../src/server/operation_vocab.ts";

export const PER_THREAD = 6;
const ORDER = { cluster: 0, hub: 1, broker: 2, tool: 3 };
const sha1 = (s) => createHash("sha1").update(s).digest("hex");
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf-8")); } catch { return null; } };
const writeJson = (f, v) => { try { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v)); } catch { /* only slower */ } };
const fileHash = (absRoot, f) => { try { return sha1(readFileSync(join(absRoot, f))); } catch { return null; } };

/** box id → its ratified summary (purpose line or full scope), when a person ratified one. */
function ratifiedSummaries(absRoot) {
  const out = new Map();
  for (const [id, r] of Object.entries(loadArchStore(absRoot).scopes ?? {})) {
    const b = r.ratified;
    if (b?.summary) out.set(id, { summary: b.summary, basis: b.basis ?? null, purposeOnly: !!b.purposeOnly });
  }
  return out;
}

/** For one prompt: `(ep) => block | null`. Nothing is read unless a ratified
 *  summary exists and a routed thread has not had its boxes yet. */
export function purposeForPrompt(absRoot, env, routedEps, state) {
  const said = ratifiedSummaries(absRoot);
  if (!said.size) return () => null;
  const names = loadArchStore(absRoot).names ?? {};
  let model = null, judged = null;
  const modelNow = () => (model ??= archModelForEnvelope(env, buildStackIndex(env, absRoot), buildCrossingIndex(env), absRoot));
  const file = join(cacheDirFor(absRoot), "arch-purpose.json");
  const cache = readJson(file) ?? {};
  // the boxes each thread touches, cached on the threads as placement is
  const key = sha1(JSON.stringify(env.threads.map((t) => [t.entryPointId, t.filesReached ?? []])));
  let byEp = cache.key === key ? cache.byEp : null;
  let dirty = false;
  if (!byEp && routedEps.length) {
    byEp = {};
    for (const n of modelNow().nodes) {
      if (!(n.kind in ORDER)) continue;
      for (const ep of n.threads ?? []) (byEp[ep] ??= []).push({ id: n.id, label: n.label, kind: n.kind });
    }
    for (const list of Object.values(byEp)) list.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    dirty = true;
  }
  const fresh = cache.key === key ? { ...(cache.fresh ?? {}) } : {};
  /** STALE or not, judged against the code now; recomputed only when a file under it moved. */
  const isStale = (id, basis) => {
    if (!basisJudged(basis)) return false; // no basis, or an older scheme's: not judged (withScopeStaleness)
    const f = fresh[id];
    if (f && f.basis === basis && Object.entries(f.files).every(([p, h]) => fileHash(absRoot, p) === h)) return f.stale;
    const m = modelNow();
    judged ??= scopesNow(absRoot, m) ?? {};
    const stale = !!judged[id]?.ratified?.stale;
    fresh[id] = { basis, stale, files: Object.fromEntries(scopeFiles(m, id).map((p) => [p, fileHash(absRoot, p)])) };
    dirty = true;
    return stale;
  };
  const flush = () => { if (dirty) { writeJson(file, { key, byEp, fresh }); dirty = false; } };
  return (ep) => {
    // read from the state each time: the hook rolls state.arch back when it defers a thread
    const sent = new Set(state.arch?.purposes ?? []);
    const lines = [];
    for (const b of (byEp?.[ep] ?? [])) {
      if (lines.length >= PER_THREAD) break;
      const s = said.get(b.id);
      if (!s || sent.has(b.id)) continue;
      const stale = isStale(b.id, s.basis);
      lines.push(`- "${names[b.id] ?? b.label}" (${b.kind === "cluster" ? "process" : b.kind}): ${s.summary}${stale ? " [STALE: the code under it changed since it was ratified; check before relying on it]" : ""}`);
      sent.add(b.id);
    }
    flush();
    if (!lines.length) return null;
    (state.arch ??= { threads: [], groups: [], path: false }).purposes = [...sent];
    return `## What its parts are for (ratified, from .vibegraph/architecture.json)\n${lines.join("\n")}`;
  };
}
