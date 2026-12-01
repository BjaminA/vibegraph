// THE DOOR A PERSON'S DECISION CAME THROUGH (2026-10-26, /vibegraph-control).
// A decision record already says who decided; it now also says where: the
// VibeGraph pane beside a Claude Code chat (a press only the person can make),
// the viewer in the browser, or a terminal. Webview-safe, no imports.

// 2026-11-11: "autonomous" is no person's door. With the project's autonomous
// mode on (.vibegraph/autonomous.json, src/server/autonomy.ts) the agent decides,
// and its decision is recorded through this door, who "agent", never a person.
export type DecisionDoor = "pane" | "viewer" | "terminal" | "autonomous";

export const DECISION_DOORS: readonly DecisionDoor[] = ["pane", "viewer", "terminal", "autonomous"];

export const DOOR_WORDS: Record<DecisionDoor, string> = {
  pane: "through the VibeGraph pane in Claude Code",
  viewer: "in the VibeGraph viewer",
  terminal: "in a terminal",
  autonomous: "by the agent in autonomous mode, no person",
};

export const isDecisionDoor = (x: unknown): x is DecisionDoor => typeof x === "string" && (DECISION_DOORS as readonly string[]).includes(x);

/** What a record says of a person's decision: `{ who, via }`, each only when known. */
export function byPerson(who?: string, via?: DecisionDoor): { who?: string; via?: DecisionDoor } {
  return { ...(who ? { who } : {}), ...(via ? { via } : {}) };
}
