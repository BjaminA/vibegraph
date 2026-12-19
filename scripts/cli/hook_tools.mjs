// Hooks you can see working (2026-10-01, item 6 of the hooks-feedback brief:
// "Claude Code may run on Windows against a WSL path, and then they never
// fire" — and nothing said so).
//
//   recordFired / readFired   every hook run leaves a one-line record (per
//                             project, under ~/.cache, never in the project):
//                             which event fired last and when.
//   hookRunPayload            `hook run <event> --file <path>`: the stdin JSON
//                             Claude Code would send, built for you — so an
//                             agent or a person can fire a hook by hand
//                             without hand-rolling the payload.
//   doctorReport              `doctor`: are the hooks installed, can their
//                             command run from THIS side (a Linux path from a
//                             Windows host, or the reverse), and have they
//                             fired since they were installed?
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cacheDirFor } from "../envelope_cache.mjs";
import { HOOK_MARKER } from "./init.mjs";
import { wslMarkAdvice } from "./actor.mjs";
import { lastFires, nextFire } from "../../src/shared/hook_fires.ts";
import { DEFAULT_HOST, HOSTS, fireKey, hostPath } from "./hosts/registry.mjs";

const firedPath = (absRoot) => join(cacheDirFor(absRoot), "hooks-fired.json");

export function recordFired(absRoot, event, sessionId, now = new Date(), entry = process.env.CLAUDE_CODE_ENTRYPOINT, host = DEFAULT_HOST) {
  try {
    const p = firedPath(absRoot);
    const cur = readFired(absRoot);
    // which kind of session fired: a person's, or a headless one (hook_fires.ts)
    const key = fireKey(host, event); // another host's fires are kept apart (hosts/registry.mjs)
    cur[key] = nextFire(cur[key], now.toISOString(), sessionId, entry);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, JSON.stringify(cur));
  } catch { /* a record that cannot be written must never break the hook */ }
}

export function readFired(absRoot) {
  try { return JSON.parse(readFileSync(firedPath(absRoot), "utf-8")); } catch { return {}; }
}

/** The JSON Claude Code would pipe to a hook for this event. */
export function hookRunPayload(event, { absRoot, file, prompt, tool, command, session } = {}) {
  const base = { session_id: session ?? "manual", cwd: absRoot, hook_event_name: { "session-start": "SessionStart", prompt: "UserPromptSubmit", "post-edit": "PostToolUse", stop: "Stop" }[event] };
  if (event === "prompt") return { ...base, prompt: prompt ?? "" };
  if (event === "post-edit") {
    return tool === "Bash" || (!file && command)
      ? { ...base, tool_name: "Bash", tool_input: { command: command ?? "" } }
      : { ...base, tool_name: tool ?? "Edit", tool_input: { file_path: file } };
  }
  if (event === "session-start") return { ...base, source: "startup" };
  return base;
}

/** Can this side run the command? A wsl.exe command needs a Windows host (or
 *  interop); a /linux/path command needs a POSIX host whose path exists. */
