// Before a keyword guess, the words a person ratified (2026-10-30, a field
// review's §3.11: a prompt naming no code fell to keywords over every thread,
// while the project's own ratified names said where to look). A prompt that
// names a ratified store's folder (src/server/store_table.ts) or a stated
// architecture group's label is routed among the threads that touch that
// store or sit in that group, ranked by the same keyword score among them.
// Still a guess, and labelled as one; nothing is inferred that a person did
// not state.
import { keywordTerms, buildKeywordIndex, matchKeywords } from "../../src/server/thread_keywords.ts";
import { ratifiedStores } from "../../src/server/store_table.ts";
import { statedArchitecture, archPlacement } from "./arch_context.mjs";

/** { matches, said }: the threads, and the ratified names they were scoped by. */
export function vocabularyRoute(absRoot, env, prompt, routable, docOf, named = []) {
  const words = new Set(keywordTerms(prompt));
  const scoped = new Set();
  const said = [];
  const byCollection = []; // threads reaching a named collection's writers, then its readers
  for (const s of ratifiedStores(absRoot)) {
    // a collection's own name and its fields' names route to it too (store_collections.ts)
    const own = [s.collection?.name ?? "", ...(s.collection?.fields ?? [])].join(" ");
    const hit = keywordTerms(`${s.glob.replace(/\*+/g, " ")} ${own}`).filter((w) => words.has(w));
    if (!hit.length) continue;
    const files = new Set([...s.writers, ...s.readers]);
    for (const t of routable) if ((t.filesReached ?? []).some((f) => files.has(f))) scoped.add(t.entryPointId);
    if (s.collection && keywordTerms(own).some((w) => words.has(w))) {
      for (const group of [s.writers, s.readers]) for (const t of routable) if ((t.filesReached ?? []).some((f) => group.includes(f)) && !byCollection.some((m) => m.entryPointId === t.entryPointId)) byCollection.push({ entryPointId: t.entryPointId, qualifiedName: t.seed?.qualifiedName ?? t.entryPointId, terms: hit, score: 0 });
    }
    said.push(`the store ${s.glob}`);
  }
  const groups = (statedArchitecture(absRoot)?.groups ?? []).filter((g) => keywordTerms(g.label ?? "").some((w) => words.has(w)));
  if (groups.length) {
    const wraps = new Set(groups.flatMap((g) => g.wraps ?? []));
    const placement = archPlacement(env, absRoot);
    for (const t of routable) if ((placement.get(t.entryPointId) ?? []).some((p) => wraps.has(p.id))) scoped.add(t.entryPointId);
    said.push(...groups.map((g) => `the group "${g.label}"`));
  }
  if (!scoped.size) return { matches: [], said: [] };
  let matches = matchKeywords(prompt, buildKeywordIndex(routable.filter((t) => scoped.has(t.entryPointId)), docOf), { limit: 2, named });
  // a prompt naming a collection or one of its fields: its writers' and readers' threads
  if (!matches.length) matches = byCollection.slice(0, 2);
  return { matches, said: matches.length ? said : [] };
}
