// THE PARTITION (RoadmapV2 1B): blocks into candidate components. One pass over
// the evidence, from the most telling to the least, each piece used once:
//   1. a block with one user belongs to that user (callees first). A start that
//      hands over to three or more parts that stand by themselves is wiring;
//   2. then every store with several writers and every block with several users,
//      those that carry data first, and the least used first. A store joins the
//      code that writes it. A helper joins users that share most of what they
//      share with each other. Otherwise it goes with the part that has most of
//      its users, or it is SHARED and joins nobody;
//   3. a "shared" part with more code of its own than it has users is a part.
// So two parts that already stand on their own are never fused by something
// both of them use, which is what a logger or a database client is.
// A part STANDS once it keeps a store of its own or several users were joined.
//
// Everything of one rank is decided against the same state and then applied
// together, so the order of the input changes nothing. No name, path or folder
// is read. Cost: a sort, then a few visits per edge; pairs are compared only
// between users of one helper that have no home yet.

import { Groups, push, stronglyConnected } from "./arch_candidates_blocks.ts";
import type { BlockGraph, CandidateParameters, EvidenceGraph, Partition } from "./arch_candidates_types.ts";

/** Parts to join, and the hub that says so (null: they share most of what they use). */
interface Join { hub: number | null; all: number[]; why: string }
const none = new Set<number>();

/** Starts: module-level code that hooks up files with entry points of their
 *  own. A handler that imports a name from another handler's file is no start. */
export function startsOf(g: BlockGraph, ev: EvidenceGraph): Map<number, string> {
  const out = new Map<number, string>();
  for (const [b, files] of g.mounts) {
    const handler = g.blocks[b].units.some((u) => ev.units.get(u)!.entry && ev.units.get(u)!.name !== "module");
    if (!handler && (files.size > 1 || !g.usedBy.get(b)?.size)) out.set(b, "it hooks up files that have entry points of their own");
  }
  return out;
}

/** Why a block only serves, or null. Known before any part exists. */
export const servesOnly = (g: BlockGraph, b: number): string | null =>
  g.wrapperBlocks.has(b) ? "it only wraps an outside service, for whoever needs that service" : g.ubiquitous.has(b) ? "most of the project uses it, and it keeps no data" : null;

