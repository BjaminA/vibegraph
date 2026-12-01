// ONE FINDING FORMAT (2026-10-23, from a field review: the untrusted-input
// pass, coverage, the services, the specs and the architecture each produced
// good facts, and the prompt hook, the inbox and `check` read them apart. The
// hook ranked by name match and fitted contracts to a length limit, so a risk
// could lose to a description).
//
// Every producer's result becomes the same record: a subject (file, node, the
// threads it is on), a severity, one title line, evidence lines and, where
// there is one, the rule a person could state to keep it. Consumers read one
// list: the prompt hook sends a routed thread's open findings BEFORE its
// contract and never cuts one for length. Webview-safe: data and formatting.

export type FindingProducer = "dataflow" | "exposure" | "untested" | "keyed-state" | "drift" | "runs-in" | "data-zones" | "missing-import";
export interface Finding {
  /** stable across runs: the producer and its subject */
  id: string;
  producer: FindingProducer;
  severity: "high" | "review" | "info";
  title: string;
  subject: { file: string; line?: number | null; nodeId?: string; threads: string[] };
  evidence: string[];
  suggestedRule?: string;
}

interface DataflowLike {
  findings: Array<{
    kind: string; role?: string; severity: "high" | "review" | "info"; note?: string; upstream?: { caller: string; entry: string; via: string[] };
    source: { what: string; caller?: string };
    sink: { file: string; nodeId: string; line: number | null; text: string; fn: string };
    path: string[]; guard: string | null; entryPointIds: string[];
    secondOrder?: { from: string; line: number | null };
  }>;
}
interface ExposureLike { findings: Array<{ severity: "high" | "review"; file: string; line: number | null; why: string[]; suggestedRule: string; listener: { framework: string; process?: { label: string } } }> }
interface ThreadLike { entryPointId?: string | null; filesReached?: string[] }

const ROLE_WORDS: Record<string, string> = {
  "shell-command": "a shell command", "exec-args": "a command's arguments", "sql-text": "SQL query text", eval: "code evaluation",
  "egress-url": "an outbound request's URL", "fs-path": "a file path", "render-markup": "markup a browser renders", "redirect-location": "a redirect's location",
};

export function fromDataflow(r: DataflowLike): Finding[] {
  return r.findings.map((f) => ({
    id: `dataflow:${f.sink.file}:${f.sink.line ?? 0}:${f.role ?? f.kind}`,
    producer: "dataflow" as const,
    severity: f.severity,
    title: `${f.upstream ? `${f.upstream.caller}'s input, through ${f.upstream.via.length - 1} hop${f.upstream.via.length === 2 ? "" : "s"},` : f.source.caller ? `${f.source.caller}'s input` : "untrusted input"} reaches ${ROLE_WORDS[f.role ?? ""] ?? f.kind} in ${f.sink.fn}${f.guard ? " (a check on the way: verify it)" : " with nothing in between"}`,
    subject: { file: f.sink.file, line: f.sink.line, nodeId: f.sink.nodeId, threads: f.entryPointIds },
    evidence: [
      `\`${f.sink.text.replace(/\s+/g, " ").slice(0, 100)}\` (${f.sink.file}${f.sink.line ? `:${f.sink.line}` : ""}) from ${f.source.what}`,
      ...(f.upstream ? [`run from ${f.upstream.entry} (${f.upstream.caller}): ${f.upstream.via.join(" → ")}`] : []),
      ...(f.severity === "info" && !f.upstream ? ["only whoever runs the command reaches it: nothing less trusted runs its entry point"] : []),
      ...(f.note ? [f.note] : []),
      ...(f.secondOrder ? [`also read from \`${f.secondOrder.from}\` (line ${f.secondOrder.line ?? "?"}), which is not followed`] : []),
    ],
  }));
}

export function fromExposure(r: ExposureLike, threads: readonly ThreadLike[]): Finding[] {
  return r.findings.map((f) => ({
    id: `exposure:${f.file}:${f.line ?? 0}`,
    producer: "exposure" as const,
    severity: f.severity,
    title: `${f.listener.process ? `${f.listener.process.label} (the ${f.listener.framework} server)` : `the ${f.listener.framework} server`} is exposed beyond loopback, reaches something privileged, and has no authentication guard before (some of) its handlers`,
    subject: { file: f.file, line: f.line, threads: threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(f.file)).map((t) => t.entryPointId!) },
    evidence: f.why,
    suggestedRule: f.suggestedRule,
  }));
}

interface KeyedLike { file: string; line: number | null; fn: string; state: string; key: string; keyKind: string; identity: { name: string; via: string; line: number | null } }

/** Shared state keyed by a constant or the request while a verified identity
 *  is in scope (src/server/keyed_state.ts): a cross-tenant leak candidate. */
export function fromKeyedState(fs: readonly KeyedLike[], threads: readonly ThreadLike[]): Finding[] {
  return fs.map((f) => ({
    id: `keyed-state:${f.file}:${f.fn}:${f.state}`,
    producer: "keyed-state" as const,
    severity: "high" as const,
    title: `\`${f.state}\` is shared across requests and keyed by ${f.keyKind === "constant" ? "a constant" : "what the request sends"}, not by the verified caller (${f.identity.name})`,
    subject: { file: f.file, line: f.line, threads: threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(f.file)).map((t) => t.entryPointId!) },
    evidence: [`keyed by \`${f.key}\` in ${f.fn} (${f.file}${f.line ? `:${f.line}` : ""}); \`${f.identity.name}\` comes from \`${f.identity.via}\` (line ${f.identity.line ?? "?"})`, f.keyKind === "constant" ? "every caller shares one entry" : "a caller can name another caller's entry"],
    suggestedRule: `every read and write of ${f.state} is keyed by the verified caller`,
  }));
}

