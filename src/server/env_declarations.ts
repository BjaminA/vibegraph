// Every environment variable the project DECLARES, by NAME, from each place
// that can put one in front of running code (2026-09-28; moved out of
// infra_manifests.ts and widened 2026-10-17). 2026-10-23: and the VALUE, only
// for a key that says where something runs or connects (`keptValue`), so a
// binding can be resolved (src/shared/bindings.ts); never a secret's.
//
// A field run's outage was a variable the code read and no deploy wrote. It
// was in configuration.md already, one of 224 "declared nowhere", because
// "declared" meant an `.env.example` line or a compose `environment:` key and
// that project declares its environment in GitHub workflows. So "declared"
// now means "written by some path that reaches a host":
//
//   env-template   `KEY=` lines of .env.example / .sample / .template (a
//                  commented `# KEY=` documents an optional one)
//   compose        keys of an `environment:` block
//   dockerfile     `ENV KEY=…` — and `ARG KEY` as build-arg (build time only)
//   systemd        `Environment=KEY=…`
//   pm2            keys of an `env` / `env_<name>` block in ecosystem.config
//   k8s            `- name: KEY` items of an `env:` list
//   workflow-env   keys of a workflow `env:` block (`${{ secrets.X }}` and
//                  `${{ vars.X }}` say which store, as `from`)
//   workflow-pass  names in an `envs:` passthrough list (ssh / deploy actions)
//   workflow-write a run step that writes the variable onward: `KEY=…` sent
//                  to a file (`>>`, `>`, `tee`), `-e KEY` / `--env` /
//                  `--build-arg KEY`, or a helper given the name and its own
//                  value (`upsert_env "$FILE" KEY "$KEY"`)
//   workflow-step  `export KEY=…` / `KEY=…` in a run step (that step only)
//
// Each declaration keeps its file:line. Compose, Kubernetes and workflow files
// are read with a parser that keeps lines (yaml_source.ts, ci_steps.ts,
// 2026-10-30): an `environment:` list or map, a bare `- KEY` that passes the
// host's value through, an `env:` list wherever a manifest puts it, a
// `secretKeyRef` as a secret, `env:` at a workflow's, a job's and a step's
// level, and `<<` merges. The shell rules (writes, `-e`, heredocs) read only
// what a workflow hands a runner: its `run:` scripts and `with:` values. What
// none of this can see (a templated name, a value built in a script) it does
// not claim. `.env` itself is never read.

import * as fs from "fs";
import * as path from "path";
import { manifestFiles, pm2Files } from "./infra_manifests.ts";
import { entries, get, items, readYaml, str, type YamlNode, type YamlSource } from "./yaml_source.ts";
import { readCiWorkflow, scriptLines, type CiWorkflow } from "./ci_steps.ts";
import type { Document } from "yaml";

export type DeclarationVia = "env-template" | "compose" | "dockerfile" | "build-arg" | "systemd" | "pm2" | "k8s"
  | "workflow-env" | "workflow-pass" | "workflow-write" | "workflow-step";
/** `value` (2026-10-23, src/shared/bindings.ts): the literal a declaration sets,
 *  kept ONLY for a key that says where something runs or connects (a host, a
 *  port, a URL, a command), never for a secret-shaped key or a token-shaped
 *  value, and with a URL's credentials cut out. `into`: the file a step writes
 *  it to (a heredoc into `.env`). */
export interface EnvDeclarationRecord { name: string; file: string; line: number; via: DeclarationVia; from?: "secret" | "var"; value?: string; into?: string }

