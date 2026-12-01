// CLAUDE CODE SESSIONS AT WORK, from the hook log (2026-10-27,
// src/server/live_sessions.ts): a prompt starts a turn, edits are logged with
// their files, a stop ends it unless it blocked; a turn with no line for ten
// minutes is over. The map's building marks take a session once it has
// written a file this turn (arch_building.ts buildingNow).
//
//   npm run test:live-sessions
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveSessions, watchLiveSessions, QUIET_MS } from "../src/server/live_sessions.ts";
import { buildingNow } from "../src/webview/system/arch_building.ts";
import { cacheDirFor } from "../scripts/cache_dir.mjs";

const T0 = Date.parse("2026-10-27T12:00:00.000Z");
const at = (s) => new Date(T0 + s * 1000).toISOString();
const line = (session, event, s, extra = {}) => ({ at: at(s), session, event, ...extra });

test("working from a prompt until a stop that lets the turn end; the turn's files only", () => {
  const log = [
    line("a", "session-start", 0),
    line("a", "prompt", 1), line("a", "post-edit", 2, { file: "api/old.py" }), line("a", "stop", 3, { outcome: "silent" }),
    line("a", "prompt", 10), line("a", "post-edit", 11, { tool: "Write", file: "web/page.tsx" }), line("a", "post-edit", 12, { tool: "Bash", program: "npm" }),
    line("a", "post-edit", 13, { file: ".vibegraph/plan.json", vibegraph: true }), line("a", "post-edit", 14, { file: "(outside the project)" }),
  ];
  assert.deepEqual(liveSessions(log, T0 + 20_000), [{ session: "a", since: at(10), last: at(14), files: ["web/page.tsx"] }]);
  assert.deepEqual(liveSessions([...log, line("a", "stop", 15, { outcome: "silent" })], T0 + 20_000), [], "the stop ended the turn");
  assert.equal(liveSessions([...log, line("a", "stop", 15, { outcome: "block" })], T0 + 20_000).length, 1, "a blocking stop sends Claude back to work");
  assert.deepEqual(liveSessions(log, T0 + 14_000 + QUIET_MS + 1), [], "a turn with no line for ten minutes is over");
  assert.deepEqual(liveSessions([line("b", "session-start", 0)], T0 + 1000), [], "a session that has not been asked anything is not working");
  assert.deepEqual(liveSessions([{ at: at(1), session: null, event: "prompt" }], T0 + 2000), [], "a line with no session is nobody's");
});

test("the building marks take a session once it has written a file this turn", () => {
  assert.deepEqual(buildingNow(null, null, [{ session: "a", files: [] }]), [], "a question is not a build");
  assert.deepEqual(buildingNow(null, null, [{ session: "a", files: ["web/page.tsx"] }]), [{ by: "a Claude Code session, through its hooks", ids: [], files: ["web/page.tsx"] }]);
});

test("the watcher reads the project's hook log and says each change once", async () => {
  const base = mkdtempSync(join(tmpdir(), "vg-live-"));
  const prev = process.env.VG_CACHE_DIR;
  process.env.VG_CACHE_DIR = join(base, "cache");
  const root = join(base, "proj");
  try {
    const heard = [];
    const w = watchLiveSessions(root, (p) => heard.push(p.sessions.map((s) => [s.session, s.files])), 50);
    const file = join(cacheDirFor(root), "hook-log.jsonl");
    const now = Date.now();
    const write = (e) => appendFileSync(file, JSON.stringify(e) + "\n");
    mkdirSync(cacheDirFor(root), { recursive: true });
    write({ at: new Date(now).toISOString(), session: "t1", event: "prompt" });
    write({ at: new Date(now + 1).toISOString(), session: "t1", event: "post-edit", file: "web/page.tsx" });
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(w.current().sessions.map((s) => s.files), [["web/page.tsx"]]);
    write({ at: new Date(now + 2).toISOString(), session: "t1", event: "stop", outcome: "silent" });
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(w.current().sessions, []);
    assert.deepEqual(heard, [[["t1", ["web/page.tsx"]]], []], "each change once, never a repeat");
    w.stop();
  } finally {
    if (prev === undefined) delete process.env.VG_CACHE_DIR; else process.env.VG_CACHE_DIR = prev;
    rmSync(base, { recursive: true, force: true });
  }
});
