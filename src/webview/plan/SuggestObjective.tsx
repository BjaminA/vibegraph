// "Suggest one from the project's documents" (2026-10-26, from field use: a
// person planning a new app had to write the objective cold, while the draft
// that reads the project's own prose was reachable only from a terminal). One
// model call on the server (src/server/plan_direction_run.ts): the objective
// arrives as a "Proposed objective: …" question to adopt, with principles as
// proposals, each quoting its source. Progress is the app's task (gui_tasks),
// so it survives the panel closing.

import React from "react";
import { Sparkles } from "lucide-react";
import { bridge } from "../types";
import { useGuiTask } from "../tasks/guiTasks";

const small: React.CSSProperties = { fontSize: "var(--fs-11)", color: "var(--text-muted)", lineHeight: 1.5 };

export function SuggestObjective({ hasPlan }: { hasPlan: boolean }) {
  const task = useGuiTask("plan");
  const running = task?.state === "running";
  const step = running ? task?.steps.at(-1)?.text : null;
  return (
    <div data-plan-suggest style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div>
        <button className="vg-btn" data-plan-suggest-objective disabled={running}
          onClick={() => bridge.postMessage({ type: "plan-suggest-objective" } as never)}
          title="One model call: reads the README, CLAUDE.md, HANDOVER.md, docs/ and recent commit subjects, and proposes the objective and a few principles, each quoting its source">
          <Sparkles size={12} strokeWidth={1.5} /> {running ? "Suggesting…" : "Suggest one from the project's documents"}
        </button>
      </div>
      <span data-plan-suggest-step style={small}>
        {step ?? (hasPlan
          ? "One model call. The suggestion waits under the plan's questions for you to adopt."
          : "One model call. It starts the plan, and the suggestion waits for you to adopt.")}
      </span>
    </div>
  );
}
