// WHERE A RULE WAS WRITTEN, RANKED (2026-10-22, the root-cause handoff RC5:
// "rule sourcing is lossy"). A module docstring weighed what a "Rules" section
// of CLAUDE.md weighed, so a person's own list of rules competed with every
// sentence that described code, and some were never proposed. Three tiers, the
// first always read first and never cut by the score threshold:
//
//   1  a rule section of an agent-instruction file (CLAUDE.md, AGENTS.md)
//   2  the rest of the project's prose (READMEs, design and operations docs)
//   3  a module header or a docstring

import { DIRECTION_FILE, loadDirection } from "./project_direction.ts";
import { loadConstraints } from "./constraint_store.ts";

export type SourceTier = 1 | 2 | 3;

/** 2026-10-29 (a field review: an agreed "never … from browser code" stayed
 *  prose, nothing proposed its check): the sentences a person already agreed
 *  (a project direction) or stated (a rule) that nothing checks. Read first,
 *  as tier 1; their check is a person's step (`constraints add`, or
 *  `constraint propose <id> --check …` for a stated rule). */
export function decidedSentences(root: string): Array<{ file: string; id: string; text: string; where: "direction" | "stated" }> {
  const out: Array<{ file: string; id: string; text: string; where: "direction" | "stated" }> = [];
  for (const r of loadDirection(root).rules.filter((x) => x.status === "agreed" && !x.check)) out.push({ file: DIRECTION_FILE.split("\\").join("/"), id: r.id, text: r.text, where: "direction" });
  let stated: Array<{ id: string; text: string; check?: unknown; checks?: unknown[] }> = [];
  try { stated = loadConstraints(root) as never; } catch { stated = []; }
  for (const c of stated.filter((x) => !x.check && !(x.checks ?? []).length && x.text)) out.push({ file: ".vibegraph/constraints.json", id: c.id, text: c.text, where: "stated" });
  return out;
}

const AGENT_FILE = /(^|\/)(CLAUDE|AGENTS)\.md$/i;

export function sourceTier(c: { file: string; where: string; under?: string }, ruleHeading: RegExp): SourceTier {
  // 2026-10-29: a direction a person agreed to is their own rule, first
  if (c.where === "direction" || c.where === "stated") return 1;
  if (c.where !== "prose") return 3;
  return AGENT_FILE.test(c.file) && !!c.under && ruleHeading.test(c.under) ? 1 : 2;
}
