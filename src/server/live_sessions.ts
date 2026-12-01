// CLAUDE CODE SESSIONS AT WORK, read from the hook log (2026-10-27, the
// architecture map's building marks, src/webview/system/arch_building.ts). A
// session with VibeGraph's hooks installed logs every firing under the
// project's cache (scripts/cli/hook_log.mjs): a prompt starts a turn, each
// edit is a post-edit line with its file, and the stop hook ends the turn
// unless it blocked (then Claude goes on working). So a session in a terminal
// or an editor has a real start and end, as a run VibeGraph starts does.
//
// A session is WORKING when its last line is a prompt or an edit, or a stop
// that blocked, and that line is under QUIET_MS old (a session closed mid-turn
// writes no stop). Its files are those written since its turn began. Read
// from the log's tail; nothing is written, and no prompt or command is kept.

import * as fs from "node:fs";
import * as path from "node:path";
import { cacheDirFor } from "../../scripts/cache_dir.mjs";

export interface LiveSession { session: string; since: string; last: string; files: string[] }

/** a turn with no hook line for this long is taken as over */
export const QUIET_MS = 10 * 60_000;
const TAIL_BYTES = 256 * 1024;

type Line = { at?: string; session?: string | null; event?: string; outcome?: string; file?: string; vibegraph?: boolean };

/** The sessions working now, oldest turn first. */
export function liveSessions(entries: ReadonlyArray<Line>, now: number, quietMs = QUIET_MS): LiveSession[] {
  const bySession = new Map<string, Line[]>();
  for (const e of entries) {
    if (typeof e?.session !== "string" || !e.session) continue;
    if (!bySession.has(e.session)) bySession.set(e.session, []);
    bySession.get(e.session)!.push(e);
  }
  const out: LiveSession[] = [];
  for (const [session, es] of bySession) {
    const last = es[es.length - 1];
    const t = Date.parse(last.at ?? "");
    if (!Number.isFinite(t) || now - t > quietMs) continue;
    if (!(last.event === "prompt" || last.event === "post-edit" || (last.event === "stop" && last.outcome === "block"))) continue;
    let end = es.length - 1;
    while (end >= 0 && !(es[end].event === "stop" && es[end].outcome !== "block")) end--;
    const turn = es.slice(end + 1);
    const files = [...new Set(turn.filter((e) => e.event === "post-edit" && typeof e.file === "string" && !e.file.startsWith("(") && !e.vibegraph).map((e) => e.file!))].sort();
    out.push({ session, since: (turn.find((e) => e.event === "prompt") ?? turn[0]).at!, last: last.at!, files });
  }
  return out.sort((a, b) => a.since.localeCompare(b.since));
}

/** The log's last lines (a line cut by the tail is dropped). */
function readTail(file: string): Line[] {
  try {
    const size = fs.statSync(file).size;
    const from = Math.max(0, size - TAIL_BYTES);
    const fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(size - from);
    try { fs.readSync(fd, buf, 0, buf.length, from); } finally { fs.closeSync(fd); }
    const lines = buf.toString("utf-8").split("\n");
    if (from > 0) lines.shift();
    return lines.filter(Boolean).map((l) => { try { return JSON.parse(l) as Line; } catch { return null; } }).filter((x): x is Line => !!x);
  } catch { return []; }
}

/** Watch a project's hook log: `send` hears every change in who is working. */
export function watchLiveSessions(root: string, send: (payload: { sessions: LiveSession[] }) => void, everyMs = 2000): { current: () => { sessions: LiveSession[] }; stop: () => void } {
  const file = path.join(cacheDirFor(root), "hook-log.jsonl");
  let mtime = -1;
  let entries: Line[] = [];
  let sessions: LiveSession[] = [];
  let sent = "[]";
  const tick = () => {
    let m = 0;
    try { m = fs.statSync(file).mtimeMs; } catch { m = 0; }
    if (m !== mtime) { mtime = m; entries = m ? readTail(file) : []; }
    else if (!sessions.length) return; // nothing new, and nothing to time out
    sessions = liveSessions(entries, Date.now());
    const key = JSON.stringify(sessions);
    if (key !== sent) { sent = key; send({ sessions }); }
  };
  tick();
  const timer = setInterval(tick, everyMs);
  timer.unref?.();
  return { current: () => ({ sessions }), stop: () => clearInterval(timer) };
}
