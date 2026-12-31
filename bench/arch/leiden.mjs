// THE ALTERNATIVE (RoadmapV2 1B): a small seeded Leiden, after Traag, Waltman
// and van Eck (2019), on the same evidence as the simple method. Bench only:
// nothing that ships imports it.
//
// COMMON to both methods, so the comparison is about the partitioning step:
// the evidence graph, the blocks (in-file parts, cycles kept whole), which
// blocks only serve, which starts are wiring, tests and generated code placed
// afterwards, and the assembly of the view.
// DIFFERENT: the simple method decides piece by piece with a reason for each.
// This one puts every remaining block and store in one weighted graph and looks
// for the partition with the most weight inside its groups, against chance.
// A store or helper is then taken out as shared by the simple method's own
// test: no group holds most of its users.
//
// The weight of a line is 1 / (users of what is used), so a helper with twenty
// users says a twentieth of what a private one says. Nothing else is weighted.

import { prng, shuffled } from "./pipeline.mjs";
import { servesOnly, startsOf } from "../../src/server/arch_candidates_partition.ts";

export const LEIDEN_PARAMETERS = { resolution: 1, seed: 1, randomness: 0.01, maxRounds: 20 };
export const LEIDEN_REASONS = {
  resolution: "1 is modularity as it was defined; no other value was tried before the sensitivity table",
  seed: "any fixed number gives a repeatable run; the sensitivity table tries others",
  randomness: "the default of the authors' own implementation",
  maxRounds: "a bound on work: a run stops earlier, as soon as a round changes nothing",
};

/** `adj`: node → Map(neighbour → weight), `loops`: weight inside a node. */
const degreeOf = (adj, loops, v) => { let d = 2 * loops[v]; for (const w of adj[v].values()) d += w; return d; };

function weightTo(adj, comm, v) {
  const to = new Map();
  for (const [u, w] of adj[v]) to.set(comm[u], (to.get(comm[u]) ?? 0) + w);
  return to;
}

/** Phase 1: move nodes while modularity rises; only a moved node's neighbours are looked at again. */
function localMove(adj, k, comm, m2, gamma, random) {
  const n = adj.length, total = new Map();
  for (let v = 0; v < n; v++) total.set(comm[v], (total.get(comm[v]) ?? 0) + k[v]);
  const queue = shuffled([...Array(n).keys()], random), waiting = new Array(n).fill(true);
  let free = n, moved = false;
  while (total.has(free)) free++;
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i];
    waiting[v] = false;
    const from = comm[v], to = weightTo(adj, comm, v);
    total.set(from, total.get(from) - k[v]);
    const gain = (c) => (to.get(c) ?? 0) - (gamma * k[v] * (total.get(c) ?? 0)) / m2;
    let best = from, most = gain(from);
    for (const c of [...to.keys()].sort((a, b) => a - b)) { const g = gain(c); if (g > most + 1e-12) { best = c; most = g; } }
    if (most < -1e-12) { best = free; do free++; while (total.has(free)); } // alone is better than anywhere
    total.set(best, (total.get(best) ?? 0) + k[v]);
    if (best === from) continue;
    comm[v] = best;
    moved = true;
    for (const u of adj[v].keys()) if (comm[u] !== best && !waiting[u]) { waiting[u] = true; queue.push(u); }
  }
  return moved;
}

/** Phase 2: split each community into well-connected pieces, merging single
 *  nodes at random in proportion to what the merge gains. */
function refine(adj, k, comm, m2, gamma, theta, random) {
  const n = adj.length, ref = [...Array(n).keys()], total = [...k], size = new Array(n).fill(1);
  const members = new Map();
  for (let v = 0; v < n; v++) (members.get(comm[v]) ?? members.set(comm[v], []).get(comm[v])).push(v);
  for (const c of [...members.keys()].sort((a, b) => a - b)) {
    const nodes = members.get(c), all = nodes.reduce((s, v) => s + k[v], 0);
    const cut = new Map(nodes.map((v) => [v, [...adj[v]].reduce((s, [u, w]) => s + (comm[u] === c ? w : 0), 0)])); // piece → weight to the rest of the community
    const well = (piece) => cut.get(piece) >= (gamma * total[piece] * (all - total[piece])) / m2 - 1e-12;
    for (const v of shuffled(nodes, random)) {
      if (ref[v] !== v || size[v] !== 1 || !well(v)) continue;
      const to = new Map();
      for (const [u, w] of adj[v]) if (comm[u] === c) to.set(ref[u], (to.get(ref[u]) ?? 0) + w);
      const options = [...to].filter(([p]) => p !== v && well(p)).map(([p, w]) => ({ p, w, g: w - (gamma * k[v] * total[p]) / m2 })).filter((o) => o.g > 0).sort((a, b) => a.p - b.p);
      if (!options.length) continue;
      const top = Math.max(...options.map((o) => o.g));
      const odds = options.map((o) => Math.exp((o.g - top) / theta));
      let at = random() * odds.reduce((a, b) => a + b, 0), i = 0;
      while (i < odds.length - 1 && (at -= odds[i]) > 0) i++;
      const { p, w } = options[i];
      cut.set(p, cut.get(p) + cut.get(v) - 2 * w);
      ref[v] = p;
      total[p] += k[v];
      size[p]++;
      total[v] = 0;
    }
  }
  return ref;
}

