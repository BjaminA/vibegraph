// THE CENSUS, WIDER (2026-10-30, a field review's §3.7.6: the census found 0
// rules on a project whose habits were plain). Things the code already does,
// each proposed with the check that passes on it today, never one that fails
// on agreement (a candidate whose own check does not pass is dropped, not
// offered):
//
//   precedes  every write the code spells under a folder comes after a call
//             to one project function in the same function ("archive before
//             edit"); checked by `precedes`
//   writers   a folder the code writes is written from one or two files only
//             ("dist is written by the build"); checked by `generated-by`
//
// REMOVED 2026-11-19: `layer` ("the files of a folder do not import one
// another" / "import only from one or two project folders"). Both forms
// carried today's imports as the allowed list, so each was a snapshot of the
// folder's dependencies, not a rule. Replayed over a year of two applications
// (bench h016 test 2, 120 commits each): 8 such rules, 0 caught a mistake,
// 2 broke on new dependencies (one a deliberate move to another UI library,
// 63 files) and stayed broken, 4 lost their folder; 5 more could not be
// checked on the commit they were read from. The `layer` VERB is unchanged:
// a person states a layer with the imports they decide (`plan layers`).
//
// Zero tokens. A few of each at most: a census proposes, a person decides.

import { createHash } from "crypto";
import * as path from "path";
import { checkIntegrity, writePath } from "./integrity_checks.ts";
import { isTestFile } from "../shared/path_match.ts";

interface IrNode { id: string; type?: string; parentId?: string | null; line?: number; name?: string; funcName?: string; callTarget?: string; effectKind?: string; effectOp?: string; fsPath?: string; args?: string[]; receiverText?: string; preview?: string }
type Files = Record<string, { nodes?: IrNode[] }>;
export interface MoreCandidate { text: string; why: string; basis: string; evidence: string[]; check: Record<string, unknown>; files: string[]; stamp: string }

const MAX_EACH = 3;
const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 12);
const fnIdOf = (id: string) => /^(.*\.fn)(?:\/|$)/.exec(id)?.[1] ?? null;
const calleeOf = (n: IrNode) => n.funcName ?? n.callTarget ?? "";
// calls that do no deciding: building a path, opening, encoding, printing
// (2026-11-03: a method on ANY receiver, `CFG.PLANS.items` read as a project function `items`)
const PLUMBING = /^(open|print|len|str|int|dict|list|set|tuple|sorted|format|repr|isinstance|range|enumerate|zip|Path|os\.path\.\w+|json\.\w+|pickle\.\w+|[\w.?]+\.(mkdir|exists|is_dir|is_file|open|read_text|write_text|write_bytes|read_bytes|joinpath|with_suffix|unlink|resolve|glob|iterdir|encode|decode|format|join|split|strip|get|append|items|keys|values)|echo|printf|mkdir|cat|cp|mv|rm|tee)$/;

interface Write { file: string; node: IrNode; glob: string }

function writesOf(files: Files): Write[] {
  const out: Write[] = [];
  for (const [file, ir] of Object.entries(files)) {
    if (isTestFile(file)) continue;
    for (const n of ir.nodes ?? []) {
      if (n.effectKind !== "fs" || (n.effectOp !== "write" && n.effectOp !== "delete")) continue;
      const p = writePath(file, n.fsPath);
      if (!p || p.base === "computed" || !p.path || p.path.startsWith("..")) continue;
      const dir = path.posix.dirname(p.path);
      if (!dir || dir === ".") continue;
      out.push({ file, node: n, glob: `${dir}/**` });
    }
  }
  return out;
}

const wordIn = (text: string, word: string) => new RegExp(`(^|[^\\w.])${word.replace(/[$]/g, "\\$&")}([^\\w]|$)`).test(text);

/** 2026-11-03 (M-DECLARED.6, a field review: "every write under out/x/
 *  comes after a call to load_index" held in 2 to 4 places by incidental call
 *  order): the earlier call is LINKED to the write. Its result is bound to a
 *  name the write's path or payload uses, or it takes a name the write's path
 *  also uses (`archive(p)` then a write to `p`). */
