// E7 (PLAN-M-EXPLAIN.md, 2026-12-08): STATED facts the code cannot say, each
// quoted from a project document: who the project is for (goal), who decides
// what (governance), which repository deploys and where secrets live
// (topology). A registry kind (stated_registry.ts): a person's fact lands
// agreed, a model's waits in the inbox. Every fact carries the document's own
// words; `add` refuses a quote that is not in the document. A fact is STALE
// once its quoted words are no longer in the document (an edit to that
// passage), and GONE when the document is; a passage that only moved keeps the
// fact fresh and says where it is now. Never used to decide anything: it is
// said, with its quote, on the Explain page and in the export.

import * as fs from "fs";
import * as path from "path";
import { defineRegistryKind, loadRegistry, type RegistryEntry } from "./stated_registry.ts";
import { normalizeForCite } from "./sources.ts";
import { wordsOf } from "../shared/describe_vocab.ts";

export type FactTopic = "goal" | "governance" | "topology" | "other";
export const FACT_TOPICS: FactTopic[] = ["goal", "governance", "topology", "other"];
export const FACT_TOPIC_WORDS: Record<FactTopic, string> = wordsOf<FactTopic>("fact-topic");
export interface FactWhat {
  topic: FactTopic;
  /** the fact, one line */
  text: string;
  /** the document's own words, verbatim (whitespace and quote marks normalised when compared) */
  quote: string;
  /** the project document it is quoted from */
  doc: string;
}

const LINE = /^[^\n\0]{1,240}$/;
const projectPath = (p: unknown) => typeof p === "string" && !!p && !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.split(/[\\/]/).includes("..");

export const FACTS = defineRegistryKind<FactWhat>({
  kind: "fact",
  file: path.join(".vibegraph", "facts.json"),
  validateWhat(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return "what is an object: { topic, text, quote, doc }";
    const x = w as Record<string, unknown>;
    if (!FACT_TOPICS.includes(x.topic as FactTopic)) return `topic is one of ${FACT_TOPICS.join(", ")}`;
    if (typeof x.text !== "string" || !LINE.test(x.text)) return "text is the fact, one line of at most 240 characters";
    if (typeof x.quote !== "string" || x.quote.trim().length < 12 || x.quote.length > 600) return "quote is the document's own words, 12 to 600 characters";
    if (!projectPath(x.doc)) return "doc is a file in the project";
    return null;
  },
  same: (a, b) => a.topic === b.topic && normalizeForCite(a.text) === normalizeForCite(b.text),
  describe: (w) => `${w.topic}: ${w.text} (quoted from ${w.doc})`,
});

/** Where the quote starts in the document now (1-based line), or null. */
export function findQuote(text: string, quote: string): number | null {
  const q = normalizeForCite(quote);
  if (!q) return null;
  const lines = text.split("\n");
  // the quote may run across lines: grow a window from each line until it holds or passes the quote's length
  if (!normalizeForCite(text).includes(q)) return null;
  for (let i = 0; i < lines.length; i++) {
    let acc = "";
    for (let j = i; j < lines.length && j < i + 40; j++) {
      acc = normalizeForCite(`${acc} ${lines[j]}`);
      if (acc.includes(q)) {
        // the quote starts on line i only if the window without line i lacks it
        if (!normalizeForCite(lines.slice(i + 1, j + 1).join(" ")).includes(q)) return i + 1;
        break;
      }
      if (acc.length > q.length * 2 + 400) break;
    }
  }
  return null;
}

const readDoc = (root: string, doc: string): string | null => {
  if (!projectPath(doc)) return null;
  try { return fs.readFileSync(path.join(root, doc), "utf-8"); } catch { return null; }
};

export interface FactState { state: "fresh" | "stale" | "gone"; line: number | null; why?: string }

/** Is the quote still in its document, and where? */
export function factState(root: string, w: FactWhat): FactState {
  const text = readDoc(root, w.doc);
  if (text === null) return { state: "gone", line: null, why: `${w.doc} is no longer in the project` };
  const line = findQuote(text, w.quote);
  return line ? { state: "fresh", line } : { state: "stale", line: null, why: `the quoted words are no longer in ${w.doc}` };
}

/** A new fact's entry input: the quote must be in the document, cited at its line. */
export function factInput(root: string, w: FactWhat, id: string | undefined, taken: string[]): { input?: { id: string; what: FactWhat; cite: string[] }; error?: string } {
  const bad = FACTS.validateWhat(w);
  if (bad) return { error: bad };
  const text = readDoc(root, w.doc);
  if (text === null) return { error: `${w.doc} is not a file in the project` };
  const line = findQuote(text, w.quote);
  if (!line) return { error: `the quote is not in ${w.doc}: quote the document's own words` };
  let n = 1;
  while (taken.includes(`${w.topic}-${n}`)) n++;
  return { input: { id: id ?? `${w.topic}-${n}`, what: { ...w, quote: w.quote.trim(), text: w.text.trim() }, cite: [`${w.doc}:${line}`] } };
}

export interface FactLine { entry: RegistryEntry<FactWhat>; state: FactState }

/** Every fact with its state, agreed first, by topic. */
export function statedFacts(root: string): FactLine[] {
  return loadRegistry<FactWhat>(root, "fact").entries
    .map((entry) => ({ entry, state: factState(root, entry.what) }))
    .sort((a, b) => FACT_TOPICS.indexOf(a.entry.what.topic) - FACT_TOPICS.indexOf(b.entry.what.topic) || (a.entry.status === "ratified" ? 0 : 1) - (b.entry.status === "ratified" ? 0 : 1));
}

/** One fact as a line: its kind (STATED once agreed), the fact, the quote and where, STALE / GONE said. */
export function factLine(f: FactLine): string {
  const w = f.entry.what;
  const kind = f.entry.status === "ratified" ? "STATED" : `PROPOSED by ${f.entry.by === "human" ? "a person" : "a model"}, not agreed`;
  const where = f.state.line ? `${w.doc}:${f.state.line}` : w.doc;
  const mark = f.state.state === "fresh" ? "" : ` **${f.state.state.toUpperCase()}**: ${f.state.why}`;
  return `${w.text} (${kind}; ${f.entry.id}) — "${w.quote}" (${where})${mark}`;
}

export function formatFactsMd(facts: FactLine[]): string {
  const out = ["# Stated facts, quoted", "",
    "What the code cannot say: who the project is for, who decides what, where things live. Each is quoted from a project document and agreed by a person; a fact whose words have left its document is STALE.", ""];
  if (!facts.length) return [...out, "None stated (`vibegraph fact add \"<the fact>\" --topic goal --doc <file> --quote \"<the document's words>\"`)."].join("\n") + "\n";
  for (const t of FACT_TOPICS) {
    const these = facts.filter((f) => f.entry.what.topic === t);
    if (!these.length) continue;
    out.push(`## ${FACT_TOPIC_WORDS[t]}`, "", ...these.map((f) => `- ${factLine(f)}`), "");
  }
  return out.join("\n");
}
