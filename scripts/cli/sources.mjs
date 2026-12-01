// `sources …` (2026-10-27, Ben: "vibegraph should ask the user whether the
// readme is trustable"): the documents VibeGraph reads by itself, and whether
// drafts may quote each one (src/server/doc_trust.ts). Zero tokens. Trusting or
// distrusting is a person's step (refused when Claude Code runs it, actor.mjs).
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { projectDocuments, decideDocTrust } from "../../src/server/doc_trust.ts";
import { decider } from "./autonomous.mjs";
import { cliPath } from "./winpath.mjs";

export const SOURCES_USAGE = "sources [list] [--json] | trust <file…|--all|--tracked> | distrust <file…> [--root <dir>]";

// 2026-11-03 (M-DECLARED.2, a field review: the rules lived in 54 committed
// documents and 29 generated reports sat beside them): the documents git
// carries, the one question a person can answer in one step
function trackedDocs(root) {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "-z", "--", "*.md", "*.mdx", "*.txt", "*.rst"], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
    return new Set(out.split("\0").filter(Boolean));
  } catch { return null; }
}

/** The documents `trust --tracked` would trust (those VibeGraph reads that git
 *  carries and no one has trusted yet), and how many it leaves as they were;
 *  null outside a git repository. */
export function trackedToTrust(root) {
  const tracked = trackedDocs(root);
  if (!tracked) return null;
  const docs = projectDocuments(root);
  return { take: docs.filter((d) => tracked.has(d.rel) && d.state !== "trusted").map((d) => d.rel), left: docs.filter((d) => !tracked.has(d.rel)).length };
}

const WORDS = { trusted: "trusted", distrusted: "not trusted", changed: "CHANGED since confirmed", unasked: "not asked yet" };

export function runSources(args) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" }, json: { type: "boolean" }, all: { type: "boolean" }, tracked: { type: "boolean" } } }); } catch (e) { return { exitCode: 2, text: `${e.message}\nusage: vibegraph-knowledge ${SOURCES_USAGE}\n` }; }
  const [sub = "list", ...files] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  if (sub === "list") {
    const docs = projectDocuments(root);
    if (parsed.values.json) return done(JSON.stringify(docs, null, 2));
    if (!docs.length) return done("no project documents (README, CLAUDE.md, HANDOVER.md, docs/)");
    const waiting = docs.filter((d) => d.state === "unasked" || d.state === "changed").length;
    return done([
      `Documents VibeGraph reads by itself, and whether drafts may quote them (.vibegraph/document-trust.json):`,
      ...docs.map((d) => `  ${WORDS[d.state].padEnd(24)} ${d.rel}${d.head ? `  "${d.head}"` : ""}`),
      "",
      waiting ? `${waiting} wait for you: \`vibegraph-knowledge sources trust <file>…\` (or --all), \`sources distrust <file>…\`. Until then drafts leave them out.` : "Every document has an answer.",
    ].join("\n"));
  }
  if (sub === "trust" && parsed.values.tracked) {
    const t = trackedToTrust(root);
    if (!t) return done("refused: --tracked needs a git repository (git ls-files did not answer)", 1);
    const { take, left } = t;
    if (!take.length) return done(`every committed document VibeGraph reads is already trusted${left ? `; ${left} uncommitted one(s) left as they were` : ""}`);
    const r = decideDocTrust(root, take, true, decider(root));
    return done(r.ok ? `${take.length} committed document(s) ${r.detail}${left ? `\n${left} uncommitted document(s) left as they were (\`sources trust <file>\` takes one)` : ""}` : `refused: ${r.detail}`, r.ok ? 0 : 1);
  }
  if (sub === "trust" || sub === "distrust") {
    if (!files.length && !parsed.values.all) return done(`name the documents, or --all: vibegraph-knowledge sources ${sub} README.md`, 2);
    const r = decideDocTrust(root, parsed.values.all ? "all" : files, sub === "trust", decider(root));
    return done(r.ok ? r.detail : `refused: ${r.detail}`, r.ok ? 0 : 1);
  }
  return done(`usage: vibegraph-knowledge ${SOURCES_USAGE}`, 2);
}
