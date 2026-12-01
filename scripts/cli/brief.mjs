// `brief <entry>` (2026-09-29) — the MCP tool vibegraph_thread_brief for a
// plain Claude with no server: one call returns a thread's contract and the
// verbatim source of its PRIMARY functions (src/server/thread_brief.ts, the
// same builder the MCP tool uses). Zero tokens.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { threadContexts } from "../thread_context.mjs";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { formatContractBlock } from "../../src/server/thread_contract.ts";
import { buildThreadBrief } from "../../src/server/thread_brief.ts";
import { lookupEntry } from "../../src/shared/entry_lookup.ts";
import { cliPath } from "./winpath.mjs";

export const BRIEF_USAGE = `brief <entry id> [<root>] [--max <chars>] [--contract]   one thread: its contract, then the verbatim
                                  source of its PRIMARY functions only (ranked as the thread view ranks them); --contract
                                  prints the contract alone; zero tokens`;

export function runBrief({ root, entryPointId: given, maxChars, pipeline, contractOnly = false }) {
  const absRoot = resolve(cliPath(root));
  const loaded = loadEnvelope(absRoot, null, pipeline ?? {}, { cache: true });
  const env = loaded.envelope;
  // 2026-11-04: an id spelled from another folder (a hook's root) is read when it names one thread
  const found = lookupEntry(env.threads.map((t) => t.entryPointId).filter(Boolean), given);
  if (!found.id) {
    return { text: `No thread for ${given}.${found.near.length ? ` Did you mean: ${found.near.join(", ")}?` : ""}\n`, exitCode: 1 };
  }
  const entryPointId = found.id;
  const thread = env.threads.find((t) => t.entryPointId === entryPointId);
  const head = found.note ? `(${found.note}.)\n` : "";
  let constraints = [];
  try { constraints = loadConstraints(absRoot); } catch { constraints = []; }
  const ctx = threadContexts(env, absRoot, constraints, { only: new Set([entryPointId]) });
  const c = ctx.byEntry.get(entryPointId);
  // 2026-10-26: the contract alone, what the Claude Code pane's Thread tab draws
  if (contractOnly) return { text: `${head}${c ? formatContractBlock(c.contract) : "(no contract)"}\n`, exitCode: c ? 0 : 1 };
  const brief = buildThreadBrief({
    thread, files: env.files, stack: ctx.stack, crossings: ctx.crossings,
    contractText: c ? formatContractBlock(c.contract) : "(no contract)",
    readSource: (rel) => { try { return readFileSync(join(absRoot, rel), "utf-8"); } catch { return null; } },
    ...(maxChars ? { maxChars } : {}),
  });
  return { text: head + brief.text + "\n", exitCode: 0, brief };
}
