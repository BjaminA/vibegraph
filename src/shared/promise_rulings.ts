// PROMISES AGAINST RULINGS (2026-12-17). In a test a fix kept a promise and
// overturned a decision the owner had written down months before: both were in
// the project, and nothing put them side by side. This does. Word overlap, so a
// line here is something to READ, never a conflict found.

export interface RulingLine { file: string; line: number; text: string }

/** Words that say a person decided something, or that a thing is meant to be so. */
const DECIDED = /\b(ruled|rulings?|decided|decisions?|agreed|approved|signed off|settled|by design|on purpose|deliberate(?:ly)?|intentional(?:ly)?|owner(?:'s)? (?:call|ask|rule|choice))\b|\([A-Z][a-z]+, \d{4}-\d{2}-\d{2}/i;
export const isRuling = (text: string): boolean => DECIDED.test(text);

const STOP = new Set(("the a an and or of to in on for is are was were be been it its that this with as at by from not no never has have had do does did but so if when which who what we our you your they their he she then than there here should would could can cannot will only any all each one two must may into out up over under about after before also more most other same such own very just than per via yes").split(" "));
/** A word's crude stem, so "closed", "closes" and "closing" meet. */
export function stem(w: string): string {
  for (const s of ["ingly", "ing", "ied", "ies", "ed", "es", "ly", "s", "e"]) if (w.endsWith(s) && w.length - s.length >= 3) return w.slice(0, -s.length);
  return w;
}
export const stems = (t: string): string[] => [...new Set((t.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w)).map(stem))];

export interface RulingHit extends RulingLine { shared: string[]; score: number }

/** The recorded decisions that share most with a promise. At least `min` of its
 *  words must meet, each weighed by how few rulings use it. */
export function rulingsAbout(text: string, rulings: RulingLine[], opts: { max?: number; min?: number } = {}): RulingHit[] {
  const rows = rulings.map((r) => ({ r, words: new Set(stems(r.text)) }));
  const df = new Map<string, number>();
  for (const { words } of rows) for (const w of words) df.set(w, (df.get(w) ?? 0) + 1);
  const ask = stems(text);
  return rows.map(({ r, words }) => {
    const shared = ask.filter((w) => words.has(w));
    const score = shared.reduce((s, w) => s + Math.log(1 + rows.length / df.get(w)!), 0) / Math.sqrt(1 + words.size / 20);
    return { ...r, shared, score };
  }).filter((h) => h.shared.length >= (opts.min ?? 3)).sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line).slice(0, opts.max ?? 3);
}
