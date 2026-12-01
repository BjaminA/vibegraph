// A RULE ABOUT WHERE CODE RUNS (2026-10-29, from a field review: an agreed
// "never reach for X from browser code" stayed prose, though `import-only`
// with `runsIn` could check it). A sentence that names one tool and says
// "never … from browser code" or "… only on the server" maps to: no file that
// runs in the browser imports it. A sentence a person already stated or
// agreed is read from where they left it (rule_sources.ts decidedSentences).

const BROWSER_SIDE = /\b(from|in|into|inside)\s+(the\s+)?(browser|client[- ]side|client)(\s+code)?\b|\bbrowser[- ](side|code)\b|\bclient[- ]side\s+code\b/i;
const SERVER_ONLY = /\bonly\s+(on|in)\s+(the\s+)?server\b|\bserver[- ]side\s+only\b|\bserver[- ]only\b/i;
const PROHIBITS = (markers: readonly string[]) => markers.some((m) => m === "never" || m === "forbidden" || m === "must not");
const RESTRICTS = (markers: readonly string[]) => markers.some((m) => m === "only" || m === "the one" || m === "must" || m === "never");

/** The `import-only` + `runsIn` check a sentence about one tool says, or null. */
export function placementCheck(text: string, tool: string, markers: readonly string[]): Record<string, unknown> | null {
  if ((BROWSER_SIDE.test(text) && PROHIBITS(markers)) || (SERVER_ONLY.test(text) && RESTRICTS(markers))) {
    return { rule: "import-only", tool, files: [], runsIn: "browser" };
  }
  return null;
}
