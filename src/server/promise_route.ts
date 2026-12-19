// PROMISE ROUTING (2026-12-18): which few promises a request should arrive with.
//
// Measured before it was built, on made-up features in three projects (16 runs
// an arm): the one promise that applied, beside the request, got what it owes
// built in 13; that promise's whole GROUP (3 to 9) in 10; the whole list (32 to
// 39) in 6, and the whole list on file with a skill to choose from it in 4. So
// the session need not be handed the exact promise, and must not be handed the
// list. What it must get, without starting anything, is the right group.
//
// The tree is project -> group -> promise. A group is what one kind of person
// does with the product (a journey), named by whoever wrote the promises; a
// promise with no group belongs to the folder of the code it names. A request is
// routed to a group, never to a promise: a group's words are many (its name and
// every promise in it) where one promise's are few, and offline the right group
// was first by words in 11 of 20 requests and in the first two in 16, while the
// right promise by words was mostly missed. A file the request names that a
// group's promises name too counts for more than words.
//
// Named limits: words are not meaning, and the choice is labelled as made by
// words. A request in words the promises never use gets nothing, or the wrong
// group; a wrong group costs the session a few lines it can ignore.
import type { Promise_ } from "../shared/promises.ts";
import { keywordTerms, withoutNamedCode } from "./thread_keywords.ts";

/** More than this beside a request and it reads as a list again. */
export const MAX_SENT = 8;
/** A second group is sent with the first only when its score is this near. */
const CLOSE = 0.8;
const UNGROUPED = "Everything else";

export interface PromiseGroup { name: string; promises: Promise_[]; anchors: string[] }
export interface RoutedGroup { name: string; terms: string[]; files: string[] }
export interface Routed { groups: RoutedGroup[]; promises: Promise_[]; held: number; all: number }

const fileOf = (ref: string) => ref.replace(/:.*$/, "");
const dirOf = (f: string) => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const under = (f: string, a: string) => f === a || f.startsWith(`${a.replace(/\/$/, "")}/`);

/** The tree's middle level. Order is the file's. */
export function promiseGroups(all: readonly Promise_[]): PromiseGroup[] {
  const by = new Map<string, PromiseGroup>();
  for (const p of all) {
    const anchors = [p.entry, ...p.where].filter((x): x is string => !!x).map(fileOf);
    const name = p.group ?? (anchors[0] ? dirOf(anchors[0]) || anchors[0] : UNGROUPED);
    const g = by.get(name) ?? { name, promises: [], anchors: [] };
    g.promises.push(p);
    for (const a of anchors) if (!g.anchors.includes(a)) g.anchors.push(a);
    by.set(name, g);
  }
  return [...by.values()];
}

const count = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return m; };

/** The groups a request is about, and their promises, at most `cap`. `files`
 *  are the ones the request names or an edit touched. Nothing when nothing fits. */
export function routePromises(all: readonly Promise_[], ask: { text: string; files?: readonly string[] }, cap = MAX_SENT): Routed {
  const groups = promiseGroups(all);
  const none: Routed = { groups: [], promises: [], held: 0, all: all.length };
  if (!groups.length) return none;
  const files = ask.files ?? [];
  // a path is not the request's words: `lib/loans.py` must not match a promise about loans by its spelling alone
  const q = [...new Set(keywordTerms(withoutNamedCode(ask.text, files)))];
  const docs = groups.map((g) => count([...keywordTerms(g.name), ...keywordTerms(g.name), ...g.promises.flatMap((p) => keywordTerms(`${p.text} ${p.wrong ?? ""}`))]));
  const lens = docs.map((d) => [...d.values()].reduce((a, b) => a + b, 0));
  const avg = lens.reduce((a, b) => a + b, 0) / groups.length || 1;
  const df = (w: string) => docs.filter((d) => d.has(w)).length;
  const scored = groups.map((g, i) => {
    let words = 0;
    const terms: Array<[string, number]> = [];
    for (const w of q) {
      const tf = docs[i].get(w);
      if (!tf) continue;
      const s = Math.log(1 + (groups.length - df(w) + 0.5) / (df(w) + 0.5)) * (tf * 2.4) / (tf + 1.4 * (0.4 + 0.6 * lens[i] / avg));
      words += s; terms.push([w, s]);
    }
    const named = files.filter((f) => g.anchors.some((a) => under(f, a)));
    const beside = named.length ? [] : files.filter((f) => g.anchors.some((a) => dirOf(a) !== "" && dirOf(a) === dirOf(f)));
    return { g, words, terms: terms.sort((a, b) => b[1] - a[1]).map((t) => t[0]), named, beside };
  });
  const top = Math.max(...scored.map((s) => s.words), 0);
  // a file the promises name is worth as much as the best group's words, so it is never ranked under words alone; a file beside one, a fifth
  const total = (s: typeof scored[number]) => (top ? s.words / top : 0) + (s.named.length ? 1 : s.beside.length ? 0.2 : 0);
  // one group only: there is nothing to choose between, so it is the request's group
  const fits = (s: typeof scored[number]) => groups.length === 1 || s.named.length > 0 || s.terms.length >= 2;
  const ranked = scored.filter(fits).sort((a, b) => total(b) - total(a));
  if (!ranked.length) return none;
  const chosen = ranked.filter((s, i) => i === 0 || (i === 1 && total(s) >= CLOSE * total(ranked[0])));
  let promises = chosen.flatMap((s) => s.g.promises);
  const whole = promises.length;
  if (promises.length > cap) {
    // too many for one request: the ones that share most of its words, in the file's order
    const overlap = (p: Promise_) => { const t = new Set(keywordTerms(`${p.text} ${p.wrong ?? ""}`)); return q.filter((w) => t.has(w)).length; };
    const keep = new Set([...promises].map((p, i) => ({ p, i, n: overlap(p) })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, cap).map((x) => x.p.id));
    promises = promises.filter((p) => keep.has(p.id));
  }
  return { groups: chosen.map((s) => ({ name: s.g.name, terms: s.terms.slice(0, 4), files: s.named.slice(0, 2) })), promises, held: whole - promises.length, all: all.length };
}
