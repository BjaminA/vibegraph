// A CRONTAB, READ LINE BY LINE (2026-11-03, M-DECLARED.4). A field review on a
// Python research platform: its processes were 12 lines in the user's crontab,
// a file outside the repository, and VibeGraph grouped "processes" by how a
// file starts. Each line becomes a job: when it runs, and what it runs, with the
// wrappers a cron line uses taken apart:
//
//   0 2 * * 1-5  cd /srv/app && flock -n /tmp/x.lock env OMP_NUM_THREADS=1 \
//                nice -n 10 ./venv/bin/python jobs/nightly.py --dry-run >> logs/n.log 2>&1
//   → schedule "0 2 * * 1-5", cd /srv/app, lock /tmp/x.lock, env [OMP_NUM_THREADS],
//     nice 10, interpreter python, script jobs/nightly.py, args [--dry-run], log logs/n.log
//
// A VALUE is never kept: an environment assignment keeps its NAME (a crontab
// often carries a key), except PYTHONPATH, which is a list of folders the
// import resolver needs; the command text carries `NAME=…`.

export interface CronJob {
  /** the five fields, or `@daily` and the like */
  schedule: string;
  /** where it was read: `crontab:<n>`, `/etc/cron.d/<file>:<n>` */
  source: string;
  user?: string;
  /** the command with every value but PYTHONPATH's replaced by … */
  command: string;
  cd?: string;
  lock?: string;
  env: string[];
  pythonpath?: string[];
  nice?: number;
  interpreter?: string;
  /** the script a line runs, as it spells it */
  script?: string;
  /** `python -m pkg.mod` */
  module?: string;
  args: string[];
  /** where its output goes (`>> logs/x.log`) */
  log?: string;
}

const MACRO = /^@(reboot|yearly|annually|monthly|weekly|daily|midnight|hourly)$/;
const FIELD = /^[\d*,/\-A-Za-z?LW#]+$/;
const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
const PYTHON = /(^|\/)python[\d.]*$/;
const SHELLS = /(^|\/)(ba|z|da)?sh$/;
const NODE = /(^|\/)(node|tsx|ts-node|bun|deno)$/;

/** Shell words, quotes kept off; enough for a cron line (no expansion). */
function words(s: string): string[] {
  const out: string[] = [];
  let cur = "", quote = "", had = false;
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = ""; else cur += ch; continue; }
    if (ch === "'" || ch === '"') { quote = ch; had = true; continue; }
    if (/\s/.test(ch)) { if (cur || had) out.push(cur); cur = ""; had = false; continue; }
    cur += ch;
  }
  if (cur || had) out.push(cur);
  return out;
}

const strip = (name: string, value: string) => (name === "PYTHONPATH" ? `${name}=${value}` : `${name}=…`);

/** One crontab's jobs. `system` reads a /etc/cron.d file (a user field). */
export function parseCrontab(text: string, source = "crontab", opts: { system?: boolean } = {}): { jobs: CronJob[]; env: string[]; pythonpath?: string[] } {
  const jobs: CronJob[] = [];
  const env: string[] = [];
  let pythonpath: string[] | undefined;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    // a crontab-wide variable (`NAME=value`: a schedule field never has `=`):
    // its name; PYTHONPATH's folders
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line)) {
      const [, name, value] = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)!;
      env.push(name);
      if (name === "PYTHONPATH") pythonpath = value.replace(/^["']|["']$/g, "").split(":").filter(Boolean);
      return;
    }
    const parts = line.split(/\s+/);
    let schedule: string, rest: string[];
    if (MACRO.test(parts[0])) { schedule = parts[0]; rest = parts.slice(1); }
    else if (parts.length > 5 && parts.slice(0, 5).every((p) => FIELD.test(p))) { schedule = parts.slice(0, 5).join(" "); rest = parts.slice(5); }
    else return;
    let user: string | undefined;
    if (opts.system && rest.length) user = rest.shift();
    const job = commandOf(rest.join(" "));
    jobs.push({ schedule, source: `${source}:${i + 1}`, ...(user ? { user } : {}), ...job, ...(pythonpath && !job.pythonpath ? { pythonpath } : {}) });
  });
  return { jobs, env, ...(pythonpath ? { pythonpath } : {}) };
}

/** A cron command taken apart. */
export function commandOf(cmd: string): Omit<CronJob, "schedule" | "source" | "user"> {
  // what it writes: the first `>`/`>>` that is not a descriptor
  const logged = /(?:^|\s)\d?>>?\s*([^\s&|;]+)/.exec(cmd.replace(/\d?>&\d/g, ""))?.[1];
  const log = logged && !logged.startsWith("/dev/") ? logged : undefined;
  const shown = cmd.replace(/\b([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|\S*)/g, (_m, n, v) => strip(n, v));
  const out: Omit<CronJob, "schedule" | "source" | "user"> = { command: shown, env: [], args: [], ...(log ? { log } : {}) };
  // the segments `a && b; c`: a `cd` sets where the next ones run
  for (const seg of cmd.replace(/\d?>>?\s*\S+|\d?>&\d|<\s*\S+/g, " ").split(/&&|\|\||;/)) {
    let w = words(seg.trim());
    if (!w.length) continue;
    if (w[0] === "cd" && w[1]) { out.cd = w[1]; continue; }
    // wrappers, in any order
    for (let guard = 0; guard < 12 && w.length; guard++) {
      const head = w[0];
      const as = ASSIGN.exec(head);
      if (as) { out.env.push(as[1]); if (as[1] === "PYTHONPATH") out.pythonpath = as[2].split(":").filter(Boolean); w = w.slice(1); continue; }
      if (head === "env") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(w[0] === "-u" ? 2 : 1); continue; }
      if (head === "flock") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(/^-(w|E|-timeout)$/.test(w[0]) ? 2 : 1); out.lock = w[0]; w = w.slice(1); continue; }
      if (head === "nice") { const n = w[1] === "-n" ? Number(w[2]) : /^-\d+$/.test(w[1] ?? "") ? Number(w[1].slice(1)) : NaN; out.nice = Number.isNaN(n) ? 10 : n; w = w.slice(w[1] === "-n" ? 3 : /^-\d+$/.test(w[1] ?? "") ? 2 : 1); continue; }
      if (head === "ionice" || head === "timeout" || head === "chronic" || head === "nohup" || head === "exec" || head === "time") {
        w = w.slice(1);
        while (w[0]?.startsWith("-")) w = w.slice(/^-(c|n|s|k)$/.test(w[0]) ? 2 : 1);
        if (head === "timeout" && /^\d/.test(w[0] ?? "")) w = w.slice(1);
        continue;
      }
      break;
    }
    if (!w.length) continue;
    const [prog, ...args] = w;
    if (PYTHON.test(prog) || SHELLS.test(prog) || NODE.test(prog)) {
      out.interpreter = PYTHON.test(prog) ? "python" : SHELLS.test(prog) ? "shell" : "node";
      const flags = args.filter((x, k) => x.startsWith("-") && !(args[k - 1] === "-m"));
      const m = args.indexOf("-m");
      if (out.interpreter === "python" && m >= 0 && args[m + 1]) { out.module = args[m + 1]; out.args = args.slice(m + 2); }
      else {
        const script = args.find((x) => !x.startsWith("-"));
        if (script) { out.script = script; out.args = args.slice(args.indexOf(script) + 1); }
        else out.args = flags;
      }
    } else if (prog.includes("/") || /\.(py|sh|js|mjs|ts)$/.test(prog)) {
      out.script = prog;
      out.args = args;
    } else {
      out.interpreter = prog;
      out.args = args;
    }
  }
  return out;
}
