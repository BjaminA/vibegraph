// M-ARCH.4 (PLAN-M-ARCH.md) — what the DEPLOYMENT says, read deterministically.
//
// The deployment/trust grouping of an architecture (which host, which region,
// which network, which process manager) is not in the code; it is in compose
// files, Dockerfiles, k8s manifests, terraform, pm2 ecosystems, Procfiles,
// systemd units and `.env.example`. This reader turns those into FACTS, one
// per line, each with its file:line — the evidence a model's grouping
// proposal must cite (src/server/arch_propose.ts), and the thing a person
// checks it against.
//
// Every fact keeps its file:line. This was LINE-ORIENTED "on purpose, not a
// YAML parser: a parser returns a tree with the line numbers gone"; since
// 2026-10-30 compose files, workflows and Kubernetes manifests are read with
// one that keeps them (yaml_source.ts, ci_steps.ts), so flow lists, long-form
// ports, map-form networks and depends_on, list-form commands and `<<` merges
// are read too. A compose file or workflow that does not parse gives no facts
// (its own tool would refuse it); a manifest that does not parse, a Helm
// template, is read by lines as before. `.env` itself is NEVER read: only the
// committed example files.

import * as fs from "fs";
import * as path from "path";
import { projectIgnore } from "./project_ignore.ts";
import { entries, get, items, readYaml, str, type YamlNode, type YamlSource } from "./yaml_source.ts";
import { readCiWorkflow } from "./ci_steps.ts";
import { commandBearing, isPm2EcosystemName, isPm2ProcessFile, startsIn } from "./run_starts.ts";
import type { Document } from "yaml";

export interface InfraFact {
  file: string;
  line: number;
  kind: "service" | "image" | "port" | "network" | "depends_on" | "command" | "base-image" | "expose"
    | "k8s" | "resource" | "pm2-app" | "process" | "env" | "exec"
    // RC3 (2026-10-22): a platform deploy file and what it runs; a workflow step
    | "deploy" | "step"
    // 2026-11-03 (M-DECLARED.4): a schedule: pm2 cron_restart, a CronJob, a timer, a workflow's cron
    | "schedule";
  name: string;
  detail?: string;
}

const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "target", "venv", ".venv", "__pycache__", ".vibegraph", "coverage"]);
const MAX_FACTS = 400;
const MAX_DEPTH = 5;

/** The deployment manifests under `root` (env_declarations.ts reads them too). */
export function manifestFiles(root: string): string[] { return scanDeploy(root).files; }

/** 2026-11-04: the pm2 process files under `root`, as rel paths: an ecosystem
 *  file by its name, and any file a command hands pm2 that declares `apps`
 *  (`pm2 start process.json`), whatever it is called (run_starts.ts). */
export function pm2Files(root: string): ReadonlySet<string> { return scanDeploy(root).pm2; }

interface DeployScan { files: string[]; pm2: Set<string> }
const SCAN_MS = 5000;
const scans = new Map<string, { at: number; scan: DeployScan }>();

/** One walk per root, shared by every reader for a few seconds: the
 *  manifests by name, and the pm2 files the commands start. */
function scanDeploy(root: string): DeployScan {
  const hit = scans.get(root);
  if (hit && Date.now() - hit.at < SCAN_MS) return hit.scan;
  const files: string[] = [], all = new Set<string>(), commands: string[] = [];
  const relOf = (full: string) => path.relative(root, full).split(path.sep).join("/");
  walk(root, (full, name) => {
    const rel = relOf(full);
    all.add(rel);
    if (isManifestName(name, full)) files.push(full);
    if (commandBearing(rel)) commands.push(rel);
  });
  const read = (rel: string) => { try { const f = path.join(root, rel); return fs.statSync(f).size > 256 * 1024 ? "" : fs.readFileSync(f, "utf-8"); } catch { return ""; } };
  const pm2 = new Set(files.map(relOf).filter((rel) => isPm2EcosystemName(path.posix.basename(rel))));
  const texts = commands.map((rel) => ({ rel, text: read(rel), fromDir: rel.startsWith(".github/") ? "" : undefined }));
  for (const s of startsIn(texts, all)) {
    if (pm2.has(s.target) || !isPm2ProcessFile(s, read(s.target))) continue;
    pm2.add(s.target);
    files.push(path.join(root, s.target));
  }
  const scan = { files, pm2 };
  scans.set(root, { at: Date.now(), scan });
  return scan;
}