/** Node → community number, for a weighted undirected graph given as lines [a, b, weight]. */
export function leiden(n, lines, { resolution = 1, seed = 1, randomness = 0.01, maxRounds = 20 } = {}) {
  const random = prng(seed);
  let adj = Array.from({ length: n }, () => new Map()), loops = new Array(n).fill(0);
  const add = (graph, a, b, w) => { graph[a].set(b, (graph[a].get(b) ?? 0) + w); graph[b].set(a, (graph[b].get(a) ?? 0) + w); };
  for (const [a, b, w] of lines) if (a === b) loops[a] += w; else add(adj, a, b, w);
  let where = [...Array(n).keys()]; // original node → node of the current graph
  let comm = [...Array(n).keys()], rounds = 0;
  const m2 = where.reduce((s, v) => s + degreeOf(adj, loops, v), 0);
  if (!m2) return { community: comm, rounds };
  while (rounds < maxRounds) {
    rounds++;
    const k = adj.map((_, v) => degreeOf(adj, loops, v));
    const moved = localMove(adj, k, comm, m2, resolution, random);
    if (new Set(comm).size === adj.length || (!moved && rounds > 1)) break;
    const ref = refine(adj, k, comm, m2, resolution, randomness, random);
    // phase 3: each piece becomes a node, starting in the community it was cut from
    const id = new Map([...new Set(ref)].sort((a, b) => a - b).map((r, i) => [r, i]));
    const next = Array.from({ length: id.size }, () => new Map()), nextLoops = new Array(id.size).fill(0), start = new Array(id.size);
    for (let v = 0; v < adj.length; v++) {
      const a = id.get(ref[v]);
      nextLoops[a] += loops[v];
      start[a] = comm[v];
      for (const [u, w] of adj[v]) if (u > v) { const b = id.get(ref[u]); if (a === b) nextLoops[a] += w; else add(next, a, b, w); }
    }
    where = where.map((v) => id.get(ref[v]));
    if (id.size === adj.length && !moved) { comm = start; break; }
    adj = next; loops = nextLoops; comm = start;
  }
  const label = new Map();
  return { community: where.map((v) => { const c = comm[v]; if (!label.has(c)) label.set(c, label.size); return label.get(c); }), rounds };
}

/** The same step the simple method fills: blocks in, groups out. */
export const leidenPartition = (given = {}) => (g, ev, p) => {
  const o = { ...LEIDEN_PARAMETERS, ...given };
  const stores = [...g.writers.keys()].sort(), first = g.blocks.length;
  const wiring = startsOf(g, ev), shared = new Map();
  for (const b of g.blocks) { const why = servesOnly(g, b.id); if (why) shared.set(b.id, why); }
  const out = (b) => g.followers.has(b) || wiring.has(b) || shared.has(b);
  const lines = [];
  for (const [h, users] of g.usedBy) if (!out(h)) for (const u of users) if (!out(u)) lines.push([u, h, 1 / users.size]);
  stores.forEach((s, i) => { for (const w of g.writers.get(s)) if (!out(w)) lines.push([w, first + i, 1 / g.writers.get(s).size]); });
  // sorted, so the order the facts came in changes nothing
  lines.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const { community } = leiden(first + stores.length, lines, o);

  const split = (n, users) => {
    const votes = new Map();
    for (const u of users) votes.set(community[u], (votes.get(community[u]) ?? 0) + 1);
    return votes.size > 1 && ![...votes.values()].some((v) => v > users.length * p.majority) ? votes.size : 0;
  };
  const group = new Map(g.blocks.map((b) => [b.id, community[b.id]])), reasons = new Map(), sharedStores = new Map();
  let fresh = Math.max(...community, 0) + 1;
  for (const b of g.blocks) {
    if (out(b.id)) { group.set(b.id, fresh++); continue; }
    const users = [...(g.usedBy.get(b.id) ?? [])].filter((u) => !out(u));
    const n = g.carriesData.has(b.id) && [...g.writers.values()].some((w) => w.has(b.id)) ? 0 : split(b.id, users);
    if (n) { shared.set(b.id, `${users.length} parts of the code use it, in ${n} groups, none with most of them`); group.set(b.id, fresh++); }
  }
  stores.forEach((s, i) => {
    const n = split(first + i, [...g.writers.get(s)].filter((w) => !out(w)));
    if (n) sharedStores.set(s, `it is written from ${n} groups, none with most of its writers`);
  });
  // a service everything of one group uses belongs to that group
  for (const [h] of [...shared]) {
    const homes = new Set([...(g.usedBy.get(h) ?? [])].filter((u) => !wiring.has(u)).map((u) => group.get(u)));
    if (homes.size === 1 && !g.ubiquitous.has(h)) { group.set(h, [...homes][0]); shared.delete(h); }
  }
  for (const b of g.blocks) if (!out(b.id) && !shared.has(b.id)) reasons.set(b.id, "more weight of use inside this group than chance gives (Leiden)");
  return { group, also: new Map(), shared, wiring, reasons, sharedStores, keeps: new Map(stores.filter((s) => !sharedStores.has(s)).map((s) => [s, community[first + stores.indexOf(s)]])) };
};
