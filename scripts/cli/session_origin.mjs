// Which agent session (Claude Code, Codex) a command runs under, read from the process tree
// (2026-11-13, PR #24: can the agent turn autonomous mode on by itself?). A
// command's own environment is the command's to edit, so it cannot say whether
// a session is above it. The process tree can: Claude Code starts each tool
// call's shell with its session variable set in that shell's environment as it
// was at exec time (/proc/<pid>/environ), which nothing run inside the shell
// can rewrite. Walking up from this process, the first ancestor ABOVE the
// processes that carry the variable is the session's own process, and its
// start time is when the session began.
//
// Linux only (/proc). Elsewhere it cannot tell, and says so (undefined); a
// caller that needs the answer refuses rather than guesses.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { HOSTS } from "./hosts/registry.mjs";

// 2026-12-21: each host's first mark is the one its session puts on a tool
// call's shell (CLAUDECODE=1, CODEX_THREAD_ID): the walk reads any of them, so
// a Codex session is found as a Claude Code one is. Only the first: a later
// mark may also stand in the agent's own process, and the walk would pass it.
const SESSION_MARKS = HOSTS.map((h) => h.marks[0]);

let tick = null;
function clkTck() {
  if (tick === null) {
    try { tick = Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf-8" }).trim()) || 100; } catch { tick = 100; }
  }
  return tick;
}

/** Whether a process environment (`NAME=value\0…`, /proc/<pid>/environ) holds a host's session mark. */
export function carries(text) {
  for (const entry of String(text).split("\0")) {
    const eq = entry.indexOf("=");
    if (eq < 1) continue;
    const name = entry.slice(0, eq), value = entry.slice(eq + 1);
    if (SESSION_MARKS.some(([n, counts]) => n === name && counts(value))) return true;
  }
  return false;
}

/** The real process table. Tests hand `sessionOrigin` their own. */
export const procTable = {
  /** ms since the epoch at boot, from uptime (centiseconds), not /proc/stat's whole-second btime */
  bootMs: () => Date.now() - Number(readFileSync("/proc/uptime", "utf-8").split(/\s+/)[0]) * 1000,
  ticksPerSecond: clkTck,
  stat(pid) {
    const s = readFileSync(`/proc/${pid}/stat`, "utf-8");
    const rest = s.slice(s.lastIndexOf(")") + 2).split(" ");
    return { ppid: Number(rest[1]), startTicks: Number(rest[19]) };
  },
  carriesSession(pid) {
    let text;
    try { text = readFileSync(`/proc/${pid}/environ`, "utf-8"); } catch { return false; }
    return carries(text);
  },
};

/** `{ pid, startMs }` of the Claude Code process this one runs under; null when
 *  no session is above it; undefined when this platform cannot tell (no /proc).
 *  The walk passes processes that do not carry the variable until it meets one
 *  that does (a command that dropped it from its own environment is still a
 *  child of the shell that had it), then stops at the first one above that run. */
export function sessionOrigin(from = process.pid, proc = procTable) {
  let boot;
  try { boot = proc.bootMs(); proc.stat(from); } catch { return undefined; }
  let pid = from, inRun = false;
  for (let i = 0; i < 64 && pid > 0; i++) {
    let st;
    try { st = proc.stat(pid); } catch { return null; }
    if (proc.carriesSession(pid)) inRun = true;
    else if (inRun) return { pid, startMs: boot + (st.startTicks / proc.ticksPerSecond()) * 1000 };
    if (pid === 1) break;
    pid = st.ppid;
  }
  return null;
}