export function partitionByEvidence(g: BlockGraph, ev: EvidenceGraph, p: CandidateParameters): Partition {
  const parts = new Groups<number>();
  // a store is a node too, numbered after the blocks
  const stores = [...g.writers.keys()].sort();
  const storeNode = new Map(stores.map((s, i) => [s, g.blocks.length + i]));
  const nameOf = (n: number) => (n >= g.blocks.length ? stores[n - g.blocks.length] : g.blocks[n].units[0]);
  const standing = new Set<number>(), size = new Map<number, number>(), common = new Map<number, Set<number>>();
  const root = (n: number) => parts.find(n);
  const stands = (n: number) => standing.has(root(n));
  const sizeOf = (n: number) => size.get(root(n)) ?? 1;
  const merge = (a: number, b: number) => {
    const x = root(a), y = root(b);
    if (x === y) return;
    const s = standing.has(x) || standing.has(y), n = sizeOf(x) + sizeOf(y);
    const cx = common.get(x), cy = common.get(y);
    parts.join(x, y);
    const [big, small] = (cx?.size ?? 0) >= (cy?.size ?? 0) ? [cx, cy] : [cy, cx];
    if (big) { for (const h of small ?? none) big.add(h); common.set(root(x), big); }
    size.set(root(x), n);
    if (s) standing.add(root(x));
  };
  const shared = new Map<number, string>(), wiring = startsOf(g, ev), reasons = new Map<number, string>();
  const sharedStores = new Map<string, string>(), also = new Map<number, Set<number>>();
  const usersOf = (n: number) => (n >= g.blocks.length ? g.writers.get(stores[n - g.blocks.length])! : g.usedBy.get(n) ?? none);
  const serves = (n: number) => servesOnly(g, n) !== null;
  const outside = (n: number) => g.blocks[n].units.some((u) => ev.units.get(u)!.entry);

  // ── 1. one user ─────────────────────────────────────────────────────────
  for (const s of stores) {
    const w = [...g.writers.get(s)!];
    if (w.length !== 1) continue;
    merge(w[0], storeNode.get(s)!);
    standing.add(root(w[0]));
    reasons.set(storeNode.get(s)!, `${s} is written only by ${nameOf(w[0])}`);
  }
  const started = new Map<number, number>();
  const order = stronglyConnected(g.blocks.length, (i) => g.uses.get(i) ?? none).flat(); // callees first
  for (const u of order) {
    const only = [...(g.uses.get(u) ?? [])].filter((h) => usersOf(h).size === 1 && !outside(h));
    const able = only.filter((h) => stands(h) || sizeOf(h) > 1);
    const hands = able.length >= p.separateParts;
    for (const h of only) {
      if (hands && able.includes(h)) continue;
      merge(u, h);
      reasons.set(h, `${nameOf(h)} is used only by ${nameOf(u)}`);
    }
    if (hands) started.set(u, able.length);
    if (hands) wiring.set(u,`it hands over to ${able.length} parts that stand by themselves, and none of them is most of what it does`);
  }
  // a start that also keeps a store does more than start things
  for (const m of [...wiring.keys()]) if (stands(m)) wiring.delete(m);

  // ── 2. several users ────────────────────────────────────────────────────
  const rank = (n: number) => (n >= g.blocks.length || g.carriesData.has(n) ? 0 : 1);
  const hubs = [...g.blocks.map((b) => b.id), ...storeNode.values()].filter((n) => usersOf(n).size > 1 && !(n < g.blocks.length && serves(n)));
  const batches = new Map<string, number[]>();
  for (const h of hubs) { const k = `${rank(h)}|${String(usersOf(h).size).padStart(9, "0")}`; (batches.get(k) ?? batches.set(k, []).get(k)!).push(h); }

  // what each part has in common with any other: the hubs it uses or holds
  for (const h of hubs) for (const n of [h, ...usersOf(h)]) push(common, root(n), h);
  /** The share of what `a` has in common with others that `b` has too. */
  const cover = (a: number, b: number): number => {
    const x = common.get(root(a)) ?? none, y = common.get(root(b)) ?? none;
    let both = 0;
    if (x.size <= y.size) { for (const h of x) if (y.has(h)) both++; } else for (const h of y) if (x.has(h)) both++;
    return x.size ? both / x.size : 0;
  };
  const settled = new Set<number>(); // hubs found to be shared in an earlier batch

  /** A hub's users as camps. Two parts are one camp when each has most of what
   *  it shares in common with the other; a part with no home then follows the
   *  one camp that has most of what it shares. Meeting in one helper is no tie
   *  between two parts that share little else: without this, helpers with two
   *  users chain a whole project into one lump. */
  const campsOf = (firm: number[], free: number[]): { camps: Set<number>[]; torn: Map<number, Set<number>[]> } => {
    const g2 = new Groups<number>();
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) if (cover(free[i], free[j]) > p.majority && cover(free[j], free[i]) > p.majority) g2.join(free[i], free[j]);
    }
    const by = new Map<number, Set<number>>(firm.map((f) => [f, new Set([f])]));
    for (const f of free) push(by, g2.find(f), f);
    const camps = [...by.values()], torn = new Map<number, Set<number>[]>(), follow: Array<[number, Set<number>]> = [];
    for (const f of free) {
      const own = by.get(g2.find(f))!;
      if (own.size > 1) continue;
      const near = camps.filter((c) => c !== own && [...c].some((m) => cover(f, m) > p.majority));
      if (near.length === 1) follow.push([f, near[0]]); else if (near.length) torn.set(f, near);
    }
    // two parts may each follow the other's camp only when they are one, which is settled above
    for (const [f, c] of follow) { c.add(f); by.get(g2.find(f))!.delete(f); }
    return { camps: camps.filter((c) => c.size), torn };
  };

  const decide = (hub: number): Join[] => {
    const s = root(hub), isStore = hub >= g.blocks.length;
    const users = [...usersOf(hub)].filter((u) => !wiring.has(u));
    const n = users.length;
    if (!n) return [];
    const count = new Map<number, number>(), free = new Set<number>();
    for (const u of users) {
      const r = root(u);
      if (r === s || settled.has(u)) continue; // a shared service speaks for no part
      if (stands(r)) count.set(r, (count.get(r) ?? 0) + 1); else free.add(r);
    }
    const say = (rest: string) => `${nameOf(hub)}: ${n} parts of the code ${isStore ? "write" : "use"} it, ${rest}`;
    const share = (rest: string): Join[] => {
      const tie = coChanged(hub, [...count.keys()]);
      if (tie !== null) return [{ hub, all: [s, tie], why: say("and it changed together with this one's files most often") }];
      if (isStore) sharedStores.set(stores[hub - g.blocks.length], say(rest)); else found.push([hub, say(rest)]);
      return [];
    };
    if (!count.size && !free.size) return users.some((u) => settled.has(u)) && sizeOf(s) === ownSize(hub) ? share("all of them shared code") : [];
    const most = [...count].find(([, c]) => c > n * p.majority)?.[0] ?? null;
    const loose = users.filter((u) => free.has(root(u))).length;
    const alone = sizeOf(s) === ownSize(hub);

    if (isStore || keepsData.has(hub)) {
      // data: what works on it belongs with it, unless it already stands elsewhere
      const all = [s, ...free];
      if (most !== null && alone) return [{ hub, all: [...all, most], why: say("most of them in this one") }];
      if (keepsData.has(hub)) {
        if (!free.size) return alone ? share("and every one of them stands without it") : [];
        return count.size >= p.separateParts && loose <= n * p.majority ? [] : [{ hub, all, why: say("and these have no other tie") }];
      }
      if (!count.size) return [{ hub, all, why: say("and nothing else ties them") }];
      if (loose > n * p.majority) return [{ hub, all, why: say("and most of them have no other tie") }];
      return count.size === 1 ? [{ hub, all: [...all, ...count.keys()], why: say("only one of which stands without it") }] : share("in separate parts, none with most of them");
    }

    if (rank(hub) === 1 && count.size >= p.separateParts) return share(`in ${count.size} parts that stand without it`);
    const { camps, torn } = campsOf([...count.keys(), ...(alone ? [] : [s])], [...free]);
    const votes = (c: Set<number>) => users.filter((u) => !settled.has(u) && c.has(root(u))).length;
    const home = alone ? camps.find((c) => votes(c) > n * p.majority) : camps.find((c) => c.has(s));
    const out: Join[] = camps.filter((c) => c !== home && c.size > 1).map((c) => ({ hub: null, all: [...c], why: "" }));
    if (!home) return [...out, ...share("in separate parts, none with most of them")];
    for (const [f, near] of torn) if (near.includes(home)) home.add(f);
    if (alone || home.size > 1) out.push({ hub, all: [s, ...home], why: say(votes(home) === n ? "and most of what they share, they share with each other" : "most of them in this one") });
    return out;
  };
  /** What came with the hub from step 1: itself, its private helpers, its own store. */
  const before = new Map<number, number>();
  for (const h of hubs) before.set(h, sizeOf(h));
  const ownSize = (hub: number) => before.get(hub)!;
  const keepsData = new Set(hubs.filter((h) => h < g.blocks.length && stands(h)));
  const filesOf = (n: number) => (n >= g.blocks.length ? [] : g.blocks[n].files);
  const coChanged = (hub: number, roots: number[]): number | null => {
    if (!ev.coChange.length || hub >= g.blocks.length) return null;
    const mine = new Set(filesOf(hub));
    const score = roots.map((r) => {
      const theirs = new Set(g.blocks.filter((b) => root(b.id) === r).flatMap((b) => b.files));
      return { r, n: ev.coChange.reduce((t, c) => t + ((mine.has(c.a) && theirs.has(c.b)) || (mine.has(c.b) && theirs.has(c.a)) ? c.commits : 0), 0) };
    }).sort((x, y) => y.n - x.n);
    return score.length && score[0].n > (score[1]?.n ?? 0) ? score[0].r : null;
  };
  let found: Array<[number, string]> = [];

  for (const key of [...batches.keys()].sort()) {
    found = [];
    applyTogether(batches.get(key)!.flatMap(decide));
    for (const [h, why] of found) { shared.set(h, why); settled.add(h); }
  }

  /** Everything decided at one rank, applied at once. Where two standing parts
   *  would meet through a user with no home, that user belongs to both. */
  function applyTogether(joins: Join[]): void {
    const web = new Groups<number>();
    const ends = joins.map((j) => ({ ...j, all: [...new Set(j.all)] }));
    for (const e of ends) for (const n of e.all) web.join(e.all[0], n);
    const clusters = new Map<number, typeof ends>();
    for (const e of ends) { const r = web.find(e.all[0]); (clusters.get(r) ?? clusters.set(r, []).get(r)!).push(e); }
    for (const c of clusters.values()) {
      const all = [...new Set(c.flatMap((e) => e.all))];
      const firm = new Set(all.filter((n) => stands(n)));
      for (const e of c) if (e.hub !== null) reasons.set(e.hub, e.why);
      if (firm.size <= 1) { for (const n of all) merge(all[0], n); standing.add(root(all[0])); continue; }
      const near = new Map<number, Set<number>>();
      for (const e of c) for (const n of e.all) if (!firm.has(n)) for (const f of e.all) if (firm.has(f)) push(near, n, f);
      const loose = all.filter((n) => !firm.has(n) && !near.has(n));
      const moves: Array<[number, number]> = [];
      for (const [n, to] of near) if (to.size === 1) moves.push([[...to][0], n]); else also.set(n, to);
      for (const e of c) { const mine = e.all.filter((n) => loose.includes(n)); for (const n of mine) moves.push([mine[0], n]); }
      for (const [a, b] of moves) merge(a, b);
      for (const f of firm) standing.add(root(f));
      for (const n of loose) if (sizeOf(n) > 1) standing.add(root(n));
    }
  }

  // ── what only serves: with its users when they turn out to be one part ──
  for (const b of g.blocks) if (serves(b.id)) shared.set(b.id, servesOnly(g, b.id)!);
  for (const [h] of shared) {
    const homes = new Set([...usersOf(h)].filter((u) => !wiring.has(u)).map(root));
    if (homes.size !== 1 || g.ubiquitous.has(h)) continue;
    const [only] = homes;
    if (only !== root(h)) { merge(only, h); reasons.set(h, `${nameOf(h)}: everything that uses it is in this part`); }
    shared.delete(h);
  }
  // a helper is less than what it helps. With more code of its own than the
  // parts that use it (or than it starts), it is a part that others use
  const held = new Map<number, number>();
  for (const b of g.blocks) held.set(root(b.id), (held.get(root(b.id)) ?? 0) + 1);
  const outweighs = (b: number, others: number, how: string, of: Map<number, string>) => {
    if (held.get(root(b))! <= others) return;
    of.delete(b);
    reasons.set(b, `${nameOf(b)}: ${others} other parts ${how}, and it holds more code of its own than that`);
  };
  for (const h of [...shared.keys()]) outweighs(h, usersOf(h).size, "use it", shared);
  for (const w of [...wiring.keys()]) outweighs(w, started.get(w) ?? g.mounts.get(w)?.size ?? 0, "are started by it", wiring);
  const group = new Map(g.blocks.map((b) => [b.id, root(b.id)]));
  const crossed = new Map<number, Set<number>>();
  for (const [n, to] of also) for (const b of g.blocks) if (root(b.id) === root(n)) crossed.set(b.id, new Set([...to].map(root)));
  return { group, also: crossed, shared, wiring, reasons, sharedStores, keeps: new Map(stores.filter((s) => !sharedStores.has(s)).map((s) => [s, root(storeNode.get(s)!)])) };
}