function runnableHere(command, platform = process.platform) {
  if (/^wsl\.exe\b/.test(command)) return platform === "win32" || existsSync("/proc/sys/fs/binfmt_misc/WSLInterop") || existsSync("/proc/sys/fs/binfmt_misc/WSLInterop-late") ? null : "a wsl.exe command, but this machine has no WSL interop";
  // The program: the first word after any VAR=value assignments, unquoted.
  const prog = command.replace(/^(\s*[A-Za-z_][A-Za-z0-9_]*=("[^"]*"|'[^']*'|\S*)\s+)*/, "").match(/^\s*("[^"]*"|'[^']*'|\S+)/)?.[1]?.replace(/^["']|["']$/g, "");
  const first = prog && /^(\/|[A-Za-z]:\\)/.test(prog) ? prog : null;
  if (platform === "win32" && first?.startsWith("/")) return `a Linux path (${first}) that Windows cannot run — reinstall with \`vibegraph-knowledge hook install --target wsl\` from the WSL shell`;
  if (first && first.startsWith("/") && !existsSync(first.replace(/^\/\//, "/"))) return `${first} does not exist here`;
  return null;
}

/** What `doctor` says about the hooks, for every host that has a hook file
 *  here (hosts/registry.mjs). lines: [level, text]. */
export function doctorReport(absRoot, opts = {}) {
  const installed = HOSTS.filter((h) => existsSync(hostPath(absRoot, h.hooks.file)));
  if (!installed.length) return { lines: [["info", "no hooks installed (.claude/settings.local.json is absent) — `vibegraph-knowledge init --hooks`"]], ok: true };
  const lines = [];
  let ok = true, any = false;
  for (const host of installed) {
    const r = hostReport(absRoot, host, opts, installed.length > 1 || host !== DEFAULT_HOST);
    lines.push(...r.lines);
    ok &&= r.ok;
    any ||= r.has;
  }
  const mark = any ? wslMarkAdvice() : null;
  if (mark) lines.push(["info", mark]);
  return { lines, ok };
}

/** One host's hooks: installed, runnable from this side, fired since installed. */
function hostReport(absRoot, host, { platform = process.platform, now = Date.now() } = {}, labelled = false) {
  const lines = [];
  const first = host === DEFAULT_HOST;
  const tag = labelled ? `${host.label}: ` : "";
  const name = host.hooks.file.join("/");
  const said = first ? "" : ` --host ${host.id}`;
  const settings = hostPath(absRoot, host.hooks.file);
  let hooks = {};
  try { hooks = JSON.parse(readFileSync(settings, "utf-8")).hooks ?? {}; } catch (e) { return { lines: [["error", `${name} is not JSON: ${e.message}`]], ok: false, has: false }; }
  const ours = Object.entries(hooks).flatMap(([event, arr]) => (arr ?? []).flatMap((m) => (m.hooks ?? []).filter((h) => String(h.command ?? "").includes(HOOK_MARKER)).map((h) => ({ event, command: h.command }))));
  if (!ours.length) return { lines: [["info", `${host.hooks.file.at(-1)} has no VibeGraph hooks — \`vibegraph-knowledge init --hooks${said}\``]], ok: true, has: false };
  let ok = true;
  lines.push(["ok", `${tag}${ours.length} VibeGraph hook(s) installed: ${[...new Set(ours.map((h) => h.event))].join(", ")}`]);
  for (const h of ours) {
    const why = runnableHere(h.command, platform);
    if (why) { ok = false; lines.push(["warn", `${tag}${h.event}: ${why}`]); }
  }
  // 2026-10-07 (field report) — the node and CLI a hook names by absolute
  // path: an `nvm` upgrade removes both, and every hook then fails silently
  for (const why of new Set(ours.flatMap((h) => missingPaths(h.command, platform)))) { ok = false; lines.push(["warn", `${tag}${why}`]); }
  const installed = statSync(settings).mtimeMs;
  // this host's fires: the first host's are the bare event names, another's carry its id (fireKey)
  const fired = Object.fromEntries(Object.entries(readFired(absRoot)).filter(([k]) => (first ? !k.includes(":") : k.startsWith(`${host.id}:`))));
  const last = Object.entries(fired).map(([event, r]) => ({ event: event.split(":").at(-1), at: Date.parse(r.at) })).filter((r) => r.at >= installed).sort((a, b) => b.at - a.at);
  if (!last.length) {
    ok = false;
    lines.push(["warn", first
      ? `${tag}the hooks have NOT fired since they were installed (${new Date(installed).toISOString()}). They apply from the next Claude Code session, or sooner when Claude Code reloads its settings; if a session has run since, its hooks never reached this project — a Windows-side Claude against a \\\\wsl.localhost path needs \`hook install --target wsl\`, and \`hook run prompt --prompt "…"\` fires one by hand to test.`
      : `${tag}the hooks have NOT fired since they were installed (${new Date(installed).toISOString()}). ${host.hooks.applies}. \`hook run prompt${said} --prompt "…"\` fires one by hand to test.`]);
  } else {
    const ago = (at) => { const m = Math.round((now - at) / 60000); return m < 1 ? "under a minute ago" : m < 120 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
    lines.push(["ok", `${tag}last fired: ${last.map((l) => `${l.event} ${ago(l.at)}`).join(", ")}`]);
    if (first && !lastFires(fired, installed).editor) lines.push(["info", "every fire since they were installed came from a headless session (claude -p or an SDK, CLAUDE_CODE_ENTRYPOINT sdk-…), none yet from a session in the editor or a terminal"]);
  }
  return { lines, ok, has: true };
}

/** Absolute node / CLI paths in a hook command that no longer exist here. */
export function missingPaths(command, platform = process.platform) {
  const out = [];
  const distro = /\bwsl\.exe\s+-d\s+(\S+)/.exec(command)?.[1]?.replace(/^'|'$/g, "");
  // every absolute path before ` hook ` — the pinned python, node and the CLI
  const head = command.split(/\s'?hook'?\s/)[0];
  for (const m of head.matchAll(/(?:^|[\s="'])(\/{1,2}[^\s'"=]+)/g)) {
    const posix = m[1].replace(/^\/\//, "/");
    const here = platform === "win32" ? (distro ? `\\\\wsl.localhost\\${distro}${posix.split("/").join("\\")}` : null) : posix;
    if (here && !existsSync(here)) {
      out.push(`${posix} no longer exists, so every hook fails before it starts${/\/\.nvm\/versions\//.test(posix) ? " (an nvm upgrade removes the old Node and the packages installed under it)" : ""} — re-run \`vibegraph-knowledge hook install${distro ? " --target wsl" : ""}\` with the Node you use now`);
    }
  }
  return out;
}
