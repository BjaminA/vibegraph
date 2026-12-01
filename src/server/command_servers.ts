// SERVERS A COMMAND LINE STARTS (2026-11-03, M-DECLARED.5). A field review on
// a Python research platform: a dashboard served by `python -m http.server
// --bind 127.0.0.1` from a shell script was not a server to VibeGraph; neither
// is a `uvicorn app:x` in a Procfile or a `jupyter lab` in a crontab. A table of
// the server commands, each with its documented default bind and the flags
// that change it, read wherever a project launches a command: a shell
// script's call nodes, a Procfile, a pm2 file, an agreed schedule.
//
// What it cannot say: what a server's handlers do (a module, an app object),
// so `reaches` is only what the tool itself does (http.server serves the files
// of its folder; jupyter runs code).

import type { Listener, ListenerValue } from "./listeners.ts";

interface ServerCommand {
  /** the program word, or `python -m <module>` */
  match: (prog: string, args: string[]) => boolean;
  framework: string;
  host: string; port: string; source: string;
  hostFlag: RegExp; portFlag: RegExp;
  /** `--bind 0.0.0.0:8000`, `-b host:port` */
  bindFlag?: RegExp;
  /** a bare trailing number is the port (http.server) */
  positionalPort?: boolean;
  reaches: string[];
}

const mod = (m: string) => (prog: string, args: string[]) => /(^|\/)python[\d.]*$/.test(prog) && args[args.indexOf("-m") + 1] === m && args.includes("-m");
const word = (w: string) => (prog: string) => prog === w || prog.endsWith(`/${w}`);

/** Each from its own documentation. */
export const SERVER_COMMANDS: ServerCommand[] = [
  { match: mod("http.server"), framework: "http.server", host: "0.0.0.0", port: "8000", source: "docs.python.org/3/library/http.server.html (binds every interface unless --bind)", hostFlag: /^(-b|--bind)$/, portFlag: /^$/, positionalPort: true, reaches: ["fs"] },
  { match: (p, a) => word("uvicorn")(p) || mod("uvicorn")(p, a), framework: "uvicorn", host: "127.0.0.1", port: "8000", source: "uvicorn.org/settings (--host defaults to 127.0.0.1)", hostFlag: /^--host$/, portFlag: /^--port$/, reaches: [] },
  { match: (p, a) => word("gunicorn")(p) || mod("gunicorn")(p, a), framework: "gunicorn", host: "127.0.0.1", port: "8000", source: "docs.gunicorn.org/en/stable/settings.html#bind (defaults to 127.0.0.1:8000)", hostFlag: /^$/, portFlag: /^$/, bindFlag: /^(-b|--bind)$/, reaches: [] },
  { match: (p, a) => (word("flask")(p) || mod("flask")(p, a)) && a.includes("run"), framework: "flask", host: "127.0.0.1", port: "5000", source: "flask.palletsprojects.com/en/stable/cli/ (flask run binds 127.0.0.1:5000)", hostFlag: /^(-h|--host)$/, portFlag: /^(-p|--port)$/, reaches: [] },
  { match: (p, a) => (word("streamlit")(p) || mod("streamlit")(p, a)) && a.includes("run"), framework: "streamlit", host: "0.0.0.0", port: "8501", source: "docs.streamlit.io/develop/api-reference/configuration/config.toml (server.address unset: every interface)", hostFlag: /^--server\.address$/, portFlag: /^--server\.port$/, reaches: ["subprocess"] },
  { match: (p, a) => word("jupyter")(p) || word("jupyter-lab")(p) || word("jupyter-notebook")(p) || mod("jupyter")(p, a), framework: "jupyter", host: "127.0.0.1", port: "8888", source: "jupyter-server.readthedocs.io (ServerApp.ip defaults to localhost)", hostFlag: /^--ip$/, portFlag: /^--port$/, reaches: ["subprocess", "fs"] },
];

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/i;
const ALL = /^(0\.0\.0\.0|::|\[::\]|\*|)$/;

/** A flag's value, `--flag v` or `--flag=v`. */
function flag(args: string[], re: RegExp): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const [k, v] = args[i].split("=", 2);
    if (re.test(k)) return v ?? args[i + 1];
  }
  return undefined;
}

