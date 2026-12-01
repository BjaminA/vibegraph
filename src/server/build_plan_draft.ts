// PLAN-v7 Stage 5b — LIVE roadmap drafting for the orchestrator.
//
// Decompose the RATIFIED architecture plan into an ordered, dependency-aware
// capability list. JSON reply is safe here (short prose strings, no code —
// the fence-first rule applies to code payloads, which this never carries).
// The draft crosses the SAME validateBuildPlan boundary as the canned path
// (foundation-first is STRUCTURAL there: needs[] may only reference earlier
// items), and grounding is enforced the same way as the system draft —
// claimed quotes not present in the description are demoted to INFERRED.
//
// Mirrors system_draft.ts; VG_CLAUDE_BIN stub for tests (M10R.7).

import { REASONING_DENIED_TOOLS, promptArgs, promptStdin } from "./reasoning_tools.ts";
import { spawn } from "child_process";
// .ts extensions: run directly by node type-stripping in test:build-plan-draft.
import { resolveClaudeBin, spawnEnv } from "./run/synth_args.ts";
import { validateBuildPlan } from "./build_plan.ts";
import { replyObject } from "./json_reply.ts";
import { buildablePromptLines, gateBuilds } from "./stage_area.ts";
import { checkQuote, descriptionSource, sourceSet, type Source } from "./sources.ts";
import type { BuildPlan, SystemPlan } from "../shared/protocol";
import type { Plan } from "../shared/plan_types.ts";
import { ownCallEnv } from "../shared/own_call.ts";

// M-GF3.5 — a Modify on the proposed roadmap: the human's guidance plus the
// draft it applies to. The drafter REVISES (same JSON contract, full list
// back) instead of restarting blind.
export interface RoadmapRevision {
  guidance: string;
  previous?: BuildPlan | null;
}

export function buildPrompt(plan: SystemPlan, revision?: RoadmapRevision, planDoc?: Plan | null, scopeLines: string[] = []): string {
  const planLines = plan.subsystems.map((s) => `  - ${s.id} (${s.kind}): ${s.label}`).join("\n");
  // 2026-10-27 (PLAN-M-PLANFLOW C3): the plan's items a stage may say it builds
  const buildable = buildablePromptLines(planDoc ?? null);
  const revisionLines = revision
    ? [
        "",
        "A previous draft exists and the human asked for a REVISION. Keep what the",
        "guidance doesn't touch; return the FULL revised roadmap (same JSON contract,",
        "same ordering rules).",
        ...(revision.previous
          ? [
              "Previous draft:",
              ...revision.previous.items.map(
                (i) => `  ${i.id}: ${i.capability}${i.needs.length ? ` (needs: ${i.needs.join(", ")})` : ""}${i.builds?.length ? ` (builds: ${i.builds.join(", ")})` : ""}`,
              ),
            ]
          : []),
        `REVISION GUIDANCE: ${revision.guidance}`,
      ]
    : [];
  return [
    "You are planning the BUILD ORDER for a Python project whose architecture a human",
    "has already ratified. Decompose it into 2-7 SMALL, sequential capabilities — each",
    "one buildable as a single increment of a few new modules.",
    "",
    `Return ONLY a JSON object: {"items": [{"id", "capability", "needs", "groundedIn"${buildable.length ? ', "builds"' : ""}}]}`,
    "- id: a short kebab-case slug (e.g. \"note-validation\").",
    "- capability: ONE sentence instructing a builder what to build (it will be handed",
    "  to a builder agent verbatim). Concrete, not vague.",
    "- needs: ids of items that must be BUILT FIRST. An item may only need items that",
    "  appear EARLIER in the list — the list order IS the build order.",
    `- groundedIn: a SHORT VERBATIM QUOTE from the plan description${scopeLines.length ? " or an agreed plan scope line" : ""} justifying the item,`,
    "  or null if inferred. NEVER fabricate a quote (quotes are checked).",
    ...(buildable.length ? [
      "- builds: the ids, from the planned items below, of what this stage builds or",
      "  changes; [] when it builds none of them. Only ids from the list (ids are checked).",
    ] : []),
    "",
    "FOUNDATION-FIRST ordering (strict): pure logic first, then storage, then routes/",
    "wiring — each increment must be verifiable the moment it lands, and every",
    "increment's behavioural check can only exercise PURE functions, so front-load the",
    "pure cores the later increments will lean on.",
    "",
    "Ratified architecture:",
    planLines || "  (none)",
    ...(buildable.length ? ["Planned items a stage can build (id, kind, where its code lives):", ...buildable] : []),
    // 2026-10-27 (PLAN-M-PLANFLOW C1): the agreed plan scope bounds the roadmap
    ...scopeLines,
    `Description: ${plan.description}`,
    ...revisionLines,
  ].join("\n");
}