function walk(root: string, visit: (full: string, name: string) => void): void {
  // RC3 (2026-10-22) — what the project's .vibegraphignore names is not its
  // deployment either: an archived copy's deploy files were read as current
  const ig = projectIgnore(root);
  const relOf = (full: string) => path.relative(root, full).split(path.sep).join("/");
  const go = (dir: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !(e.name.startsWith(".") && e.name !== ".github") && !ig.skipDir(relOf(full))) go(full, depth + 1);
      } else if (e.isFile() && !ig.skipFile(relOf(full))) visit(full, e.name);
    }
  };
  go(root, 0);
}

function isManifestName(name: string, full: string): boolean {
  if (/^(docker-)?compose[\w.-]*\.ya?ml$/i.test(name)) return true;
  if (/^Dockerfile([.\w-]*)?$/.test(name) || /\.Dockerfile$/.test(name)) return true;
  if (/\.tf$/.test(name)) return true;
  if (isPm2EcosystemName(name)) return true;
  if (name === "Procfile") return true;
  if (/\.(service|timer)$/.test(name)) return true;
  if (/^\.env\.(example|sample|template)$/.test(name)) return true;
  // RC3 — platform deploy files and CI workflows (the platform that reads each: service_tables.ts DEPLOY_FILES)
  if (/^(wrangler\.(toml|jsonc?)|vercel\.json|netlify\.toml|fly\.toml)$/.test(name)) return true;
  if (/\.ya?ml$/.test(name) && /(^|[\\/])\.github[\\/]workflows[\\/]/.test(full)) return true;
  if (/\.ya?ml$/.test(name) && /(^|[\\/])(k8s|kubernetes|deploy|manifests|helm|charts)([\\/]|$)/.test(full)) return true;
  return false;
}

