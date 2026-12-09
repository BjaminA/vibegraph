// MODEL CALLS (2026-12-08, PLAN-M-EXPLAIN E2). A field proposal on FieldMap:
// "api.openai.com shows once, because every Python call goes through the one
// HTTP funnel"; the six calls, each bound to a schema or a forced tool, were
// in no slice. Following the funnel cannot find them there: the Python sends
// the body through an INJECTED `post` (a parameter). The body's own SHAPE can:
// a literal with `messages` and a `response_format` / `tool_choice` / `tools`
// is a request to a chat model, whatever carries it.
//
// Read from the IR only: an assignment's `literal` (parsers, structured dict /
// object literals) or a call's `argKeys` (keyword and literal keys at the call
// site). For each body: the binding (a JSON schema, a forced tool, tools the
// model may choose, a JSON object with no schema, or none), the schema or tool
// NAME where a string literal or a same-file constant gives it, else what
// holds it ("the value of TOOL_NAME", "computed by tax.response_schema"); the
// call that sends it, and the first line after it that reads the answer.
// Nothing is guessed: a name the IR does not hold is said as not read.

import { isTestFile } from "../shared/path_match.ts";
import { wordsOf } from "../shared/describe_vocab.ts";

type Node = Record<string, unknown> & { id: string; type: string; line?: number };
interface IrLike { nodes?: Node[] }
type Val = unknown;

export type ModelBinding = "json-schema" | "forced-tool" | "tools" | "json-object" | "none";

export interface ModelCall {
  file: string;
  line: number;
  /** the function that builds the body (its IR id), or "module" */
  fn: string;
  /** the IR node the body is (an assignment or a call) */
  nodeId: string;
  binding: ModelBinding;
  /** the schema or tool name, when a literal or a same-file constant says it */
  name: string | null;
  /** where the name comes from when it is not a literal ("the value of X", "computed by f") */
  nameFrom: string | null;
  /** the call that sends the body, when one in the same function takes it */
  sentBy: { call: string; line: number } | null;
  /** the first later line in the function that reads the reply */
  readAt: { line: number; what: string } | null;
  /** a model host a literal in the same file names */
  host: string | null;
  /** the model, when a literal names it */
  model: string | null;
}

const MODEL_HOSTS = /\b(api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.mistral\.ai|openrouter\.ai|api\.groq\.com|api\.together\.xyz|api\.deepseek\.com|[\w-]+\.openai\.azure\.com)\b/;
const PROMPT_KEYS = ["messages", "input", "contents"];
const READ_REPLY = /tool_calls|\.choices\b|\["choices"\]|output_parsed|output_text|\.content\b\[|json\.loads|JSON\.parse|\.parsed\b|stop_reason/;

const fieldsOf = (v: Val): Record<string, Val> | null =>
  v && typeof v === "object" && !Array.isArray(v) && "fields" in (v as object) ? ((v as { fields: Record<string, Val> }).fields) : null;
const str = (v: Val): string | null => (typeof v === "string" ? v : null);
const ref = (v: Val): string | null => (v && typeof v === "object" && "ref" in (v as object) ? String((v as { ref: unknown }).ref) : null);
const expr = (v: Val): string | null => (v && typeof v === "object" && "expr" in (v as object) ? String((v as { expr: unknown }).expr) : null);

/** The function a node sits in: its id up to the last `.fn` segment. */
export function enclosingFn(id: string): string {
  const parts = id.split("/");
  for (let i = parts.length - 1; i >= 1; i--) if (/\.fn(@\d+)?$/.test(parts[i])) return parts.slice(0, i + 1).join("/");
  return "module";
}

/** What a name holds where it is bound: in the body's own function first,
 *  then at module level. A string literal is the value; a call is "computed
 *  by f()"; anything else is its source text. One hop, never followed on. */
function boundValue(nodes: Node[], name: string, fn: string): { value: string | null; from: string } | null {
  const bare = name.split(".").pop()!;
  const pick = (scope: (n: Node) => boolean) => nodes.filter((n) => n.type === "assignment" && scope(n) && (n.name === name || (!name.includes(".") && n.name === bare)));
  const hits = fn !== "module" ? pick((n) => enclosingFn(n.id) === fn) : [];
  const n = (hits.length ? hits : pick((x) => !x.parentId))[0];
  if (!n) return null;
  const p = typeof n.preview === "string" ? n.preview.trim() : "";
  const m = /^(?:"([^"\\]*)"|'([^'\\]*)'|`([^`$\\]*)`)$/.exec(p);
  if (m) return { value: m[1] ?? m[2] ?? m[3] ?? null, from: `the constant ${name}` };
  if (typeof n.callTarget === "string") return { value: null, from: `computed by ${n.callTarget}()` };
  return { value: null, from: `${name} = ${p.replace(/\s+/g, " ").slice(0, 60)}` };
}

