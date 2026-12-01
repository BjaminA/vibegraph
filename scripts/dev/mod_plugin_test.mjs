// `npm run test:mod`: the VibeGraph pane under Claude Code's own plugin tools.
// Installs a copy of the mod into a temporary folder with an install.ts naming
// a fake CLI (read `vgk`, decide `vgk-decide`, project `/p`) and its test file
// kept, then runs `claude plugin validate` and `claude plugin test` on it.
// Claude Code must be findable (find_claude.ts, the one resolver); without it
// the run says so and passes nothing.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findClaude, isMissing } from "../../src/server/find_claude.ts";

const SRC = "scripts/cli/claude-mod/vibegraph-control";
const tmp = mkdtempSync(join(tmpdir(), "vg-modtest-"));
const dir = join(tmp, "vibegraph-control");
cpSync(SRC, dir, { recursive: true, filter: (s) => !/[\\/]\.claude-plugin[\\/]types([\\/]|$)/.test(s) });
const fake = { version: "test", root: "/p", read: ["vgk"], decide: ["vgk-decide"], env: {}, decideEnv: { VG_DECISION_VIA: "pane" }, cwd: "/p" };
const it = join(dir, "hooks", "install.ts");
writeFileSync(it, readFileSync(it, "utf-8").replace(/^export const INSTALL: Install = .*$/m, `export const INSTALL: Install = ${JSON.stringify(fake)}`));

function claude(args) {
  const found = findClaude();
  if (isMissing(found)) return null;
  // a Windows Claude Code reached from WSL is given the folder as a Windows path
  const windowsSide = process.platform !== "win32" && found.cmd.startsWith("/mnt/");
  const win = windowsSide ? spawnSync("wslpath", ["-w", dir], { encoding: "utf-8" }).stdout?.trim() : null;
  if (windowsSide && !win) return null;
  const r = spawnSync(found.cmd, [...found.args, ...args.map((a) => (a === dir && win ? win : a))], { encoding: "utf-8" });
  return r.error ? null : r;
}

let code = 0;
for (const step of [["plugin", "validate", dir], ["plugin", "test", dir]]) {
  const r = claude(step);
  if (!r) { process.stdout.write("Claude Code was not found: the pane's plugin tests were not run\n"); break; }
  process.stdout.write(`$ claude ${step.slice(0, 2).join(" ")}\n${r.stdout}${r.stderr}\n`);
  if (r.status !== 0) { code = 1; break; }
}
rmSync(tmp, { recursive: true, force: true });
process.exit(code);
