// THE DESCRIBING VOCABULARY (2026-12-09, PLAN-M-EXPLAIN): the words a system
// is described with, from one JSON (describe-vocabulary.json), so two systems'
// descriptions are made of the same parts and compare term by term.
//
//   - a TERM is `facet:id`; every line on the Explain page carries its terms;
//   - a word that DESCRIBES comes from `say(facet, id)`, which throws on a term
//     the vocabulary does not hold: a new value in the code is a failing test
//     (test/describe_vocab.test.mjs pins every union it reads), never a word
//     made up on the page;
//   - a specific term names a `broader` one, so two systems compare at the
//     broad level where their specific words differ;
//   - the set is FIXED. The Brief's core words (brief-vocabulary.json) are
//     merged in as the facets `function`, `method` and `feature`; a project's
//     own Brief words are not terms (they would not compare), and a page says
//     them as text only.
//
// Pure and webview-safe.

import core from "./describe-vocabulary.json" with { type: "json" };
import brief from "./brief-vocabulary.json" with { type: "json" };

export interface VocabTerm {
  words: string;
  definition: string;
  /** the broader term of the same facet two systems compare at */
  broader?: string;
  /** a comparison level only: no line is ever given it directly */
  abstract?: boolean;
  /** a mark of the edge grammar that is not a channel value */
  mark?: boolean;
}
export interface VocabFacet { words: string; definition: string; terms: Record<string, VocabTerm> }
export interface DescribeVocabulary { version: string; about: string; facets: Record<string, VocabFacet> }

const briefFacet = (name: "function" | "method" | "feature", what: string): VocabFacet => ({
  words: `Brief ${name}`, definition: `${what} (brief-vocabulary.json, core words only)`,
  terms: Object.fromEntries(Object.entries((brief as unknown as Record<string, Record<string, string>>)[name]).map(([id, def]) => [id, { words: id, definition: def }])),
});

export const DESCRIBE_VOCABULARY: DescribeVocabulary = {
  ...(core as DescribeVocabulary),
  facets: {
    ...(core as DescribeVocabulary).facets,
    function: briefFacet("function", "what a part of the system does"),
    method: briefFacet("method", "how it does it"),
    feature: briefFacet("feature", "a property it keeps"),
  },
};
export const VOCAB_VERSION = DESCRIBE_VOCABULARY.version;
export type Facet = keyof typeof core.facets | "function" | "method" | "feature";

export class VocabError extends Error {}

/** A key the object itself holds (never one of Object.prototype's: "constructor" is no facet). */
const own = <V>(o: Record<string, V>, k: string): V | undefined => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

function termEntry(facet: string, id: string): VocabTerm {
  const f = own(DESCRIBE_VOCABULARY.facets, facet);
  if (!f) throw new VocabError(`no facet "${facet}" in describe-vocabulary.json`);
  const t = own(f.terms, id);
  if (!t) throw new VocabError(`"${id}" is not a term of ${facet} in describe-vocabulary.json (terms: ${Object.keys(f.terms).join(", ")})`);
  return t;
}

/** The term `facet:id`; throws when the vocabulary does not hold it. */
export function term(facet: Facet, id: string): string { termEntry(facet, id); return `${facet}:${id}`; }

/** The words for a term; throws when the vocabulary does not hold it. */
export function say(facet: Facet, id: string): string { return termEntry(facet, id).words; }

/** Whether `facet:id` is a term. */
export function isTerm(t: string): boolean {
  const i = t.indexOf(":");
  if (i < 1) return false;
  const f = own(DESCRIBE_VOCABULARY.facets, t.slice(0, i));
  return !!f && !!own(f.terms, t.slice(i + 1));
}

/** The term's definition. */
export function defineTerm(t: string): string | null {
  if (!isTerm(t)) return null;
  const i = t.indexOf(":");
  return DESCRIBE_VOCABULARY.facets[t.slice(0, i)].terms[t.slice(i + 1)].definition;
}

/** The term a specific term rolls up to, or null. */
export function broaderOf(t: string): string | null {
  if (!isTerm(t)) return null;
  const i = t.indexOf(":");
  const b = DESCRIBE_VOCABULARY.facets[t.slice(0, i)].terms[t.slice(i + 1)].broader;
  return b ? `${t.slice(0, i)}:${b}` : null;
}

/** The ids a facet's values may take: its terms less the comparison levels and the marks. */
export function valueIds(facet: Facet): string[] {
  return Object.entries(DESCRIBE_VOCABULARY.facets[facet].terms).filter(([, t]) => !t.abstract && !t.mark).map(([id]) => id);
}

/** A facet as id → words, for a table keyed by a union the test pins. */
export function wordsOf<T extends string>(facet: Facet): Record<T, string> {
  return Object.fromEntries(Object.entries(DESCRIBE_VOCABULARY.facets[facet].terms).filter(([, t]) => !t.abstract).map(([id, t]) => [id, t.words])) as Record<T, string>;
}
