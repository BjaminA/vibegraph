// WHO BUILDS A STAGE, on the roadmap row (2026-10-27, PLAN-M-PLANFLOW C5,
// src/server/stage_builder.ts): a chip naming the builder (the Python builder
// or Claude Code) and why, one click to pick the other; the hand-off of a
// stage to the Agent Manager, its task written out (moved here from
// RoadmapPanel); and the `stage-ready` message the run loop and the chat's
// vibegraph_build_stage send, which readies a stage for the person's press.

import React, { useEffect } from "react";
import { Bot, Hammer } from "lucide-react";
import { bridge, type BuildPlan } from "../types";
import { prefillHookedTask } from "../HookedRunView";
import { GO_EVENT } from "../panels/useGoLinks";
import { languageForPath } from "../../shared/languages";
import type { Plan } from "../../shared/plan_types";
import { stageBuilder, builderWords } from "../../server/stage_builder";

type Item = BuildPlan["items"][number];

/** A stage handed to the Agent Manager's Claude Code session, its task written out. */
export function buildWithClaudeCode(it: Item, items: BuildPlan["items"]): void {
  const needs = it.needs.map((n) => items.find((x) => x.id === n)?.capability ?? n);
  prefillHookedTask([
    `Build this stage of the ratified roadmap (.vibegraph/build-plan.json, stage "${it.id}"): ${it.capability}`,
    ...(it.groundedIn ? [`It comes from the description: "${it.groundedIn}".`] : []),
    ...(needs.length ? [`It builds on stages already built: ${needs.join("; ")}.`] : []),
    // what the plan says this stage makes; the run's end checks its files against their folders
    ...(it.builds?.length ? [`It builds these planned items (.vibegraph/plan.json): ${it.builds.join(", ")}. Keep its changes in their folders.`] : []),
    "Work in the project's own languages and layout, and say how to check it when you are done.",
  ].join("\n"), it.id);
  document.dispatchEvent(new CustomEvent(GO_EVENT, { detail: { go: "sheet", id: "agents" } }));
}

/** A stage readied by the run or the chat: Claude Code's opens in the Agent Manager, the Python builder's in this panel. */
export function useStageReady(plan: BuildPlan | null, onPython: (stage: string) => void): void {
  useEffect(() => {
    const on = (m: { type: string; payload?: unknown }) => {
      if (m.type !== "stage-ready") return;
      const p = m.payload as { stage?: string; builder?: string } | undefined;
      const it = plan?.items.find((x) => x.id === p?.stage);
      if (!it) return;
      if (p?.builder === "claude-code") buildWithClaudeCode(it, plan!.items);
      else onPython(it.id);
    };
    bridge.onMessage(on as never);
    return () => bridge.removeListener(on as never);
  }, [plan, onPython]);
}

const langOf = (f: string) => languageForPath(f);

/** The builder chip: who, why, and a click to pick the other (a person's choice, saved on the stage). */
export function BuilderChip({ it, files, plan, editable }: { it: Item; files: readonly string[]; plan: Plan | null; editable: boolean }) {
  const who = stageBuilder(it, files, langOf, plan);
  const other = who.builder === "python" ? "claude-code" : "python";
  const Icon = who.builder === "python" ? Hammer : Bot;
  const title = `Built by ${builderWords(who.builder)}: ${who.chosen ? "chosen here" : who.why}.${editable ? ` Click to build it with ${builderWords(other)} instead.` : ""}`;
  const style: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0, background: "none", padding: "0 4px", borderRadius: 4,
    border: `1px ${who.chosen ? "solid" : "dashed"} var(--border-edge)`, color: "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)",
    cursor: editable ? "pointer" : "default",
  };
  const body = <><Icon size={16} strokeWidth={1.5} />{who.builder === "python" ? "Python builder" : "Claude Code"}</>;
  return editable
    ? <button type="button" data-roadmap-builder={it.id} data-builder={who.builder} data-chosen={who.chosen ? "true" : "false"} title={title} style={style}
      onClick={(e) => { e.stopPropagation(); bridge.postMessage({ type: "build-plan-item-builder", payload: { itemId: it.id, builder: other } } as never); }}>{body}</button>
    : <span data-roadmap-builder={it.id} data-builder={who.builder} data-chosen={who.chosen ? "true" : "false"} title={title} style={style}>{body}</span>;
}
