// E8 (PLAN-M-EXPLAIN.md, 2026-12-08): the Explain page for the viewer, read on
// demand (`explain-get`) from what the server already holds: the parsed
// files, the entry points, the stack and the store-applied map. The same
// inputs and builder as the CLI and the export (explain_inputs.ts), so the
// three cannot disagree. Nothing here calls a model.
import { basename } from "node:path";
import type { ArchModelRecord } from "../shared/protocol";
import { explainInputs, type ExplainEnv } from "./explain_inputs.ts";
import { buildExplain, type ExplainPage } from "./explain_page.ts";

export interface ExplainReply { page: ExplainPage | null; error?: string }

/** A subsystem name from the page: a folder, at most 256 characters, never a path out. */
export function cleanSubsystem(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const s = raw.trim().slice(0, 256);
  return s.includes("..") ? null : s;
}

export function explainNow(root: string | null, env: ExplainEnv, stack: unknown, architecture: ArchModelRecord | null, subsystem: unknown, now: Date = new Date()): ExplainReply {
  if (!root) return { page: null, error: "the Explain page needs a project directory" };
  if (!architecture) return { page: null, error: "the map is not built yet: wait for the first pass" };
  try {
    const page = buildExplain(explainInputs(root, basename(root), env, stack, architecture), { subsystem: cleanSubsystem(subsystem), now });
    return "error" in page ? { page: null, error: page.error } : { page };
  } catch (e) {
    return { page: null, error: `could not write the page: ${String((e as Error)?.message ?? e).split("\n")[0]}` };
  }
}
