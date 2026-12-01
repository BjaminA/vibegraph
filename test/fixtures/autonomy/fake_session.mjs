// A stand-in for a Claude Code session, for the autonomous-mode tests: like
// Claude Code, this process does not carry the session variable itself and
// starts its child with it set. The child's session origin
// (scripts/cli/session_origin.mjs) is then this process, started when the test
// spawned it. Usage: node fake_session.mjs <program> [args…]
import { spawnSync } from "node:child_process";

const [program, ...args] = process.argv.slice(2);
const r = spawnSync(program, args, { stdio: "inherit", env: { ...process.env, CLAUDECODE: "1" } });
process.exit(r.status ?? 1);