const unq = (s: string) => s.trim().replace(/^["']|["']$/g, "");

/** A list's items, or a mapping's keys (`networks:` / `depends_on:` take either form). */
function namesIn(src: YamlSource, doc: Document.Parsed, n: YamlNode): Array<{ name: string; line: number }> {
  const listed = items(src, doc, n).map((x) => ({ name: str(x), line: src.lineOf(x) })).filter((x): x is { name: string; line: number } => !!x.name);
  return listed.length ? listed : entries(src, doc, n).map((e) => ({ name: e.key, line: e.line }));
}

function readCompose(rel: string, text: string, out: InfraFact[]): void {
  const src = readYaml(text);
  const doc = src.docs[0];
  if (!doc || src.failed) return;
  for (const svc of entries(src, doc, get(src, doc, doc.contents, "services")?.value)) {
    const service = svc.key;
    out.push({ file: rel, line: svc.line, kind: "service", name: service });
    for (const e of entries(src, doc, svc.value)) {
      const v = str(e.value);
      if (e.key === "image" && v) out.push({ file: rel, line: e.line, kind: "image", name: service, detail: v });
      else if (e.key === "command" || e.key === "entrypoint") {
        const cmd = v ?? items(src, doc, e.value).map(str).filter((x) => x !== null).join(" ");
        if (cmd) out.push({ file: rel, line: e.line, kind: "command", name: service, detail: cmd.slice(0, 160) });
      } else if (e.key === "build") {
        const context = v ?? str(get(src, doc, e.value, "context")?.value);
        if (context) out.push({ file: rel, line: e.line, kind: "image", name: service, detail: `build ${context}` });
      } else if (e.key === "ports") {
        for (const p of items(src, doc, e.value)) {
          // short form `"8080:80"`, or long form `{target: 80, published: 8080}`
          const short = str(p);
          const target = str(get(src, doc, p, "target")?.value), published = str(get(src, doc, p, "published")?.value);
          const detail = short ?? (target ? (published ? `${published}:${target}` : target) : null);
          if (detail) out.push({ file: rel, line: src.lineOf(p), kind: "port", name: service, detail });
        }
      } else if (e.key === "networks" || e.key === "depends_on") {
        for (const x of namesIn(src, doc, e.value)) out.push({ file: rel, line: x.line, kind: e.key === "networks" ? "network" : "depends_on", name: service, detail: x.name });
      }
    }
  }
}

function readDockerfile(rel: string, lines: string[], out: InfraFact[]): void {
  lines.forEach((raw, i) => {
    const m = /^\s*(FROM|EXPOSE|CMD|ENTRYPOINT)\s+(.+)$/i.exec(raw);
    if (!m) return;
    const k = m[1].toUpperCase();
    const kind = k === "FROM" ? "base-image" : k === "EXPOSE" ? "expose" : "command";
    out.push({ file: rel, line: i + 1, kind, name: path.basename(rel), detail: m[2].trim().slice(0, 160) });
  });
}

function readK8s(rel: string, text: string, out: InfraFact[]): void {
  const src = readYaml(text);
  // a Helm template is not YAML until it is rendered: read by lines, as before
  if (src.failed || !src.docs.length) return readK8sLines(rel, text.split(/\r?\n/), out);
  for (const doc of src.docs) {
    const kind = str(get(src, doc, doc.contents, "kind")?.value);
    const name = get(src, doc, get(src, doc, doc.contents, "metadata")?.value, "name");
    if (kind && name && str(name.value)) out.push({ file: rel, line: src.lineOf(name.value as never), kind: "k8s", name: str(name.value)!, detail: kind });
    // 2026-11-03 (M-DECLARED.4): a CronJob runs on its spec's schedule
    const sched = kind === "CronJob" ? get(src, doc, get(src, doc, doc.contents, "spec")?.value, "schedule") : undefined;
    if (sched && name && str(sched.value)) out.push({ file: rel, line: src.lineOf(sched.value as never), kind: "schedule", name: str(name.value)!, detail: `cron ${str(sched.value)}` });
  }
}

function readK8sLines(rel: string, lines: string[], out: InfraFact[]): void {
  let kind: string | null = null;
  let inMeta = false;
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (t === "---") { kind = null; inMeta = false; return; }
    const k = /^kind:\s*(\w+)/.exec(raw);
    if (k) { kind = k[1]; return; }
    if (/^metadata:\s*$/.test(raw)) { inMeta = true; return; }
    const n = /^\s{2}name:\s*(.+)$/.exec(raw);
    if (inMeta && kind && n) { out.push({ file: rel, line: i + 1, kind: "k8s", name: unq(n[1]), detail: kind }); inMeta = false; }
  });
}

function readTerraform(rel: string, lines: string[], out: InfraFact[]): void {
  lines.forEach((raw, i) => {
    const m = /^\s*resource\s+"([^"]+)"\s+"([^"]+)"/.exec(raw);
    if (m) out.push({ file: rel, line: i + 1, kind: "resource", name: m[2], detail: m[1] });
  });
}

function readPm2(rel: string, lines: string[], out: InfraFact[]): void {
  let current: string | null = null;
  // a key may be quoted (a process file in JSON: `"name": "web"`)
  lines.forEach((raw, i) => {
    const n = /\bname["']?\s*:\s*["'`]([^"'`]+)["'`]/.exec(raw);
    if (n) { current = n[1]; out.push({ file: rel, line: i + 1, kind: "pm2-app", name: current }); }
    const s = /\bscript["']?\s*:\s*["'`]([^"'`]+)["'`]/.exec(raw);
    if (s && current) out.push({ file: rel, line: i + 1, kind: "exec", name: current, detail: s[1] });
    // 2026-11-03 (M-DECLARED.4): pm2 restarts the app on a schedule
    const c = /\bcron_restart["']?\s*:\s*["'`]([^"'`]+)["'`]/.exec(raw);
    if (c && current) out.push({ file: rel, line: i + 1, kind: "schedule", name: current, detail: `cron ${c[1]}` });
  });
}