function nameOf(v: Val, scope: { all: Node[]; fn: string }): { name: string | null; from: string | null } {
  const nodes = scope.all, fn = scope.fn;
  const s = str(v);
  if (s !== null) return { name: s, from: null };
  const r = ref(v);
  if (r) {
    const b = boundValue(nodes, r, fn);
    return b ? { name: b.value, from: b.from } : { name: null, from: `the value of ${r}` };
  }
  const e = expr(v);
  if (e) return { name: null, from: `computed by ${e.replace(/\s+/g, " ").slice(0, 60)}` };
  return { name: null, from: null };
}

/** The binding a body literal declares, with its name. */
function bindingOfFields(f: Record<string, Val>, all: Node[], fn: string): { binding: ModelBinding; name: string | null; nameFrom: string | null } {
  const nodes = { all, fn };
  const rf = fieldsOf(f.response_format);
  if (rf || f.response_format !== undefined) {
    const type = rf ? str(rf.type) : null;
    if (type === "json_object") return { binding: "json-object", name: null, nameFrom: null };
    if (rf && (type === "json_schema" || rf.json_schema !== undefined)) {
      const js = rf.json_schema;
      const jf = fieldsOf(js);
      if (jf) { const n = nameOf(jf.name, nodes); return { binding: "json-schema", name: n.name, nameFrom: n.from ?? "the schema literal (no name field)" }; }
      const n = nameOf(js, nodes);
      return { binding: "json-schema", name: n.name, nameFrom: n.from };
    }
    const n = nameOf(f.response_format, nodes);
    return { binding: "json-schema", name: n.name, nameFrom: n.from ?? "response_format" };
  }
  // OpenAI Responses API: text.format = {type: "json_schema", name}
  const tf = fieldsOf(fieldsOf(f.text)?.format);
  if (tf && str(tf.type) === "json_schema") { const n = nameOf(tf.name, nodes); return { binding: "json-schema", name: n.name, nameFrom: n.from }; }
  if (f.tool_choice !== undefined) {
    const tc = fieldsOf(f.tool_choice);
    // OpenAI {type: "function", function: {name}} / Anthropic {type: "tool", name}
    const target = tc ? (fieldsOf(tc.function)?.name ?? tc.name) : f.tool_choice;
    const plain = str(f.tool_choice);
    if (plain === "auto" || plain === "none") return { binding: "tools", name: null, nameFrom: null };
    if (plain === "required" || plain === "any") return { binding: "forced-tool", name: null, nameFrom: "any of the tools offered" };
    if (tc && (str(tc.type) === "auto" || str(tc.type) === "none")) return { binding: "tools", name: null, nameFrom: null };
    const n = nameOf(target, nodes);
    return { binding: "forced-tool", name: n.name, nameFrom: n.from };
  }
  if (f.tools !== undefined) return { binding: "tools", name: null, nameFrom: null };
  return { binding: "none", name: null, nameFrom: null };
}

function bindingOfKeys(keys: string[]): ModelBinding | null {
  const flat = new Set(keys.map((k) => k.split(".").pop()!));
  if (!PROMPT_KEYS.some((k) => flat.has(k))) return null;
  if (flat.has("response_format") || keys.some((k) => /(^|\.)format$/.test(k))) return "json-schema";
  if (flat.has("tool_choice")) return "forced-tool";
  if (flat.has("tools")) return "tools";
  return null;
}

const isPromptBody = (f: Record<string, Val>) => PROMPT_KEYS.some((k) => k in f)
  && ("response_format" in f || "tool_choice" in f || "tools" in f || !!fieldsOf(fieldsOf(f.text)?.format));

