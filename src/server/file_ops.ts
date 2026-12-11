// A FILE HANDLED AS A FILE, NOT RUN (2026-12-10, a field review).
//
//   fs.readFileSync(path.join(ROOT, "ui/worker.js"), "utf8")     a test reads its text
//   cp "$src/tools/job.py" "$out/"                               an installer copies it
//   for rel in dict.fromkeys(["ui/worker.js", *MORE]): …          a build lists it
//
// Each names a script this project parses by a literal, so each is a command
// hop: the join is right and is kept (a change to the script still reaches
// them, test:affected). "Runs" was wrong. The map drew a test as a process
// that starts the worker, and a person read it as the worker's caller.
//
// Said only when the call AROUND the literal is one of these. A literal inside
// something that executes what it reads (`vm.runInContext(readFileSync(…))`,
// `cur.executescript(open("x.sql").read())`) stays a run, and so does a list
// built in a function that also starts a process (the list may be what it runs).
//
// Pure: one IR node in, a word out.

import { nodeCallee } from "../../scripts/frontends/script_refs.mjs";
import { callsAround, decidingCall, lastWord as last, loadsModule } from "../../scripts/frontends/module_loads.mjs";

export type FileOp = "read" | "copy" | "name" | "load";

const EXECUTES = /^(?:exec|eval|compile|execfile|executescript|run_path|run_module|runPython|runPythonAsync|runInContext|runInNewContext|runInThisContext|Function|Script|source)$/;
const READS = /^(?:readFile|readFileSync|createReadStream|read_text|read_bytes|readlines)$/;
const COPIES = /^(?:copyFile|copyFileSync|cpSync|copy2|copyfile|copytree)$/;
const ASKS = /^(?:exists|existsSync|stat|statSync|lstat|lstatSync|access|accessSync|is_file|isfile)$/;
/** A test that replaces a module names it; the double runs instead. */
const STANDS_IN = /^(?:jest|vi|mock)\.(?:mock|doMock|unmock|dontMock|setMock|module|unstable_mockModule)$/;
const LISTS = /^(?:fromkeys|frozenset|set|tuple|list|dict|sorted|Set|Map|freeze)$/;
const SHELL_COPIES = /^(?:cp|mv|install|ln)$/;
const INTERPRETER = /(?:^|["'`\s/])(?:python3?|node|bash|sh|tsx|ts-node|deno|bun|ruby|perl|uv|poetry|npx)(?:["'`\s]|$)/;
const STARTS = /^(?:spawn|spawnSync|fork|execFile|execFileSync|execSync|execa|Popen|check_call|check_output|system|popen)$|^subprocess\.|^sp\.run$/;

/** What a call that names a script's path does with the file; null = it may run it. */
export function fileOpOf(n: any, literal: string, opts: { shell: boolean; siblings: () => any[] }): FileOp | null {
  if (/\.sql$/i.test(literal)) return null; // script_refs.mjs admits a .sql path only where something runs it
  const callee = nodeCallee(n);
  if (opts.shell) return n.type === "call" && SHELL_COPIES.test(last(callee)) ? "copy" : null;
  const args: string[] = (Array.isArray(n.args) ? n.args : []).filter((a: unknown) => typeof a === "string");
  if (loadsModule(n, literal)) return "load";
  if (callsAround(n, literal).some((c: string) => EXECUTES.test(last(c)))) return null;
  const near = decidingCall(n, literal) ?? callee;
  const word = last(near);
  if (READS.test(word)) return "read";
  // `open(path)` reads unless its mode says it writes; `x.open(…)` is another thing
  if (/^(?:io\.)?open$/.test(near)) return args.some((a) => /^["'][rbt]*[wax+][rbt+]*["']$/.test(a.trim())) ? null : "read";
  if (COPIES.test(word) || /^(?:shutil|fs)\.(?:copy|move|cp)$/.test(near)) return "copy";
  if (ASKS.test(word) || STANDS_IN.test(near)) return "name";
  if (LISTS.test(word) && !args.some((a) => INTERPRETER.test(a)) && !opts.siblings().some((s) => STARTS.test(nodeCallee(s)) || STARTS.test(last(nodeCallee(s))))) return "name";
  return null;
}

const WORDS: Record<FileOp, { protocol: string; basis: string; head: string }> = {
  read: { protocol: "reads file", basis: "the source thread reads the file's text; it does not start it, and what it does with the text is not followed", head: "reads the file" },
  copy: { protocol: "copies file", basis: "the source thread copies the file to another place; it does not start it", head: "copies the file" },
  load: { protocol: "loads module", basis: "the source thread loads the file as a module, into its own process; no program is started, and which of its functions are then called is not followed here", head: "loads the module" },
  name: { protocol: "names file", basis: "the source thread names the file in a list, asks whether it exists or stands a test double in for it; what it does next is not followed, and nothing here starts it", head: "names the file" },
};
export const fileOpProtocol = (op: FileOp) => ({ protocol: WORDS[op].protocol, basis: WORDS[op].basis });
export const fileOpHead = (op: FileOp, path: string) => `${WORDS[op].head} \`${path}\``;
