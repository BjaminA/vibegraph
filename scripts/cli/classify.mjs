// M-CMD.3 — `classify`: the ONE command in this package that spends tokens.
//
// Everything else here is derived or stated. This asks a model what the
// tools no table knows ARE — from the evidence the IR already holds about
// how the codebase uses them (src/server/stack_classify.ts) — and stores
// each answer as an AGENT-STATED `describe` policy in
// .vibegraph/constraints.json: labelled as a model's classification wherever
// the role shows, outranked by a human's statement, and ratified by a person
// setting `source` to "human". Nothing is written without --apply, and
// --dry-run spawns nothing at all.
//
// The spawn mirrors the server's reasoning spawns (server.ts _runReadmeLlm):
// `claude -p --output-format json`, no MCP servers, the raw write tools AND
// Bash denied structurally. VG_CLAUDE_BIN swaps the binary (tests drive a
// canned-reply stub; a `.mjs` path runs under this node).
//
// Air-gapped flow: --dossier-out writes the evidence + prompt as JSON;
// --from-dossier reads it back (no parse step, so no Python needed); and
// --reply <file> uses a saved model reply instead of spawning.
import { findClaude, isMissing, pinnedModel } from "../../src/server/find_claude.ts";
import { spawnSync } from "node:child_process";
import { classifyModelFailure, modelFailureText } from "../../src/shared/model_failure.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import {
  applyClassifications, buildClassifyPrompt, collectUnknownTools,
  formatDossierReport, formatReplyReport, parseClassifyResponse,
} from "../../src/server/stack_classify.ts";
import { cliPath } from "./winpath.mjs";
import { ownCallEnv } from "../../src/shared/own_call.ts";
import { inSessionAutonomous, IN_SESSION_ROUTE } from "../../src/server/autonomy.ts";
import { REASONING_DENIED_TOOLS } from "../../src/server/reasoning_tools.ts";
import { join } from "node:path";
import { loadModelRoutes } from "../../src/server/model_store.ts";
import { resolveTierRoute, routeLabel } from "../../src/shared/model_tiers.ts";
import { parseArgv } from "../../src/server/find_claude.ts";
import { locate } from "./paths.mjs";

/** A classifier (and the brief and architecture commands) reads, never runs:
 *  the same list every reasoning spawn uses (src/server/reasoning_tools.ts —
 *  file edits, Bash and the sub-agent tools). */
export const CLASSIFY_DENIED_TOOLS = REASONING_DENIED_TOOLS;
/** What a classifier may use without asking: it reads, nothing else. */
export const CLASSIFY_ALLOWED_TOOLS = ["Read", "Glob", "Grep"];

/** Which Claude runs: find_claude.ts, the one resolver every caller shares
 *  (VG_CLAUDE_BIN, the saved setting, PATH as the OS searches it, the
 *  install places). Never through a shell. */
export function classifierTarget(env = process.env, cwd = null) {
  const routed = cwd ? routedTarget(cwd) : null;
  if (routed) return routed;
  const f = findClaude(env);
  if (isMissing(f)) return { cmd: null, args: [], label: "claude", missing: `${f.error} ${ROUTE_HINT}` };
  const label = f.cmd === process.execPath ? (f.args[0] ?? "claude") : f.cmd;
  return { cmd: f.cmd, args: f.args, label, pinned: pinnedModel(f) };
}

const ROUTE_HINT = 'Another model can do this work: in .vibegraph/models.json set {"routes": {"thinking": {"provider": "openai", "model": "<model id>"}}} (the key is read from OPENAI_API_KEY), or "ollama" or "command".';

/** 2026-12-21: the project's own route for this work. Every draft a command
 *  spawns is the THINKING tier's (rules, groups, briefs, specs), and
 *  .vibegraph/models.json is where a project says who serves it: before, only
 *  the app read that file, so a command still needed Claude Code installed
 *  whatever the project had chosen. A Claude route (the default) is not
 *  answered here: which Claude runs stays find_claude.ts's answer, unchanged. */
function routedTarget(cwd) {
  const tiers = loadModelRoutes(cwd);
  const route = tiers ? resolveTierRoute("thinking", tiers) : null;
  if (!route || route.provider === "claude") return null;
  const label = routeLabel(route);
  if (route.provider === "command") {
    const parts = parseArgv(route.command);
    return { cmd: parts[0], args: parts.slice(1), label, routed: true };
  }
  const shim = (name) => join(locate().scriptsDir, name);
  if (route.provider === "ollama") return { cmd: process.execPath, args: [shim("vg_ollama_shim.mjs"), "--ollama-endpoint", route.endpoint, "--ollama-model", route.model], label, routed: true };
  return {
    cmd: process.execPath, label, routed: true,
    args: [shim("vg_openai_shim.mjs"), "--openai-endpoint", route.endpoint, "--openai-model", route.model, ...(route.api ? ["--openai-api", route.api] : [])],
  };
}

/** One reasoning spawn. Returns the model's reply TEXT, or the failure. */
const STDIN_ABOVE = 24 * 1024;