/** Keys whose value is WHERE, not WHO: safe to keep, needed to resolve a binding. */
const WHERE_KEY = /(URL|URI|HOST|HOSTNAME|PORT|DSN|ENDPOINT|ADDR|ADDRESS|BIND|LISTEN|ORIGIN|BASE|SERVER|COMMAND|CMD|BIN|EXEC|PROGRAM|SCRIPT|REGION|NODE_ENV)$|^(HOST|PORT|BIND|LISTEN)/i;
const SECRET_KEY = /(SECRET|TOKEN|PASSWORD|PASSWD|PASS$|API_?KEY|PRIVATE|CREDENTIAL|SIGNING|SALT|COOKIE|SESSION_KEY|_KEY$)/i;
/** The value a declaration may keep, or undefined. */
export function keptValue(name: string, raw: string): string | undefined {
  if (!WHERE_KEY.test(name) || SECRET_KEY.test(name)) return undefined;
  let v = raw.trim().replace(/\s+#.*$/, "").replace(/^(["'])(.*)\1$/, "$2");
  if (!v || /\$\{?\{?|\$\(|`/.test(v)) return undefined; // templated or computed: not a literal
  v = v.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/\s]+@/i, "$1…@"); // never a URL's credentials
  if (/^[A-Za-z0-9+/=_-]{32,}$/.test(v) && /\d/.test(v) && /[A-Za-z]/.test(v)) return undefined; // token-shaped
  return v.slice(0, 160);
}

const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UPPER_KEY = "[A-Z][A-Z0-9_]*";

function readLines(full: string): string[] | null {
  try {
    if (fs.statSync(full).size > 256 * 1024) return null;
    return fs.readFileSync(full, "utf-8").split(/\r?\n/);
  } catch { return null; }
}
const indentOf = (s: string) => s.length - s.trimStart().length;

/** The keys under a YAML `<key>:` block (mapping or `- name:` list), with their lines. */
function yamlBlockKeys(lines: string[], key: RegExp, item: RegExp): Array<{ name: string; line: number; raw: string }> {
  const out: Array<{ name: string; line: number; raw: string }> = [];
  let blockIndent = -1;
  lines.forEach((raw, i) => {
    if (key.test(raw)) { blockIndent = indentOf(raw); return; }
    // a template directive (`{{- range }}`, a Helm chart) is not a line of the block: it must not end it
    if (blockIndent < 0 || !raw.trim() || raw.trim().startsWith("#") || raw.trim().startsWith("{{")) return;
    if (indentOf(raw) <= blockIndent) { blockIndent = -1; return; }
    const m = item.exec(raw);
    if (m && KEY.test(m[1])) out.push({ name: m[1], line: i + 1, raw });
  });
  return out;
}

/** The value after a `KEY:` / `KEY=` on a raw line, kept by the value policy. */
function valueAfter(name: string, raw: string, sep: RegExp): { value: string } | {} {
  const m = sep.exec(raw);
  const v = m ? keptValue(name, raw.slice(m.index + m[0].length)) : undefined;
  return v !== undefined ? { value: v } : {};
}

/** The names an app's `env: { … }` (or `env_production`) declares, at the
 *  object's own depth, written inline (`env: { PORT: "3000" }`, which the
 *  line reader before 2026-11-04 skipped) or one per line; a key may be
 *  quoted, as in a JSON process file. A comma or brace in a quoted value is
 *  the value's. */
function pm2Env(file: string, lines: string[], out: EnvDeclarationRecord[]): void {
  let depth = 0;
  lines.forEach((raw, i) => {
    let text = raw;
    if (depth === 0) {
      const open = /\benv(?:_\w+)?["']?\s*:\s*\{/.exec(raw);
      if (!open) return;
      depth = 1;
      text = raw.slice(open.index + open[0].length);
    }
    let seg = "", quote = "";
    const flush = () => {
      const m = /^\s*["']?([A-Z][A-Z0-9_]*)["']?\s*:/.exec(seg);
      if (m) out.push({ name: m[1], file, line: i + 1, via: "pm2", ...valueAfter(m[1], seg.trim(), /:/) });
      seg = "";
    };
    for (const ch of text) {
      if (quote) { if (ch === quote) quote = ""; if (depth === 1) seg += ch; continue; }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; if (depth === 1) seg += ch; continue; }
      if (ch === "{") { depth++; continue; }
      if (ch === "}") { if (depth === 1) flush(); depth--; if (depth === 0) break; continue; }
      if (depth === 1) { if (ch === ",") flush(); else seg += ch; }
    }
    if (depth === 1) flush();
  });
}

/** 2026-10-23: a heredoc a step writes to a file (`cat > .env <<EOF` …
 *  `EOF`): each `KEY=value` line in its body is that file's declaration,
 *  with `into` the file. The deploy-written `.env` a process reads in its
 *  working directory is often only written here. */
function heredocWrites(rel: string, lines: Array<{ text: string; line: number }>): { records: EnvDeclarationRecord[]; body: Set<number> } {
  const records: EnvDeclarationRecord[] = [];
  const body = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const head = /<<-?\s*["']?(\w+)["']?/.exec(lines[i].text);
    const into = /(?:>>?|\btee\s+(?:-a\s+)?)\s*["']?([^\s"'|;&<>]+)/.exec(lines[i].text.replace(/<<-?\s*["']?\w+["']?/, ""));
    if (!head || !into) continue;
    for (let j = i + 1; j < lines.length && lines[j].text.trim() !== head[1]; j++) {
      body.add(lines[j].line);
      const m = new RegExp(`^\\s*(?:export\\s+)?(${UPPER_KEY})=(.*)$`).exec(lines[j].text);
      if (m) { const v = keptValue(m[1], m[2]); records.push({ name: m[1], file: rel, line: lines[j].line, via: "workflow-write", into: into[1], ...(v !== undefined ? { value: v } : {}) }); }
    }
  }
  return { records, body };
}

/** Where a workflow `env:` value comes from: a secret, a variable, or neither. */
const fromOf = (v: string | null) => (v && /\$\{\{\s*secrets\./.test(v) ? "secret" : v && /\$\{\{\s*vars\./.test(v) ? "var" : undefined);

function readWorkflow(rel: string, wf: CiWorkflow, out: EnvDeclarationRecord[]): void {
  // `env:` at the workflow's, each job's and each step's level
  const envs = [...wf.env, ...wf.jobs.flatMap((j) => [...j.env, ...j.steps.flatMap((s) => s.env)])].sort((a, b) => a.line - b.line);
  for (const e of envs) {
    if (!KEY.test(e.name)) continue;
    const from = fromOf(e.value), kept = e.value !== null ? keptValue(e.name, e.value) : undefined;
    out.push({ name: e.name, file: rel, line: e.line, via: "workflow-env", ...(from ? { from } as const : {}), ...(kept !== undefined ? { value: kept } : {}) });
  }
  // `envs: A,B,C` passed to an action (ssh / deploy actions), a list or a block
  for (const job of wf.jobs) for (const step of job.steps) for (const w of step.with) {
    if (w.key !== "envs" || !w.value) continue;
    for (const n of w.value.text.replace(/^["']|["']$/g, "").split(/[\s,]+/)) if (KEY.test(n)) out.push({ name: n, file: rel, line: w.line, via: "workflow-pass" });
  }
  // the shell a workflow hands a runner: its `run:` scripts and `with:` values
  const lines = scriptLines(wf).map(({ text, line }) => ({ text, line }));
  const here = heredocWrites(rel, lines);
  out.push(...here.records);
  for (const { text: raw, line } of lines) {
    const t = raw.trim();
    if (!t || t.startsWith("#") || here.body.has(line)) continue;
    const seen = new Set<string>();
    const add = (name: string, via: DeclarationVia) => { if (!seen.has(name)) { seen.add(name); out.push({ name, file: rel, line, via }); } };
    if (/>>?|\btee\b/.test(raw)) for (const m of raw.matchAll(new RegExp(`(?<![\\w$])(${UPPER_KEY})=`, "g"))) add(m[1], "workflow-write");
    for (const m of raw.matchAll(new RegExp(`(?:^|\\s)(?:-e|--env|--build-arg)\\s+["']?(${UPPER_KEY})(?=[="'\\s]|$)`, "g"))) add(m[1], "workflow-write");
    // a helper given the name and its own value: `upsert_env "$F" KEY "$KEY"` / `set KEY "${{ secrets.KEY }}"`
    for (const m of raw.matchAll(new RegExp(`(?<![\\w$])(${UPPER_KEY})\\s+["']?\\$\\{?(?:\\{\\s*(?:secrets|vars)\\.)?(${UPPER_KEY})\\b`, "g"))) if (m[1] === m[2]) add(m[1], "workflow-write");
    const step = new RegExp(`^\\s*(?:-\\s+)?(?:export\\s+)?(${UPPER_KEY})=`).exec(raw);
    if (step && !/:\s/.test(raw.split("=")[0])) add(step[1], "workflow-step");
    // the literal each line sets, where the value policy keeps it
    for (const r of out) if (r.file === rel && r.line === line && r.value === undefined && (r.via === "workflow-write" || r.via === "workflow-step")) Object.assign(r, valueAfter(r.name, raw, new RegExp(`(?<![\\w$])${r.name}=`)));
  }
}

/** A compose service's `environment:`: a map, or a list of `KEY=value` and
 *  bare `KEY` (the host's value passed through). */
function composeEnv(file: string, src: YamlSource, doc: Document.Parsed, out: EnvDeclarationRecord[]): void {
  for (const svc of entries(src, doc, get(src, doc, doc.contents, "services")?.value)) {
    const env = get(src, doc, svc.value, "environment")?.value;
    for (const e of entries(src, doc, env)) {
      if (!KEY.test(e.key)) continue;
      const v = str(e.value), kept = v !== null ? keptValue(e.key, v) : undefined;
      out.push({ name: e.key, file, line: e.line, via: "compose", ...(kept !== undefined ? { value: kept } : {}) });
    }
    for (const item of items(src, doc, env)) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/s.exec(str(item) ?? "");
      if (!m) continue;
      const kept = m[2] !== undefined ? keptValue(m[1], m[2]) : undefined;
      out.push({ name: m[1], file, line: src.lineOf(item), via: "compose", ...(kept !== undefined ? { value: kept } : {}) });
    }
  }
}

/** Every `env:` list of `{name, value | valueFrom}` in a manifest, wherever it
 *  sits (containers, init containers, a CronJob's template). */
function k8sEnv(file: string, src: YamlSource, doc: Document.Parsed, n: YamlNode, out: EnvDeclarationRecord[], depth = 0): void {
  if (depth > 14) return;
  for (const e of entries(src, doc, n)) {
    if (e.key === "env") {
      for (const item of items(src, doc, e.value)) {
        const name = get(src, doc, item, "name");
        const key = str(name?.value);
        if (!key || !KEY.test(key)) continue;
        const v = str(get(src, doc, item, "value")?.value);
        const from = get(src, doc, get(src, doc, item, "valueFrom")?.value, "secretKeyRef") ? "secret" : get(src, doc, get(src, doc, item, "valueFrom")?.value, "configMapKeyRef") ? "var" : undefined;
        const kept = v !== null ? keptValue(key, v) : undefined;
        out.push({ name: key, file, line: name!.line, via: "k8s", ...(from ? { from } as const : {}), ...(kept !== undefined ? { value: kept } : {}) });
      }
    } else k8sEnv(file, src, doc, e.value, out, depth + 1);
    for (const item of items(src, doc, e.value)) k8sEnv(file, src, doc, item, out, depth + 1);
  }
}

function workflowFiles(root: string): string[] {
  const dir = path.join(root, ".github", "workflows");
  try { return fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => path.join(dir, f)); } catch { return []; }
}

export function readEnvDeclarations(root: string): EnvDeclarationRecord[] {
  const out: EnvDeclarationRecord[] = [];
  const rel = (full: string) => path.relative(root, full).split(path.sep).join("/");
  // 2026-11-04: every pm2 process file, by its name or because a command starts it (run_starts.ts)
  const pm2 = pm2Files(root);
  for (const full of manifestFiles(root)) {
    const name = path.basename(full);
    const lines = readLines(full);
    if (!lines) continue;
    const file = rel(full);
    if (/^\.env\./.test(name)) {
      lines.forEach((raw, i) => {
        const m = /^\s*#?\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(raw);
        if (m) out.push({ name: m[1], file, line: i + 1, via: "env-template", ...valueAfter(m[1], raw, /=/) });
      });
    } else if (/compose[\w.-]*\.ya?ml$/i.test(name)) {
      const src = readYaml(lines.join("\n"));
      if (src.docs[0] && !src.failed) composeEnv(file, src, src.docs[0], out);
    } else if (/Dockerfile/.test(name)) {
      lines.forEach((raw, i) => {
        const env = /^\s*ENV\s+(.+)$/i.exec(raw);
        if (env) {
          const pairs = env[1].includes("=") ? [...env[1].matchAll(/(?:^|\s)([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|\S*)/g)].map((m) => [m[1], m[2]]) : [[env[1].trim().split(/\s+/)[0], env[1].trim().split(/\s+/).slice(1).join(" ")]];
          for (const [n, v] of pairs) if (KEY.test(n)) { const kept = keptValue(n, v); out.push({ name: n, file, line: i + 1, via: "dockerfile", ...(kept !== undefined ? { value: kept } : {}) }); }
        }
        const arg = /^\s*ARG\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(raw);
        if (arg) out.push({ name: arg[1], file, line: i + 1, via: "build-arg" });
      });
    } else if (/\.service$/.test(name)) {
      lines.forEach((raw, i) => {
        const m = /^\s*Environment=(.+)$/.exec(raw);
        if (m) for (const e of m[1].matchAll(/(?:^|\s)"?([A-Za-z_][A-Za-z0-9_]*)=([^"\s]*)/g)) { const kept = keptValue(e[1], e[2]); out.push({ name: e[1], file, line: i + 1, via: "systemd", ...(kept !== undefined ? { value: kept } : {}) }); }
      });
    } else if (pm2.has(file)) {
      pm2Env(file, lines, out);
    } else if (/\.ya?ml$/.test(name) && !/(^|\/)\.github\/workflows\//.test(file)) {
      const src = readYaml(lines.join("\n"));
      if (!src.failed && src.docs.length) { for (const doc of src.docs) k8sEnv(file, src, doc, doc.contents, out); continue; }
      // a Helm template is not YAML until it is rendered: read by lines, as before
      for (const k of yamlBlockKeys(lines, /^\s*env:\s*$/, /^\s*-\s*name:\s*["']?([A-Za-z_][A-Za-z0-9_]*)/)) {
        // `value:` on the item's next line
        const next = lines[k.line] ?? "";
        out.push({ name: k.name, file, line: k.line, via: "k8s", ...(/^\s*value:/.test(next) ? valueAfter(k.name, next, /value:/) : {}) });
      }
    }
  }
  for (const full of workflowFiles(root)) {
    const lines = readLines(full);
    const wf = lines ? readCiWorkflow(rel(full), lines.join("\n")) : null;
    if (wf) readWorkflow(rel(full), wf, out);
  }
  return out;
}