/** What a host runs against what the code and the deploys say (src/server/
 *  host_observed.ts), from the observation `host` saved at `at`. */
export function fromHost(fs: ReadonlyArray<{ severity: "high" | "review"; kind: string; title: string; evidence: string[]; file?: string }>, at: string, threads: readonly ThreadLike[]): Finding[] {
  return fs.map((f) => ({
    id: `drift:${f.kind}:${f.file ?? f.title.slice(0, 40)}`,
    producer: "drift" as const,
    severity: f.severity,
    title: f.title,
    subject: { file: f.file ?? "", threads: f.file ? threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(f.file!)).map((t) => t.entryPointId!) : [] },
    evidence: [...f.evidence, `observed on the host at ${at} (\`vibegraph-knowledge host\` reads it again)`],
  }));
}

/** Where code runs (src/server/runs_in_findings.ts): a server-only module
 *  imported from the browser, a server variable read there, a public secret. */
export function fromRunsIn(fs: ReadonlyArray<{ kind: string; severity: "high" | "review"; file: string; line: number | null; title: string; evidence: string[] }>, threads: readonly ThreadLike[]): Finding[] {
  return fs.map((f) => ({
    id: `runs-in:${f.kind}:${f.file}:${f.line ?? 0}`,
    producer: "runs-in" as const,
    severity: f.severity,
    title: f.title,
    subject: { file: f.file, line: f.line, threads: threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(f.file)).map((t) => t.entryPointId!) },
    evidence: f.evidence,
  }));
}

/** A zone's writers and readers (src/server/zone_checks.ts): more than one
 *  writing process, writers that disagree on its shape, a reader expecting a
 *  shape a writer does not produce. */
export function fromZones(fs: ReadonlyArray<{ kind: string; severity: "high" | "review" | "info"; zone: string; file: string; line: number; title: string; evidence: string[] }>, threads: readonly ThreadLike[]): Finding[] {
  return fs.map((f) => ({
    id: `data-zones:${f.kind}:${f.zone}:${f.file}:${f.line}`,
    producer: "data-zones" as const,
    severity: f.severity,
    title: f.title,
    subject: { file: f.file, line: f.line, threads: threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(f.file)).map((t) => t.entryPointId!) },
    evidence: f.evidence,
    ...(f.kind === "multi-writer" ? { suggestedRule: `{"rule":"writers-only","zone":"${f.zone}","files":["<the one file that may write it>"]}` } : {}),
    // 2026-10-29: a store written from the browser is kept on the server by one rule
    ...(f.kind === "browser-write" ? { suggestedRule: `{"rule":"writers-only","zone":"${f.zone}","runsIn":"server"}` } : {}),
  }));
}

/** A relative import that names no file in the tree (src/server/missing_imports.ts). */
export function fromMissingImports(ms: ReadonlyArray<{ file: string; spec: string; line: number }>, threads: readonly ThreadLike[], programs: ReadonlySet<string>): Finding[] {
  const byFile = new Map<string, Array<{ spec: string; line: number }>>();
  for (const m of ms) byFile.set(m.file, [...(byFile.get(m.file) ?? []), m]);
  return [...byFile].map(([file, xs]) => ({
    id: `missing-import:${file}`,
    producer: "missing-import" as const,
    severity: "review" as const,
    title: `${file} imports ${xs.length === 1 ? `\`${xs[0].spec}\`, which is` : `${xs.length} modules that are`} not in the tree${programs.has(file) ? ": it cannot start" : ""}`,
    subject: { file, line: xs[0].line, threads: threads.filter((t) => t.entryPointId && (t.filesReached ?? []).includes(file)).map((t) => t.entryPointId!) },
    evidence: xs.slice(0, 6).map((x) => `\`${x.spec}\` (line ${x.line})`),
  }));
}

/** A route, tool or handler an outside caller reaches that no test reaches at
 *  all (test_reach.ts `testReach`: direct and partial both empty). */
export function fromUntested(testedBy: ReadonlyMap<string, { direct: string[]; partial: unknown[] }>, entryPoints: ReadonlyArray<{ id: string; kind?: string; file?: string; framework?: string | null }>): Finding[] {
  return entryPoints
    .filter((e) => e.kind === "route" && e.file)
    .filter((e) => { const t = testedBy.get(e.id); return t && !t.direct.length && !t.partial.length; })
    .map((e) => ({
      id: `untested:${e.id}`, producer: "untested" as const, severity: "info" as const,
      title: `no discovered test reaches ${e.framework === "mcp" ? "this tool" : "this route"} (${e.id})`,
      subject: { file: e.file!, threads: [e.id] },
      evidence: ["a change here is checked by nothing that runs it"],
    }));
}

const RANK = { high: 0, review: 1, info: 2 } as const;

/** The findings on any of these threads, worst first. */
export function findingsOn(all: readonly Finding[], threads: ReadonlySet<string>): Finding[] {
  return all.filter((f) => f.subject.threads.some((t) => threads.has(t))).sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id));
}

/** The block a hooked session reads before any contract. */
export function formatFindingsBlock(fs: readonly Finding[], max = 8): string | null {
  if (!fs.length) return null;
  const shown = fs.slice(0, max);
  return [
    `## Open findings on the code this prompt is about (${fs.length}; derived, a place to look, not a verdict)`,
    ...shown.flatMap((f) => [`- [${f.severity.toUpperCase()}] ${f.title}`, ...f.evidence.slice(0, 2).map((e) => `  ${e}`), ...(f.suggestedRule ? [`  a rule that would keep it: ${f.suggestedRule}`] : [])]),
    ...(fs.length > shown.length ? [`- … ${fs.length - shown.length} more: \`vibegraph-knowledge findings\``] : []),
  ].join("\n");
}
