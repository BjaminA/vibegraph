#!/usr/bin/env node
/**
 * Stub `claude -p` for "Ask Claude to rewrite" (test/e2e/rule-rewrite.spec.ts).
 * The first rewrite and a revision answer differently, so the test can tell
 * that a revision was shown the last attempt. Guidance holding "FAIL" gets a
 * reply with no rule in it. Automated tests never spawn the real `claude`.
 */
import { readFileSync } from "node:fs";
const dash = process.argv.indexOf("--");
const prompt = dash >= 0 ? process.argv[dash + 1] ?? "" : (() => { try { return readFileSync(0, "utf-8"); } catch { return ""; } })();
let result = "";
if (prompt.includes("You are REWRITING one stated rule")) {
  await new Promise((r) => setTimeout(r, 1500));
  const revised = prompt.includes("THE LAST REWRITE");
  result = /WHAT THE PERSON SAYS: .*FAIL/.test(prompt) ? "I cannot." : JSON.stringify({
    text: revised ? "Second attempt at the rule." : "First attempt at the rule.", why: "the person said so", summary: revised ? "Named the module." : "Made it shorter.",
  });
}
process.stdout.write(JSON.stringify({ type: "result", result, is_error: false }) + "\n");