export function spawnClassifier({ prompt, model, cwd, timeoutMs = 10 * 60 * 1000, env = process.env }) {
  // 2026-11-11 (h014): an agent in autonomous mode answers its own prompt (autonomy.ts)
  if (inSessionAutonomous(cwd, env)) return { ok: false, error: IN_SESSION_ROUTE, label: "claude", inSession: true };
  const target = classifierTarget(env, cwd);
  if (!target.cmd) return { ok: false, error: target.missing, label: "claude" };
  const args = [
    ...target.args,
    "-p", "--output-format", "json", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
    // 2026-10-07 — no permission bypass: the task reads its prompt, so it is
    // allowed read-only tools and the user's own policy still applies
    "--allowedTools", CLASSIFY_ALLOWED_TOOLS.join(","),
    "--disallowedTools", CLASSIFY_DENIED_TOOLS.join(","),
    // `--model` names a Claude model: a routed service is sent the route's own
    ...(model && !target.routed ? ["--model", model] : []),
    // 2026-10-08 — a long prompt (a brief's facts run past 100 KB) goes on
    // stdin: Linux caps ONE argument at 128 KB, Windows a whole command line
    // at 32 K; `claude -p` reads its prompt from stdin when none is given
    ...(prompt.length > STDIN_ABOVE ? [] : ["--", prompt]),
  ];
  // 2026-10-30: one of VibeGraph's own sessions: the project's hooks stand aside (src/shared/own_call.ts)
  const r = spawnSync(target.cmd, args, { cwd, encoding: "utf-8", timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: ownCallEnv(env), shell: false, ...(prompt.length > STDIN_ABOVE ? { input: prompt } : {}) });
  // RC6 — every failure through the one table: its kind and what fixes it (src/shared/model_failure.ts)
  const fail = (detail) => { const failure = classifyModelFailure(detail, { cmd: target.cmd }); return { ok: false, error: modelFailureText(failure), failure, label: target.label }; };
  if (r.error) return fail(`could not spawn ${target.label}: ${r.error.message}`);
  let parsed = null;
  try { parsed = JSON.parse(r.stdout); } catch { parsed = null; }
  if (r.status !== 0 || parsed?.is_error) {
    const said = parsed?.is_error && typeof parsed.result === "string" ? parsed.result.trim() : (r.stderr || r.stdout || "").trim().slice(0, 400);
    return fail(`${target.label} exited ${r.status}${said ? `: ${said}` : ""}`);
  }
  const text = typeof parsed?.result === "string" ? parsed.result : typeof parsed?.result === "object" && parsed?.result ? JSON.stringify(parsed.result) : "";
  if (!text) return fail(`${target.label} returned no result text`);
  // a routed draft is recorded by its route (`openai:<model>`), so the service is never lost from the record
  const modelLabel = target.routed ? target.label : model ?? (target.pinned ?? (typeof parsed?.model === "string" ? parsed.model : target.label));
  return { ok: true, text, label: target.label, model: modelLabel };
}


/**
 * @returns {{ dossiers, prompt, spawned: boolean, reply?, parsed?, applied?, exitCode: number, messages: string[] }}
 */
export function runClassify({
  root, envelope, pipeline, dryRun = false, apply = false, model, fromDossier, dossierOut, replyFile,
  log = () => {}, env = process.env,
}) {
  const absRoot = resolve(cliPath(root));
  const messages = [];
  let dossiers;
  let prompt;
  if (fromDossier) {
    const saved = JSON.parse(readFileSync(resolve(fromDossier), "utf-8"));
    dossiers = saved.dossiers ?? [];
    prompt = saved.prompt ?? buildClassifyPrompt(dossiers, { project: saved.project });
    log(`read ${dossiers.length} dossier(s) from ${fromDossier}`);
  } else {
    const { envelope: envl, parseErrors } = loadEnvelope(absRoot, envelope, pipeline ?? {});
    const stack = buildStackIndex(envl, absRoot);
    dossiers = collectUnknownTools(envl, stack, { root: absRoot });
    prompt = buildClassifyPrompt(dossiers, { project: absRoot.split(/[\\/]/).pop() });
    if (Object.keys(parseErrors).length) messages.push(`parse errors (those files carry no IR): ${Object.keys(parseErrors).join(", ")}`);
  }
  if (dossierOut) {
    writeFileSync(resolve(dossierOut), JSON.stringify({ project: absRoot, dossiers, prompt }, null, 2) + "\n");
    messages.push(`wrote the evidence and the prompt to ${dossierOut}`);
  }
  if (!dossiers.length) return { dossiers, prompt, spawned: false, exitCode: 0, messages };
  if (dryRun) return { dossiers, prompt, spawned: false, exitCode: 0, messages };

  let reply;
  let modelLabel = model ?? "claude";
  if (replyFile) {
    reply = readFileSync(resolve(replyFile), "utf-8");
    modelLabel = model ?? `saved reply ${replyFile}`;
  } else {
    const r = spawnClassifier({ prompt, model, cwd: absRoot, env });
    if (!r.ok) return { dossiers, prompt, spawned: true, exitCode: 3, messages: [...messages, r.error] };
    reply = r.text;
    modelLabel = r.model;
  }
  const parsed = parseClassifyResponse(reply, dossiers);
  const applied = apply && parsed.accepted.length ? applyClassifications(absRoot, parsed.accepted, dossiers, { model: modelLabel }) : null;
  if (apply && applied?.added.length) messages.push(`next: re-run export so the spec, the contracts and every routed prompt carry the new roles`);
  if (!apply && parsed.accepted.length) messages.push(`nothing written (no --apply); ${parsed.accepted.length} classification(s) shown above would be stored agent-stated`);
  return { dossiers, prompt, spawned: !replyFile, reply, parsed, applied, exitCode: parsed.error ? 3 : 0, messages };
}

export function formatClassifyReport(r, { showPrompt = false } = {}) {
  let out = formatDossierReport(r.dossiers);
  if (showPrompt) out += "\n--- prompt the model receives ---\n" + r.prompt + "\n--- end prompt ---\n";
  if (r.parsed) out += "\n" + formatReplyReport(r.parsed, r.applied ?? null);
  return out;
}
