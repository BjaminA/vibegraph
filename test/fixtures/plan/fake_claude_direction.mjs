#!/usr/bin/env node
/**
 * Stub `claude -p --output-format json` for the Plan panel's "Suggest one from
 * the project's documents" (test/e2e/plan-suggest.spec.ts): to a DIRECTION
 * draft it answers one objective quoting the fixture's README and one
 * principle with a quote no document holds (the gate drops it). Any other
 * prompt gets an empty result.
 */
import { readFileSync } from "node:fs";
const dash = process.argv.indexOf("--");
const prompt = dash >= 0 ? process.argv[dash + 1] ?? "" : (() => { try { return readFileSync(0, "utf-8"); } catch { return ""; } })();
// a reasoning spawn must not be able to RUN anything (src/server/reasoning_tools.ts)
const denied = (process.argv[process.argv.indexOf("--disallowedTools") + 1] ?? "").split(",");
if (!process.argv.includes("--disallowedTools") || !denied.includes("Bash")) {
  process.stdout.write(JSON.stringify({ result: "STUB REFUSES: a reasoning spawn arrived able to run Bash", is_error: true }));
  process.exit(1);
}
const ops = [
  { op: "objective", text: "Operators see each pump's wear forecast within a minute of a reading", cite: "Operators see each pump's wear forecast within a minute of a reading." },
  { op: "add", section: "policies", item: { text: "forecasts are never edited by hand", why: "made up", cite: "No document anywhere says this sentence." } },
];
const text = prompt.includes("DIRECTION draft") ? "```json\n" + JSON.stringify(ops, null, 2) + "\n```" : "";
process.stdout.write(JSON.stringify({ result: text, is_error: false, session_id: "fake-direction" }));
process.exit(0);