/** Grounding enforcement (the system-draft lineage): a "quote" in none of the
 *  sources shown (the description, and 2026-10-27 the AGREED plan scope lines,
 *  sources.ts) is not grounding: demoted to INFERRED. A kept quote records where
 *  it was found (`groundedBy`). Mutates the roadmap; returns how many were demoted. */
export function groundRoadmap(plan: BuildPlan, sources: Source[], description: string): number {
  const shown = sourceSet(sources.length ? sources : [descriptionSource(description)]);
  let demoted = 0;
  for (const it of plan.items) {
    if (it.groundedIn == null) continue;
    const c = checkQuote(shown, it.groundedIn, { min: 1 });
    if (c.ok) it.groundedBy = c.sources.slice(0, 8);
    else { it.groundedIn = null; delete it.groundedBy; demoted += 1; }
  }
  return demoted;
}

export interface BuildPlanDraftResult {
  plan: BuildPlan | null;
  error?: string;
}

export function draftBuildPlan(sysPlan: SystemPlan, cwd: string, revision?: RoadmapRevision, planDoc?: Plan | null, scopeLines: string[] = [], sources: Source[] = []): Promise<BuildPlanDraftResult> {
  const prompt = buildPrompt(sysPlan, revision, planDoc, scopeLines);
  // Model tier: thinking — roadmap planning.
  const spawnTarget = resolveClaudeBin("thinking");
  const { cmd, args: pre } = spawnTarget;
  return new Promise((resolve) => {
    const child = spawn(
      cmd,
      [...pre, "-p", "--output-format", "json", "--strict-mcp-config",
        "--mcp-config", '{"mcpServers":{}}',
        "--dangerously-skip-permissions", "--disallowedTools", REASONING_DENIED_TOOLS.join(","), ...promptArgs(prompt)],
      { cwd, env: ownCallEnv(spawnEnv(spawnTarget)) },
    );
    child.stdin?.end(promptStdin(prompt)); // 6d pre-flight: no open pipe — claude -p otherwise waits 3s for stdin per draft
    let out = "";
    let err = "";
    child.stdout.on("data", (b: Buffer) => { out += b.toString(); });
    child.stderr.on("data", (b: Buffer) => { err += b.toString(); });
    child.on("close", (code) => {
      if (code !== 0) {
        const first = err.split("\n").find((l) => l.trim()) ?? `exit ${code}`;
        resolve({ plan: null, error: `claude -p exited ${code}: ${first}` });
        return;
      }
      let text = "";
      try {
        const parsed = JSON.parse(out);
        text = typeof parsed.result === "string" ? parsed.result : "";
      } catch {
        resolve({ plan: null, error: `could not parse claude -p envelope: ${out.slice(0, 200)}` });
        return;
      }
      let body: any;
      try {
        body = replyObject(text);
      } catch {
        resolve({ plan: null, error: `roadmap reply was not JSON: ${text.slice(0, 200)}` });
        return;
      }
      const items = Array.isArray(body?.items) ? body.items : [];
      const plan: BuildPlan = {
        version: "1",
        description: sysPlan.description,
        items: items.map((it: any) => ({
          id: it?.id,
          capability: it?.capability,
          needs: Array.isArray(it?.needs) ? it.needs : [],
          groundedIn: it?.groundedIn ?? null,
          ...(Array.isArray(it?.builds) ? { builds: it.builds.filter((b: unknown) => typeof b === "string" && b.trim() && b.length <= 80).slice(0, 12) } : {}),
          status: "pending",
        })),
        drafted: true,
      };
      const invalid = validateBuildPlan(plan);
      if (invalid) {
        resolve({ plan: null, error: `drafted roadmap failed validation: ${invalid}` });
        return;
      }
      const demoted = groundRoadmap(plan, sources, sysPlan.description);
      if (demoted > 0) console.warn(`  [BuildPlanDraft] demoted ${demoted} fabricated quote(s) to INFERRED`);
      // the same for what a stage says it builds: an id the plan does not hold is dropped
      const unknownBuilds = gateBuilds(plan, planDoc ?? null);
      if (unknownBuilds > 0) console.warn(`  [BuildPlanDraft] dropped ${unknownBuilds} "builds" id(s) the plan does not hold`);
      resolve({ plan });
    });
    child.on("error", (e) => {
      resolve({ plan: null, error: `claude -p spawn error: ${e.message}` });
    });
  });
}