function readProcfile(rel: string, lines: string[], out: InfraFact[]): void {
  lines.forEach((raw, i) => {
    const m = /^([\w-]+):\s*(.+)$/.exec(raw.trim());
    if (m) out.push({ file: rel, line: i + 1, kind: "process", name: m[1], detail: m[2].slice(0, 160) });
  });
}

function readSystemd(rel: string, lines: string[], out: InfraFact[]): void {
  lines.forEach((raw, i) => {
    const m = /^ExecStart=(.+)$/.exec(raw.trim());
    if (m) out.push({ file: rel, line: i + 1, kind: "exec", name: path.basename(rel, ".service"), detail: m[1].slice(0, 160) });
    // 2026-11-03 (M-DECLARED.4): a timer runs its unit (same name unless `Unit=`) on a schedule
    const t = /^(OnCalendar|OnBootSec|OnUnitActiveSec)=(.+)$/.exec(raw.trim());
    if (t && rel.endsWith(".timer")) out.push({ file: rel, line: i + 1, kind: "schedule", name: path.basename(rel, ".timer"), detail: `${t[1]} ${t[2].trim()}`.slice(0, 160) });
  });
}

/** RC3 — a platform deploy file: the file itself, and the entry or command it
 *  names (wrangler `main`, Netlify / Vercel / Fly build commands and functions). */
function readDeployFile(rel: string, lines: string[], out: InfraFact[]): void {
  const name = path.basename(rel);
  out.push({ file: rel, line: 1, kind: "deploy", name });
  lines.forEach((raw, i) => {
    const m = /^\s*"?(main|command|functions|publish|dockerfile|build_command|buildCommand|outputDirectory|release_command)"?\s*[:=]\s*"([^"]+)"/.exec(raw);
    if (m) out.push({ file: rel, line: i + 1, kind: "deploy", name, detail: `${m[1]} ${m[2]}`.slice(0, 160) });
  });
}

/** RC3: a CI workflow's steps, each action it uses (a reusable workflow
 *  at a job's level too) and each line of each command it runs (ci_steps.ts). */
function readWorkflow(rel: string, text: string, out: InfraFact[]): void {
  const wf = readCiWorkflow(rel, text);
  if (!wf) return;
  const facts: InfraFact[] = [];
  for (const s of wf.schedules) facts.push({ file: rel, line: s.line, kind: "schedule", name: path.basename(rel), detail: `cron ${s.cron}` });
  for (const job of wf.jobs) {
    if (job.uses) facts.push({ file: rel, line: job.usesLine!, kind: "step", name: "uses", detail: job.uses.slice(0, 160) });
    for (const step of job.steps) {
      if (step.uses) facts.push({ file: rel, line: step.usesLine!, kind: "step", name: "uses", detail: step.uses.slice(0, 160) });
      // a shell comment runs nothing: a commented-out `docker push` is not a service
      for (const l of step.run?.lines ?? []) if (l.text.trim() && !l.text.trim().startsWith("#")) facts.push({ file: rel, line: l.line, kind: "step", name: "run", detail: l.text.trim().slice(0, 160) });
    }
  }
  out.push(...facts.sort((a, b) => a.line - b.line));
}

/** Only keys that name WHERE something runs or connects: hosts, URLs,
 *  ports, relays, regions, databases. Example files are committed and
 *  non-secret by convention; the value is kept only when it looks like an
 *  address, never a token. */
const ENV_KEY = /(URL|URI|HOST|PORT|DSN|ENDPOINT|RELAY|REGION|DATABASE|BUCKET|QUEUE|TOPIC|ADDR|DID)/i;
/** 2026-09-24 — keys that name a DIRECTORY (`CACHE_ROOT=./output_cache`):
 *  a shared file store is architecture too (arch_stores.ts). The value is
 *  kept only when it is shaped like a relative path. */
