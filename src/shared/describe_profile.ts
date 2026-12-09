// A SYSTEM'S DESCRIPTION AS TERMS (2026-12-09, PLAN-M-EXPLAIN): the Explain
// page's lines counted by their terms of describe-vocabulary.json, and two such
// profiles compared. Because both pages are made of the same fixed terms, the
// comparison is exact where the terms are equal, and a specific term the other
// side lacks is compared again at its broader term ("every few minutes" and
// "hourly" are both "more than once a day"). Counts only: names and evidence
// stay on the pages. A page gives each thing its terms once (explain_page.ts),
// so a count is a number of things: processes and hop targets by part, hops
// by channel, schedules, model calls, subsystems by entry kind. Pure and
// webview-safe.

import { broaderOf, isTerm, DESCRIBE_VOCABULARY, VOCAB_VERSION } from "./describe_vocab.ts";

export interface TermProfile {
  /** the vocabulary version the terms are from: two versions do not compare */
  vocabulary: string;
  system: string;
  subsystem: string | null;
  at: string;
  /** lines per term */
  terms: Record<string, number>;
  /** lines per broader term (a specific term counted once more at its broader one) */
  broader: Record<string, number>;
}

interface PageLike {
  title: string; subsystem: string | null; at: string; vocabulary?: string;
  sections: Array<{ lines: Array<{ terms?: string[] }>; blocks?: Array<{ lines: Array<{ terms?: string[] }> }> }>;
}

export function profileOf(page: PageLike): TermProfile {
  const terms: Record<string, number> = {}, broader: Record<string, number> = {};
  for (const s of page.sections) for (const l of [...s.lines, ...(s.blocks ?? []).flatMap((b) => b.lines)]) {
    for (const t of l.terms ?? []) {
      if (!isTerm(t)) throw new Error(`a line carries "${t}", which is not a term of describe-vocabulary.json`);
      terms[t] = (terms[t] ?? 0) + 1;
      const b = broaderOf(t);
      if (b) broader[b] = (broader[b] ?? 0) + 1;
    }
  }
  const sort = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));
  return { vocabulary: page.vocabulary ?? VOCAB_VERSION, system: page.title, subsystem: page.subsystem, at: page.at, terms: sort(terms), broader: sort(broader) };
}

/** A page's JSON or a profile's JSON, as a profile. */
export function asProfile(x: unknown): TermProfile | { error: string } {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return { error: "not a JSON object" };
  if (Array.isArray(o.sections)) {
    try { return profileOf(o as unknown as PageLike); } catch (e) { return { error: (e as Error).message }; }
  }
  if (o.terms && typeof o.terms === "object" && typeof o.vocabulary === "string") {
    const bad = Object.keys(o.terms as object).filter((t) => !isTerm(t));
    if (bad.length) return { error: `not terms of describe-vocabulary.json: ${bad.slice(0, 5).join(", ")}` };
    return o as unknown as TermProfile;
  }
  return { error: "neither an Explain page (`explain --json`) nor a profile (`explain --terms`)" };
}

export interface FacetComparison {
  facet: string;
  words: string;
  both: string[];
  onlyA: string[];
  onlyB: string[];
  /** a term one side lacks whose broader term both sides have */
  broadBoth: string[];
}
export interface ProfileComparison { a: string; b: string; vocabulary: string; facets: FacetComparison[]; error?: string }

const facetOf = (t: string) => t.slice(0, t.indexOf(":"));

/** Two profiles, facet by facet, in the vocabulary's facet order. `kind` and
 *  `freshness` say where lines come from, not what the system is, so they are
 *  compared too, last. */
export function compareProfiles(a: TermProfile, b: TermProfile): ProfileComparison {
  const out: ProfileComparison = { a: a.subsystem ? `${a.system} · ${a.subsystem}` : a.system, b: b.subsystem ? `${b.system} · ${b.subsystem}` : b.system, vocabulary: a.vocabulary, facets: [] };
  if (a.vocabulary !== b.vocabulary) return { ...out, error: `vocabulary ${a.vocabulary} and ${b.vocabulary}: terms of two versions do not compare; write both with one version` };
  const order = [...Object.keys(DESCRIBE_VOCABULARY.facets).filter((f) => f !== "kind" && f !== "freshness"), "kind", "freshness"];
  for (const facet of order) {
    const ta = Object.keys(a.terms).filter((t) => facetOf(t) === facet), tb = Object.keys(b.terms).filter((t) => facetOf(t) === facet);
    if (!ta.length && !tb.length) continue;
    const sb = new Set(tb), sa = new Set(ta);
    const onlyA = ta.filter((t) => !sb.has(t)), onlyB = tb.filter((t) => !sa.has(t));
    const broadBoth = [...new Set([...onlyA, ...onlyB].map(broaderOf).filter((x): x is string => !!x && !!a.broader[x] && !!b.broader[x]))];
    out.facets.push({ facet, words: DESCRIBE_VOCABULARY.facets[facet].words, both: ta.filter((t) => sb.has(t)), onlyA, onlyB, broadBoth });
  }
  return out;
}

const wordsOfTerm = (t: string) => {
  const f = DESCRIBE_VOCABULARY.facets[facetOf(t)];
  return f?.terms[t.slice(t.indexOf(":") + 1)]?.words ?? t;
};

export function comparisonMarkdown(c: ProfileComparison, a: TermProfile, b: TermProfile): string {
  const out = [`# ${c.a} and ${c.b}, compared`, "",
    `> Both descriptions are made of the terms of VibeGraph's describing vocabulary (version ${c.vocabulary}), so a term is the same thing on both sides. Counts are lines on each Explain page. "At the broader term" means the specific words differ and the broader term is shared.`, ""];
  if (c.error) return [...out, c.error, ""].join("\n");
  const n = (p: TermProfile, t: string) => p.terms[t] ?? 0;
  const say = (t: string) => `${wordsOfTerm(t)} (\`${t}\`)`;
  for (const f of c.facets) {
    out.push(`## ${f.words}`, "");
    if (f.both.length) out.push(`- Both: ${f.both.map((t) => `${say(t)} ${n(a, t)} / ${n(b, t)}`).join("; ")}`);
    if (f.onlyA.length) out.push(`- Only ${c.a}: ${f.onlyA.map((t) => `${say(t)} ${n(a, t)}`).join("; ")}`);
    if (f.onlyB.length) out.push(`- Only ${c.b}: ${f.onlyB.map((t) => `${say(t)} ${n(b, t)}`).join("; ")}`);
    if (f.broadBoth.length) out.push(`- At the broader term, both: ${f.broadBoth.map((t) => `${say(t)} ${a.broader[t]} / ${b.broader[t]}`).join("; ")}`);
    out.push("");
  }
  return out.join("\n");
}
