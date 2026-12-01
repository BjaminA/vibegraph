// THE SOURCES A DRAFT MAY QUOTE (2026-10-27, PLAN-M-PLANFLOW C2): one answer
// to "what may a draft quote?". Each drafter had its own gate over its own
// joined text: the architecture draft and the roadmap a lowercase substring of
// the description, a plan draft the documents and specs' pages, a software spec
// its saved pages. Now a source is one record (an id, a kind, who stated or
// ratified it, its text), and every quote gate asks one matcher which of the
// sources it showed holds the quote, and records those ids, so a later change
// to a source can say what rested on it.
//
// What a gate may cite is still what its prompt SHOWED (a source not shown is
// not citable however true); the registry is one vocabulary and one matcher,
// not one pool. A project document counts as a source on its own, as before
// (a person's decision, PLAN-M-PLANFLOW C2: `standing: "document"` marks it,
// so a stricter rule can leave documents out without a new record).
// The id-based gates (the Brief, the plan scope, the architecture proposal)
// cite the facts pack's ids, which stay theirs.
//
// No imports: every gate reaches this, so it must reach nothing back. What the
// project's own stores hold as sources is read in project_sources.ts.

export type SourceKind = "description" | "objective" | "scope" | "brief" | "rule" | "doc" | "spec";
/** stated by a person / ratified by a person / a document as written / derived from the code */
export type SourceStanding = "stated" | "ratified" | "document" | "derived";
export interface Source { id: string; kind: SourceKind; standing: SourceStanding; text: string; by?: string }

/** One normal form for every quote check: case, curly quotes, dashes, markdown marks and spacing. */
export function normalizeForCite(s: string): string {
  return s.toLowerCase()
    .replace(/[‘’‚‛]/g, "'").replace(/[“”„]/g, '"').replace(/[–—]/g, "-")
    .replace(/[*_`#>|]/g, "").replace(/\s+/g, " ").trim();
}

export interface SourceSet { list: Source[]; norm: Map<string, string> }
export const sourceSet = (list: readonly Source[]): SourceSet => ({ list: [...list], norm: new Map(list.map((s) => [s.id, normalizeForCite(s.text)])) });

export type QuoteCheck = { ok: true; quote: string; sources: string[] } | { ok: false; why: "short" | "absent"; quote: string };

/** Which shown sources hold this quote (normalised, as one stretch of one source). */
export function checkQuote(set: SourceSet, quote: string, opts: { min?: number } = {}): QuoteCheck {
  const q = quote.trim();
  const n = normalizeForCite(q);
  if (n.length < (opts.min ?? 12)) return { ok: false, why: "short", quote: q };
  const hits = set.list.filter((s) => set.norm.get(s.id)!.includes(n)).map((s) => s.id);
  return hits.length ? { ok: true, quote: q, sources: hits } : { ok: false, why: "absent", quote: q };
}

/** Texts handed to a drafter (documents, a spec's pages) as sources. */
export function textSources(items: ReadonlyArray<{ ref?: string; text: string | null }>, kind: "doc" | "spec", tool?: string): Source[] {
  return items.filter((t): t is { ref?: string; text: string } => typeof t.text === "string" && !!t.text)
    .map((t, i) => ({ id: kind === "spec" ? `spec:${tool ?? "?"}:${t.ref ?? i + 1}` : `doc:${t.ref ?? i + 1}`, kind, standing: "document" as const, text: t.text }));
}

/** The person's description as a source (project_sources.ts reads the stores). */
export const descriptionSource = (text: string): Source => ({ id: "plan:description", kind: "description", standing: "stated", text: text.trim() });