const DIR_KEY = /(_DIR|_ROOT|_PATH|FOLDER|CACHE)$|^(CACHE|DATA|OUTPUT|UPLOAD)/i;
function readEnvExample(rel: string, lines: string[], out: InfraFact[]): void {
  lines.forEach((raw, i) => {
    const m = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (!m) return;
    const v = unq(m[2]);
    if (!ENV_KEY.test(m[1])) {
      if (DIR_KEY.test(m[1]) && /^(\.{1,2}\/)?[A-Za-z_][\w.-]*(\/[\w.-]+)*\/?$/.test(v)) {
        out.push({ file: rel, line: i + 1, kind: "env", name: m[1], detail: v.slice(0, 120) });
      }
      return;
    }
    const addressLike = /^(https?|wss?|postgres(ql)?|mysql|redis|amqp|grpc|did):/i.test(v) || /^[\w.-]+:\d+$/.test(v) || /^\d+$/.test(v);
    out.push({ file: rel, line: i + 1, kind: "env", name: m[1], ...(addressLike ? { detail: v.slice(0, 120) } : {}) });
  });
}

/** One manifest's facts (RC3: the service inventory reads every deploy file
 *  and workflow this way, so the cap below never drops a platform). */
export function readManifest(root: string, rel: string): InfraFact[] {
  const facts: InfraFact[] = [];
  const full = path.join(root, rel);
  let text: string;
  try {
    if (fs.statSync(full).size > 256 * 1024) return facts;
    text = fs.readFileSync(full, "utf-8");
  } catch { return facts; }
  readInto(rel, text, path.basename(full), facts, pm2Files(root).has(rel));
  return facts;
}

/** Every infrastructure fact under `root`, capped, in file order; `files`
 *  lists every manifest found, past the cap too. */
export function readInfraManifests(root: string): { facts: InfraFact[]; files: string[]; truncated: boolean } {
  const facts: InfraFact[] = [];
  const rels = manifestFiles(root).map((full) => path.relative(root, full).split(path.sep).join("/"));
  let truncated = false;
  for (const rel of rels) {
    if (truncated) break;
    facts.push(...readManifest(root, rel));
    if (facts.length > MAX_FACTS) { facts.length = MAX_FACTS; truncated = true; }
  }
  return { facts, files: rels, truncated };
}

function readInto(rel: string, text: string, name: string, facts: InfraFact[], pm2 = false): void {
    const lines = text.split(/\r?\n/);
    // a pm2 process file by its name, or one a command hands pm2 (pm2Files)
    if (pm2 || isPm2EcosystemName(name)) readPm2(rel, lines, facts);
    else if (/compose[\w.-]*\.ya?ml$/i.test(name)) readCompose(rel, text, facts);
    else if (/Dockerfile/.test(name)) readDockerfile(rel, lines, facts);
    else if (/\.tf$/.test(name)) readTerraform(rel, lines, facts);
    else if (name === "Procfile") readProcfile(rel, lines, facts);
    else if (/\.(service|timer)$/.test(name)) readSystemd(rel, lines, facts);
    else if (/^\.env\./.test(name)) readEnvExample(rel, lines, facts);
    else if (/^(wrangler\.|vercel\.json|netlify\.toml|fly\.toml)/.test(name)) readDeployFile(rel, lines, facts);
    else if (/(^|\/)\.github\/workflows\//.test(rel)) readWorkflow(rel, text, facts);
    else if (/\.ya?ml$/.test(name)) readK8s(rel, text, facts);
}

// readEnvDeclarations moved to env_declarations.ts (2026-10-17), which reads
// deploy workflows, Dockerfiles, systemd, pm2 and k8s as well.

export function factCitation(f: InfraFact): string {
  return `${f.file}:${f.line}`;
}
