// The harvest as one read (2026-11-13, bench h014 amendment 2). An agent reads
// one command's output, and Claude Code shows at most 30,000 characters of it;
// the old list printed four lines a candidate from score 5 up, so an agent read
// the first 22 of a list whose real rules mostly score 2 to 4. This prints every
// candidate, comments first (the sources by how often each was judged a real
// rule: comment, header, docstring, commit, prose), grouped by file with the
// path once, each as its line and the first 60 characters of its sentence, and
// stops before 30,000 characters, saying how many it left out.
//
// Measured with no agent before it was built (bench/harvest_window.py): on one
// small repository it shows 20 of the 23 known rules a harvest can reach; on
// three larger ones 33 of 82. Off unless VG_HARVEST_WINDOW=1.
import type { HarvestReport, RuleCandidate } from "./rule_harvest.ts";

export const WINDOW_CHARS = 30_000;
const QUOTE = 60;
const LETTER: Record<string, string> = { prose: "p", header: "h", docstring: "d", comment: "c", commit: "m" };
const SOURCE_RANK: Record<string, number> = { comment: 0, header: 1, docstring: 2, commit: 3, prose: 4 };

export const windowOn = (env: NodeJS.ProcessEnv = process.env): boolean => env.VG_HARVEST_WINDOW === "1";

const key = (c: RuleCandidate) => [SOURCE_RANK[c.where] ?? 5, -c.score, c.file, c.line] as const;
const cmp = (a: readonly (number | string)[], b: readonly (number | string)[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};

export function formatHarvestWindow(r: HarvestReport, opts: { all?: boolean; limit?: number } = {}): string {
  const limit = opts.all ? Infinity : (opts.limit ?? WINDOW_CHARS);
  const head = [
    `rule-shaped sentences that name code the IR knows: ${r.candidates.length} (${r.read.proseFiles} prose file(s), ${r.read.headers} header(s), ${r.read.docstrings} docstring(s), ${r.read.comments ?? 0} comment(s), ${r.read.commits ?? 0} commit(s) read)`,
    "Read this whole output: it is sized for one read. Each line is a place and the start of its sentence; open the place to judge it.",
    "c comment · h header · d docstring · m commit · p prose. Cite a line as <file>:<line>, a commit line as git:<sha>:<line>.",
    "",
  ];
  const groups = new Map<string, RuleCandidate[]>();
  for (const c of r.candidates) {
    const g = c.file.startsWith("git:") ? "commits" : c.file;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(c);
  }
  const ordered = [...groups].sort((a, b) => cmp(a[1].map(key).sort(cmp)[0], b[1].map(key).sort(cmp)[0]));
  const out: string[] = [...head];
  let used = head.join("\n").length + 1;
  let shown = 0;
  const footerRoom = 120;
  // the order decides what is left out: the window stops at the first line that does not fit
  let full = false;
  for (const [g, cs] of ordered) {
    const lines = cs.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line).map((c) => {
      const loc = c.file.startsWith("git:") ? `${c.file}:${c.line}` : String(c.line);
      return `  ${loc} ${LETTER[c.where] ?? "?"} ${c.quote.length > QUOTE ? c.quote.slice(0, QUOTE) : c.quote}`;
    });
    if (used + g.length + 1 + lines[0].length + 1 > limit - footerRoom) break;
    out.push(g);
    used += g.length + 1;
    for (const l of lines) {
      if (used + l.length + 1 > limit - footerRoom) { full = true; break; }
      out.push(l);
      used += l.length + 1;
      shown++;
    }
    if (full) break;
  }
  const left = r.candidates.length - shown;
  out.push("", left ? `${left} more candidate(s) not shown, to keep this one read (--all lists them).` : "Every candidate is shown.");
  return out.join("\n") + "\n";
}