function textOf(n: Node): string {
  const parts = [n.preview, n.funcName, n.callTarget, ...(Array.isArray(n.args) ? n.args : []), n.condition];
  return parts.filter((x) => typeof x === "string").join(" ");
}

/** Every model request body in the project's parsed files. Test files are fixtures. */
export function findModelCalls(irs: ReadonlyMap<string, IrLike> | Record<string, IrLike>): ModelCall[] {
  const map = irs instanceof Map ? irs : new Map(Object.entries(irs));
  const out: ModelCall[] = [];
  for (const [file, ir] of map) {
    if (isTestFile(file)) continue;
    const nodes = (ir.nodes ?? []) as Node[];
    let host: string | null = null;
    for (const n of nodes) {
      const lits = [textOf(n), ...(Array.isArray(n.literals) ? (n.literals as unknown[]).map(String) : [])].join(" ");
      const m = MODEL_HOSTS.exec(lits);
      if (m) { host = m[1]; break; }
    }
    for (const n of nodes) {
      let binding: ModelBinding | null = null, name: string | null = null, nameFrom: string | null = null, model: string | null = null;
      const f = fieldsOf(n.literal);
      if (f && isPromptBody(f)) {
        ({ binding, name, nameFrom } = bindingOfFields(f, nodes, enclosingFn(n.id)));
        model = str(f.model);
      } else if ((n.type === "call" || n.type === "assignment") && Array.isArray(n.argKeys)) {
        binding = bindingOfKeys((n.argKeys as string[][]).flat());
        if (binding) nameFrom = "given at the call; the name is not read";
      }
      if (!binding) continue;
      const fn = enclosingFn(n.id);
      const line = n.line ?? 0;
      const inFn = nodes.filter((x) => x.id !== n.id && enclosingFn(x.id) === fn && (x.line ?? 0) >= line).sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
      let sentBy: ModelCall["sentBy"] = null;
      const bound = n.type === "assignment" && typeof n.name === "string" ? n.name : null;
      if (bound) {
        const word = new RegExp(`(^|[^\\w.])${bound.replace(/[.$]/g, "\\$&")}(?![\\w])`);
        const argTexts = (x: Node) => [
          ...(Array.isArray(x.args) ? (x.args as unknown[]).map(String) : []),
          ...(Array.isArray(x.kwargs) ? (x.kwargs as Array<{ value?: unknown }>).map((k) => String(k.value ?? "")) : []),
        ];
        const send = inFn.find((x) => (x.type === "call" || x.type === "assignment" || x.type === "return_stmt")
          && argTexts(x).some((a) => word.test(a)));
        if (send) sentBy = { call: String(send.funcName ?? send.callTarget ?? send.type), line: send.line ?? 0 };
      } else if (n.type === "call") sentBy = { call: String(n.funcName ?? n.callTarget ?? "call"), line };
      const after = sentBy ? sentBy.line : line;
      const reader = inFn.find((x) => (x.line ?? 0) > after && READ_REPLY.test(textOf(x)));
      out.push({
        file, line, fn, nodeId: n.id, binding, name, nameFrom, sentBy,
        readAt: reader ? { line: reader.line ?? 0, what: (READ_REPLY.exec(textOf(reader))?.[0] ?? "").replace(/^\./, "") } : null,
        host, model,
      });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

export const MODEL_BINDINGS: ModelBinding[] = ["json-schema", "forced-tool", "tools", "json-object", "none"];
const BINDING_WORDS: Record<ModelBinding, string> = wordsOf<ModelBinding>("model-binding");

/** One line for a page. */
export function modelCallLine(c: ModelCall): string {
  const what = c.name ? `\`${c.name}\`` : c.nameFrom ? `(${c.nameFrom})` : "";
  const fn = c.fn === "module" ? c.file : c.fn.replace(/^module\//, "").replace(/\.fn(@\d+)?/g, "");
  const sent = c.sentBy ? `; sent by \`${c.sentBy.call}\` at line ${c.sentBy.line}` : "";
  const read = c.readAt ? `; reply read at line ${c.readAt.line} (${c.readAt.what})` : "; where the reply is read is not followed";
  return `${fn} (${c.file}:${c.line}): ${BINDING_WORDS[c.binding]} ${what}${sent}${read}${c.host ? `; ${c.host}` : ""}`.replace(/\s+;/g, ";");
}