function linked(files: Files, w: Write, name: string): boolean {
  const nodes = files[w.file].nodes ?? [];
  const fn = fnIdOf(w.node.id);
  const writeText = [w.node.fsPath ?? "", ...(w.node.args ?? []), w.node.receiverText ?? "", w.node.preview ?? "", w.node.funcName ?? "", w.node.callTarget ?? ""].join(" ");
  const last = name.split(".").pop()!;
  for (const n of nodes) {
    if (fnIdOf(n.id) !== fn || (n.line ?? 0) >= (w.node.line ?? 0) || (calleeOf(n) !== name && calleeOf(n).split(".").pop() !== last)) continue;
    if (n.type === "assignment" && n.name && n.name !== "?" && wordIn(writeText, n.name)) return true;
    for (const a of n.args ?? []) {
      const id = /^\s*([A-Za-z_]\w*)\s*$/.exec(a)?.[1];
      if (id && wordIn(writeText, id)) return true;
      // or the record it names (`archive("team")` then a write to `data/team.json`)
      const lit = /^\s*[rbuRBU]?["']([^"']{3,})["']\s*$/.exec(a)?.[1];
      if (lit && writeText.includes(lit)) return true;
    }
  }
  return false;
}

function precedesCandidates(files: Files, writes: Write[]): MoreCandidate[] {
  const defined = new Set(Object.values(files).flatMap((ir) => (ir.nodes ?? []).filter((n) => n.type === "function_def" && n.name).map((n) => n.name!)));
  const byGlob = new Map<string, Write[]>();
  for (const w of writes) byGlob.set(w.glob, [...(byGlob.get(w.glob) ?? []), w]);
  const out: MoreCandidate[] = [];
  for (const [glob, ws] of [...byGlob].sort((a, b) => b[1].length - a[1].length)) {
    if (ws.length < 2 || out.length >= MAX_EACH) continue;
    // the project functions called before the first write in its own function
    const first = ws[0], fn = fnIdOf(first.node.id);
    // a call or a call bound to a name; never one whose head nothing resolves (`?.all`)
    const before = [...new Set((files[first.file].nodes ?? [])
      .filter((n) => (n.type === "call" || (n.type === "assignment" && n.callTarget)) && fnIdOf(n.id) === fn && (n.line ?? 0) < (first.node.line ?? 0))
      .map(calleeOf).filter((c) => c && !c.startsWith("?") && !PLUMBING.test(c) && defined.has(c.split(".").pop()!)))]
      .filter((name) => ws.every((w) => linked(files, w, name)));
    for (const name of before) {
      const check = { rule: "precedes", before: name, writes: glob, allowTests: true };
      if (checkIntegrity({ irFiles: files as never }, check as never).verdict !== "pass") continue;
      out.push({
        text: `Every write under ${glob.replace(/\/\*\*$/, "/")} comes after a call to ${name}`,
        why: `the ${ws.length} writes the code spells under ${glob} each come after ${name}() in their own function`,
        basis: `precedes:${glob}`, evidence: [...new Set(ws.map((w) => w.file))], check, files: [...new Set(ws.map((w) => w.file))],
        stamp: hash({ glob, name, sites: ws.map((w) => [w.file, w.node.line]) }),
      });
      break;
    }
  }
  return out;
}

function writerCandidates(files: Files, writes: Write[]): MoreCandidate[] {
  const byGlob = new Map<string, Write[]>();
  for (const w of writes) byGlob.set(w.glob, [...(byGlob.get(w.glob) ?? []), w]);
  const out: MoreCandidate[] = [];
  for (const [glob, ws] of [...byGlob].sort((a, b) => b[1].length - a[1].length)) {
    const by = [...new Set(ws.map((w) => w.file))].sort();
    if (ws.length < 2 || by.length > 2 || out.length >= MAX_EACH) continue;
    const check = { rule: "generated-by", outputs: glob, by };
    // an empty change set: who writes the outputs is what passes today, and
    // generated-by reads unverifiable with no change set at all (6d64f29e)
    if (checkIntegrity({ irFiles: files as never, changedFiles: () => [] }, check as never).verdict !== "pass") continue;
    out.push({
      text: `${glob.replace(/\/\*\*$/, "/")} is written only by ${by.join(" and ")}`,
      why: `all ${ws.length} writes the code spells under ${glob} are in ${by.join(", ")}`,
      basis: `writers:${glob}`, evidence: by, check, files: by,
      stamp: hash({ glob, by, n: ws.length }),
    });
  }
  return out;
}

/** The wider kinds, each checked against today's code before it is offered. */
export function moreCandidates(files: Files): MoreCandidate[] {
  const writes = writesOf(files);
  return [...precedesCandidates(files, writes), ...writerCandidates(files, writes)];
}