/** A launch's wrappers taken off (`setsid nohup nice -n 10 env K=V timeout 60 …`). */
function unwrap(w: string[]): string[] {
  for (let guard = 0; guard < 16 && w.length; guard++) {
    const h = w[0];
    if (/^[A-Za-z_]\w*=/.test(h)) { w = w.slice(1); continue; }
    if (/^(nohup|exec|time|chronic|setsid|stdbuf|unbuffer)$/.test(h)) { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(1); continue; }
    if (h === "nice") { w = w.slice(w[1] === "-n" ? 3 : /^-\d+$/.test(w[1] ?? "") ? 2 : 1); continue; }
    if (h === "ionice") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(/^-[cnp]$/.test(w[0]) ? 2 : 1); continue; }
    if (h === "timeout") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(/^-[sk]$/.test(w[0]) ? 2 : 1); w = w.slice(1); continue; }
    if (h === "flock") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(/^-w$/.test(w[0]) ? 2 : 1); w = w.slice(1); continue; }
    if (h === "env") { w = w.slice(1); while (w[0]?.startsWith("-")) w = w.slice(w[0] === "-u" ? 2 : 1); continue; }
    break;
  }
  return w;
}

const isVar = (s: string | undefined) => !!s && s.includes("$");
const varName = (s: string) => s.replace(/^\$\{?|\}$/g, "").replace(/[:}].*$/, "");

/** The server a command line starts, if it is one. */
export function serverOfCommand(cmd: string, file: string, line: number | null): Listener | null {
  const words = cmd.replace(/\d?>>?\s*\S+|\d?>&\d/g, " ").split(/&&|\|\||;/)
    .map((s) => s.trim().split(/\s+/).map((x) => x.replace(/^["']|["']$/g, ""))).filter((w) => w.length && w[0]);
  for (const w0 of words) {
    if (w0[0] === "cd") continue;
    const w = unwrap(w0);
    if (!w.length) continue;
    const [prog, ...args] = w;
    const sc = SERVER_COMMANDS.find((c) => c.match(prog, args));
    if (!sc) continue;
    let host = flag(args, sc.hostFlag), port = flag(args, sc.portFlag);
    const bind = sc.bindFlag ? flag(args, sc.bindFlag) : undefined;
    if (bind) { const m = /^(.*?):([^:]+)$/.exec(bind); host = m ? m[1] : bind; port = m ? m[2] : port; }
    // http.server's port is its one positional word after the module (a number or a variable)
    if (sc.positionalPort && !port) port = args.slice(args.indexOf("-m") + 2).find((a, i, all) => !a.startsWith("-") && !/^(-b|--bind|-d|--directory)$/.test(all[i - 1] ?? "") && (/^\d{2,5}$/.test(a) || isVar(a)));
    const hv: ListenerValue[] = host !== undefined && !isVar(host) ? [{ value: host, from: `${file}${line ? `:${line}` : ""} (written on the command line)` }] : host === undefined ? [{ value: sc.host, from: `${sc.framework}'s default when no host is given (${sc.source})` }] : [];
    const pv: ListenerValue[] = isVar(port) ? [] : [{ value: port ?? sc.port, from: port ? `${file}${line ? `:${line}` : ""} (written on the command line)` : `${sc.framework}'s default port` }];
    const v = hv[0]?.value ?? "";
    return {
      file, line, nodeId: `command:${file}:${line ?? 0}`, framework: sc.framework,
      host: { values: hv, names: isVar(host) ? [varName(host!)] : [], ...(host === undefined ? { frameworkDefault: sc.host } : {}) },
      port: { values: pv, names: isVar(port) ? [varName(port!)] : [] },
      exposure: isVar(host) ? "unknown" : LOOPBACK.test(v) ? "loopback" : ALL.test(v) ? "all-interfaces" : "specific",
      middleware: [], routes: [], guarded: "no-routes", cors: "none", mcpTransport: false,
      reaches: [...sc.reaches],
    };
  }
  return null;
}

/** Every server a project's command lines start. `commands`: each launch the
 *  project spells (a shell call's text, a Procfile line, a pm2 script, an
 *  agreed schedule's command), with where it is written. */
export function commandServers(commands: ReadonlyArray<{ text: string; file: string; line: number | null }>): Listener[] {
  const out: Listener[] = [];
  const seen = new Set<string>();
  for (const c of commands) {
    const l = serverOfCommand(c.text, c.file, c.line);
    if (!l) continue;
    const k = `${l.file}:${l.line}:${l.framework}`;
    if (!seen.has(k)) { seen.add(k); out.push(l); }
  }
  return out;
}
