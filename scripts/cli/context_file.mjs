// `context-file`: the stated rules' places, written into the project's context
// file (h029, bench/hypotheses/h029-tool-written-context-file.md).
//
// h028 found that one line naming where a rule applies made a plain context
// file reliable on D1. That line was copied from the hooks' anchor for the
// task in hand. A context file is written before any task, so this writer has
// no thread to rank by: it lists EVERY place each rule's code words are
// defined in the rule's scope (rule_anchors.ts with max = Infinity), grouped
// by name. Locations only, never code; a place is a match on the rule's words.
//
// The block sits between its own markers, so a re-run replaces it and leaves
// the rest of the file (a maintainer's own text) as it was.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { loadConstraints, statedRules } from "../../src/server/constraint_store.ts";
import { rulePlaces } from "../../src/server/rule_anchors.ts";

export const RULES_BEGIN = "<!-- vibegraph-rules:begin -->";
export const RULES_END = "<!-- vibegraph-rules:end -->";
const HEAD_CHARS = 140;

/** A rule's opening words, enough to find it among the file's own rules. */
export function ruleHead(text) {
  const first = text.split(/;\s|\.\s/)[0].trim();
  return first.length > HEAD_CHARS ? `${first.slice(0, HEAD_CHARS - 1).trimEnd()}…` : first;
}

/** The block, or null when no stated rule names code that has a place. */
export function contextFileBlock(rules, files) {
  const places = rulePlaces(rules, files, { max: Infinity });
  if (!places.size) return null;
  const lines = [
    RULES_BEGIN,
    "## Where the stated rules name code",
    "",
    "Written by VibeGraph from the code (`vibegraph context-file`). For each stated rule that names code in backticks, every place that name is defined inside the rule's scope. A place is a match on the rule's words, not a claim that the rule governs that line.",
    "",
  ];
  for (const c of rules) {
    const ps = places.get(c.id);
    if (!ps) continue;
    const byName = new Map();
    for (const p of ps) {
      if (!byName.has(p.name)) byName.set(p.name, []);
      byName.get(p.name).push(`${p.file}:${p.line}`);
    }
    const where = [...byName].map(([name, at]) => `\`${name}\` at ${at.join(", ")}`).join("; ");
    lines.push(`- "${ruleHead(c.text)}" (${c.id}, ${ps.length} place${ps.length === 1 ? "" : "s"}): ${where}`);
  }
  lines.push(RULES_END);
  return lines.join("\n");
}

/** Put the block into `text`: replace the marked block if there is one, else append it. */
export function withBlock(text, block) {
  const at = text.indexOf(RULES_BEGIN);
  const end = text.indexOf(RULES_END);
  if (at >= 0 && end > at) return `${text.slice(0, at)}${block}${text.slice(end + RULES_END.length)}`;
  return `${text.replace(/\s*$/, "")}${text.trim() ? "\n\n" : ""}${block}\n`;
}

const USAGE = `usage: context-file [<root>] [--write] [--file <name>]
  print the stated rules' places (every place each rule's code words are defined in its scope);
  --write puts them into <root>/CLAUDE.md (or --file) between ${RULES_BEGIN} and ${RULES_END}`;

export function runContextFile(args) {
  let root = ".", write = false, file = "CLAUDE.md";
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--write") write = true;
    else if (a === "--file") file = args[++i];
    else if (a === "--help" || a === "-h") return { text: `${USAGE}\n`, exitCode: 0 };
    else if (a.startsWith("--")) return { text: `context-file: unknown option ${a}\n${USAGE}\n`, exitCode: 2 };
    else root = a;
  }
  if (!file || file.includes("..") || file.startsWith("/")) return { text: `context-file: --file must be a name inside the root\n`, exitCode: 2 };
  const absRoot = resolve(root);
  if (!existsSync(absRoot)) return { text: `context-file: no such directory: ${absRoot}\n`, exitCode: 2 };
  const rules = statedRules(loadConstraints(absRoot));
  if (!rules.length) return { text: "context-file: no stated rules (.vibegraph/constraints.json)\n", exitCode: 1 };
  const { envelope } = loadEnvelope(absRoot, null, pipelineHere(absRoot), { cache: true });
  const block = contextFileBlock(rules, envelope.files ?? {});
  if (!block) return { text: "context-file: no stated rule names code that is defined in its scope\n", exitCode: 1 };
  if (!write) return { text: `${block}\n`, exitCode: 0 };
  const target = join(absRoot, file);
  const before = existsSync(target) ? readFileSync(target, "utf-8") : "";
  writeFileSync(target, withBlock(before, block));
  return { text: `${target}: the stated rules' places written (${block.split("\n").filter((l) => l.startsWith("- ")).length} rules)\n`, exitCode: 0 };
}
