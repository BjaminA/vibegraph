// The viewer processes serving a project, found by their command line
// (2026-12-07, a field report: after an upgrade `view --stop` said "it was not
// running" and removed the record while the old viewer still held its port,
// so the next `--ensure` started a second one). The record is one way to find
// a viewer; the process is the other: every viewer runs as
// `node …/server.js <project>`. Linux only (/proc); elsewhere nothing is found
// and `--stop` reads the record alone, as before.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { realOf } from "./viewer_record.mjs";

const cmdline = (pid) => { try { return readFileSync(`/proc/${pid}/cmdline`, "utf-8").split("\0").filter(Boolean); } catch { return null; } };
const ppidOf = (pid) => {
  try { const stat = readFileSync(`/proc/${pid}/stat`, "utf-8"); return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]); } catch { return null; }
};

/** Is `argv` a viewer server serving `abs`? */
export function servesProject(argv, abs) {
  if (!argv || argv.length < 3) return false;
  const i = argv.findIndex((a) => /(^|[\\/])server\.js$/.test(a));
  return i > 0 && argv[i + 1] !== undefined && realOf(argv[i + 1]) === realOf(abs);
}

/** Is `pid` a viewer server for `abs`? null where the platform cannot say. */
export function isViewerProcess(pid, abs) {
  if (!existsSync("/proc/self/cmdline") || !pid) return null;
  return servesProject(cmdline(pid), abs);
}

/** Every viewer process serving `abs`, each with whether a terminal still owns
 *  it: its parent is a `view` command or runVis.sh (a viewer `--ensure`
 *  started outlives the command that started it, so it has neither). */
export function viewerProcesses(abs) {
  if (!existsSync("/proc/self/cmdline")) return [];
  const out = [];
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d) || Number(d) === process.pid) continue;
    const argv = cmdline(d);
    if (!servesProject(argv, abs)) continue;
    const ppid = ppidOf(d);
    const parent = ppid ? (cmdline(ppid) ?? []).join(" ") : "";
    const terminal = /runVis\.sh/.test(parent) || (/(cli\.mjs|main\.mjs|vibegraph|vgk)\b/.test(parent) && /\bview\b/.test(parent) && !/--ensure\b/.test(parent));
    out.push({ pid: Number(d), ppid, terminal });
  }
  return out;
}
