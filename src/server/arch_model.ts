// M-ARCH.1 (PLAN-M-ARCH.md) — the DERIVED architecture model.
//
// Archify's picture is a dozen boxes grouped by where they run, with every
// arrow saying what crosses it; its agent authors all of it. This module
// builds the same picture's deterministic stratum from what the envelope
// already says, and nothing else:
//
//   * a CLUSTER is the set of entry points sharing a family (the framework
//     that makes them entries: Next routes and pages are a web app, MCP tool
//     registrations an MCP server, shell/node/command scripts the script
//     quiver, argparse CLIs a pipeline) and a PACKAGE ROOT (the nearest
//     directory with a manifest). Not a graph community: a family is a
//     framework's own contract, a root is a directory someone deploys.
//   * a TOOL node is a stack tool whose role is a boundary (db, cache,
//     queue, platform, model API, HTTP client, agent protocol, cloud,
//     remote — and `unknown`, named rather than hidden) that some cluster's
//     thread actually CALLS.
//   * an EDGE aggregates what the threads say: the hops between clusters
//     (http, command, tool — src/server/crossings.ts) and the boundaries
//     from a cluster's threads to a tool (the contract's attributions). Its
//     protocol is read from the fact (src/shared/arch_protocol.ts); its refs
//     are the call sites, which are also edit addresses.
//
// Pure: inputs in, record out. Contracts are INJECTED (`contractFor`) so the
// server and the export compute them the way they already do.

import { languageForPath } from "../shared/languages.ts";
import {
  BOUNDARY_ROLES, EXEC_TOOLS, NON_CARRIERS, ROLE_CATEGORY, commandProtocol, isBrokerCarrier, toolProtocol, type ArchCategory, type CommandCarrier,
} from "../shared/arch_protocol.ts";
import { fileOpProtocol } from "./file_ops.ts";
import { brokerSet, handedArg, type BrokerLeg } from "./arch_brokers.ts";
import { helperReading } from "./broker_helpers.ts";
import { handedOn } from "./handed_scripts.ts";
import { ROLE_LABEL, jstsPackageName, pythonToolName, type StackRole } from "../shared/stack_taxonomy.ts";
import { cloudServiceOf, type CloudService } from "../shared/cloud_services.ts";
import type {
  ArchEdgeRecord, ArchModelRecord, ArchNodeRecord, ArchRef, CrossingIndexRecord, EntryPoint, StackIndexRecord,
} from "../shared/protocol.ts";
import type { ThreadContract } from "./thread_contract.ts";
import {
  calleePayload, callerPayload, observedPayload, payloadSummary, statedPayloads,
  type PayloadConstraintLike, type PayloadNodeLike,
} from "./arch_payloads.ts";
import { planSplit, type PlanOwner } from "./arch_plan_split.ts";
import { edgeChannels } from "./edge_channels.ts";
import { destNode, destParts } from "./arch_dest_split.ts";
import { bindingOf } from "./edge_url_read.ts";
import { enclosingFn } from "./model_calls.ts";
import { cronWords } from "../shared/cron_words.ts";

const MAX_REFS = 8;

export interface ArchInputs {
  entryPoints: EntryPoint[];
  threads: Array<{ entryPointId?: string | null; filesReached?: string[] }>;
  stack: StackIndexRecord | null;
  crossings: CrossingIndexRecord | null;
  /** The thread's contract, or null when none can be computed. */
  contractFor: (entryPointId: string) => ThreadContract | null;
  /** Which file owns a node id — externals carry `file: null`. */
  fileOfNode: (nodeId: string) => string | null;
  /** Project-relative directories holding a package manifest ("" = root). */
  manifestDirs?: string[];
  /** A file's registry language from its IR — an extensionless script
   *  (`bin/orders-cli`) has none by path. */
  languageOf?: (file: string) => string | null;
  /** entry point → the AGREED plan process it runs as (arch_plan_split.ts) */
  planOwner?: Map<string, PlanOwner>;
  /** 2026-10-06 (M3) — a file's program signals (`listen`, `argv`, `await`). */
  signalsOf?: (file: string) => string[];
  /** 2026-11-03 (M-DECLARED.4): the agreed schedules a file runs on (schedules.ts) */
  scheduledOf?: (file: string) => Array<{ schedule: string; source: string }>;
  /** 2026-12-08 (PLAN-M-EXPLAIN E3): the schedules a committed file declares
   *  for itself (a workflow's `on.schedule`), in words; said on the box only */
  committedSchedulesOf?: (file: string) => string[];
  /** 2026-12-08 (PLAN-M-EXPLAIN E4): the project's model calls (model_calls.ts), for the schema check on an edge */
  modelCalls?: readonly import("./model_calls.ts").ModelCall[];
  /** 2026-12-09: the call sites of a project function (file, function id), for a URL an HTTP funnel takes as a parameter */
  callersOf?: (file: string, fnId: string) => ReadonlyArray<{ file: string; nodeId: string }>;
  /** M-ARCH.3 — a file's IR nodes (a module-seeded script's argv signature). */
  fileNodes?: (file: string) => Array<{ type?: string; name?: string; preview?: string; parentId?: string | null }> | null;
  /** M-ARCH.3 — the IR node at (file, id), for a call site's text and keys. */
  nodeFor?: (file: string | null, nodeId: string | null) => Record<string, unknown> | null;
  /** M-BROKER.5 — a file's IR (nodes and edges) and its source lines: the helper that builds a broker's command */
  fileIr?: (file: string) => import("./broker_helpers.ts").FileIr;
  readLines?: (file: string) => string[] | null;
  /** M-ARCH.3 — stated constraints (payload-schema rules attach to edges). */
  constraints?: PayloadConstraintLike[];
  /** M-ARCH.3 — what trace runs saw at a node (dispatch, never values). */
  observedFor?: (file: string, nodeId: string) => Array<{ callees: Array<{ callee: string; count: number }>; entryPointId: string; at: string; stale: boolean }>;
  /** 2026-10-28: the box a call written in a file leaves from: the browser
   *  half of its cluster when the file runs only there (arch_runs_in.ts) */
  boxFor?: (cid: string, file: string | null, ep: string) => string;
  /** 2026-11-03: where a file runs (runs_in.ts), for a broker's clients */
  whereRuns?: (file: string) => "browser" | "server" | "both" | undefined;
}

const MAX_PAYLOADS = 4;

/** A DISPATCHER: a script whose own file names at least this many other
 *  scripts it runs, and that at least this many other files name in turn.
 *  a private production codebase's job_orchestrator.sh names 28 and is named by 20 files
 *  (2026-09-24, the script Archify's agent picked out by reading); a helper
 *  that runs two siblings is not a hub. */
export const HUB_MIN_SCRIPTS = 4;
export const HUB_MIN_CALLERS = 2;

// ── clusters ─────────────────────────────────────────────────────────────

interface Family { family: string; label: string; category: ArchCategory }

const SCRIPT_FRAMEWORKS = new Set(["shell", "command", "node", "bun", "deno"]);

/** The family an entry point belongs to, or null (tests are not architecture). */
export function familyOf(e: EntryPoint, language?: string | null): Family | null {
  const fw = e.framework ?? null;
  const lang = language ?? languageForPath(e.file)?.id ?? "";
  // 2026-10-30: a launcher (a Dockerfile, a Procfile, a systemd unit) starts a
  // process the map already draws: its thread hops to that process, not a box of its own
  if ((e as { metadata?: { launcher?: boolean } }).metadata?.launcher) return null;
  switch (e.kind) {
    case "test": return null;
    case "route":
      if (fw === "next") return { family: "web", label: "Next.js app", category: "frontend" };
      if (fw === "mcp") return { family: "mcp", label: "MCP server", category: "agent" };
      // The FRAMEWORK is part of the family for a service: an Express
      // gateway and a Flask service in one repository are two processes,
      // and one cluster would turn every hop between them into an internal
      // one (the fleet example's five, found by the first probe).
      return { family: fw ? `api-${fw}` : "api", label: fw ? `HTTP API (${fw})` : "HTTP API", category: "backend" };
    case "model": return { family: "model", label: "Model", category: "pipeline" };
    case "public_api": return { family: "library", label: "Library", category: "backend" };
    case "cli":
    case "manual":
    default:
      // 2026-12-08 (PLAN-M-EXPLAIN E3): a workflow runs on GitHub's runners,
      // not beside the scripts it calls: its own place on the map (a field
      // proposal on FieldMap: 8 workflows ran there and no box said so)
      if (fw === "github-actions" || e.file.startsWith(".github/")) {
        return { family: "ci", label: "GitHub Actions", category: "scripts" };
      }
      if ((fw && SCRIPT_FRAMEWORKS.has(fw)) || lang === "bash" || (e.kind === "manual" && lang === "jsts")) {
        return { family: "scripts", label: "Scripts", category: "scripts" };
      }
      // No framework: the language names it (a C++ `main`, a Rust bin).
      return { family: fw ? `cli-${fw}` : `cli-${lang || "?"}`, label: fw ? `CLI (${fw})` : `CLI (${lang || "unknown language"})`, category: "pipeline" };
  }
}

/** The GitHub Actions box's sublabel: its workflows, and which run on a
 *  schedule, said once each ("2 workflows · 1 on a schedule: every 15 minutes …"). */
function ciSublabel(files: string[], schedulesOf?: (file: string) => string[]): string {
  const wf = [...new Set(files)];
  const timed = wf.map((f) => schedulesOf?.(f) ?? []).filter((s) => s.length);
  const words = [...new Set(timed.flat())];
  const head = `${wf.length} workflow${wf.length === 1 ? "" : "s"}`;
  if (!timed.length) return head;
  return `${head} · ${timed.length} on a schedule${words.length === 1 ? `: ${words[0]}` : ""}`;
}

/** The nearest manifest directory containing `file` ("" = project root). */
export function packageRootOf(file: string, manifestDirs: string[]): string {
  let best = "";
  for (const d of manifestDirs) {
    if (!d) continue;
    if ((file === d || file.startsWith(d + "/")) && d.length > best.length) best = d;
  }
  return best;
}

// ── the build ────────────────────────────────────────────────────────────

export function buildArchModel(input: ArchInputs): ArchModelRecord {
  const manifestDirs = input.manifestDirs ?? [];
  const epById = new Map(input.entryPoints.map((e) => [e.id, e]));
  const threadByEp = new Map<string, { filesReached?: string[] }>();
  for (const t of input.threads) if (t.entryPointId) threadByEp.set(t.entryPointId, t);

  const clusterOf = new Map<string, string>(); // entryPointId → cluster id
  const clusters = new Map<string, ArchNodeRecord & { _files: Set<string> }>();
  let tests = 0;
  // 2026-10-06 (M3) — a RUNTIME PROCESS is its own box, not a member of its
  // package's cluster: an entry point whose file listens, or that another
  // project file spawns / forks / execs. A package that is one process keeps
  // its id (nothing to split); one holding several gives each runtime entry
  // its own cluster, and the rest (one-shot scripts, CLIs) stay together.
  const runtimeOf = new Map<string, NonNullable<ArchNodeRecord["runtime"]>>();
  // a LOCAL process start: a bare call, or one on a child-process module —
  // never a platform's remote command (`stream.exec(…)` runs elsewhere)
  const SPAWN = /^((child_process|childProcess|cp|proc|Bun|execa)\.)?(spawn|spawnSync|fork|exec|execFile|execa|execSync|execFileSync|execaNode)$/;
  // 2026-10-07 (field review: a demo script that starts processes through its
  // own `run()` helper was not listed as a starter) — a function in the
  // calling file whose body makes a local process start is a spawn too
  const wrappers = new Map<string, Set<string>>();
  const viaHelper: Array<{ file: string; targets: Array<{ entryPointId: string }> }> = [];
  const spawnWrappersOf = (file: string): Set<string> => {
    let w = wrappers.get(file);
    if (w) return w;
    w = new Set();
    const ns = (input.fileNodes?.(file) ?? []) as Array<{ id?: string; type?: string; name?: string; funcName?: string; callTarget?: string; parentId?: string | null }>;
    const byId = new Map(ns.filter((n) => n.id).map((n) => [n.id!, n]));
    for (const n of ns) {
      const callee = String(n.funcName ?? n.callTarget ?? "").replace(/\(.*$/, "");
      if (!callee || !SPAWN.test(callee)) continue;
      for (let p = n.parentId ? byId.get(n.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) {
        if (p.type === "function_def" && p.name) { w.add(p.name); break; }
      }
    }
    wrappers.set(file, w);
    return w;
  };
  const handed = handedOn(input.crossings?.all ?? []);
  // 2026-12-09: a same-origin request is an http hop to the page's server (same_origin.ts), not a line to fetch
  const sameOriginSites = new Set((input.crossings?.all ?? []).filter((h) => h.sameOrigin && h.targets.length).map((h) => `${h.file}|${h.nodeId}`));
  // the call itself, or a call on its result (`r.json()` on `r = fetch(…)`): one request
  const sameOriginRequest = (file: string, id: string) => {
    if (!sameOriginSites.size) return false;
    if (sameOriginSites.has(`${file}|${id}`)) return true;
    const n = nodeAt(file, id) as { funcName?: string; callTarget?: string } | null;
    const head = String(n?.funcName ?? n?.callTarget ?? "").split(".")[0];
    const b = head && head !== String(n?.funcName ?? n?.callTarget ?? "") ? bindingOf((input.fileNodes?.(file) ?? []) as never, head, enclosingFn(id)) : null;
    return !!b && sameOriginSites.has(`${file}|${b.id}`);
  };
  for (const h of input.crossings?.all ?? []) {
    // an ambiguous hop (one literal, several parsed files) names none of them
    // a shell script that runs another script is one step of a one-shot job,
    // not a process starting another (bash  even replaces itself)
    const shell = (input.languageOf?.(h.file) ?? languageForPath(h.file)?.id) === "bash";
    const callee = String(h.callee).replace(/\(.*$/, "");
    if (h.kind !== "command" || shell || h.targets.length !== 1 || handed.has(h)) continue;
    // through a helper: a STARTER of a box that is a process for its own
    // reasons, never a new process box (a demo's run() of one-shot scripts)
    if (!SPAWN.test(callee)) { if (spawnWrappersOf(h.file).has(callee)) viaHelper.push(h); continue; }
    for (const t of h.targets) {
      const target = epById.get(t.entryPointId);
      if (!target || target.file === h.file) continue;
      const r = runtimeOf.get(target.id) ?? { how: [], by: [] };
      if (!r.how.includes("spawned")) r.how.push("spawned");
      if (!r.by!.includes(h.file)) r.by!.push(h.file);
      runtimeOf.set(target.id, r);
    }
  }
  // a file with ROUTES is already a process: its framework's API cluster
  const routed = new Set(input.entryPoints.filter((e) => e.kind === "route").map((e) => e.file));
  for (const [id] of [...runtimeOf]) { const e = epById.get(id); if (!e || routed.has(e.file)) runtimeOf.delete(id); }
  for (const e of input.entryPoints) {
    if (routed.has(e.file)) continue;
    if ((input.signalsOf?.(e.file) ?? []).includes("listen")) {
      const r = runtimeOf.get(e.id) ?? { how: [], by: [] };
      if (!r.how.includes("listens")) r.how.unshift("listens");
      runtimeOf.set(e.id, r);
    }
  }
  // 2026-11-03 (M-DECLARED.4): a job an agreed schedule runs is a process (a
  // field review: its 12 cron jobs were the system's processes, and the map
  // grouped files by how they start)
  for (const e of input.entryPoints) {
    const s = input.scheduledOf?.(e.file) ?? [];
    if (!s.length || routed.has(e.file) || e.kind === "test") continue;
    const r = runtimeOf.get(e.id) ?? { how: [], by: [] };
    if (!r.how.includes("scheduled")) r.how.push("scheduled");
    r.schedule = [...new Set([...(r.schedule ?? []), ...s.map((x) => x.schedule)])];
    runtimeOf.set(e.id, r);
  }
  // starters through a helper, onto boxes already processes (spawned or listening)
  for (const h of viaHelper) {
    const target = epById.get(h.targets[0].entryPointId);
    const r = target ? runtimeOf.get(target.id) : undefined;
    if (!target || !r || target.file === h.file) continue;
    if (!r.how.includes("spawned")) r.how.push("spawned");
    if (!r.by!.includes(h.file)) r.by!.push(h.file);
  }
  const keyOf = new Map<string, { id: string; root: string; fam: Family }>();
  const perKey = new Map<string, number>();
  for (const e of input.entryPoints) {
    const fam = familyOf(e, input.languageOf?.(e.file) ?? null);
    if (!fam) continue;
    const root = packageRootOf(e.file, manifestDirs);
    const id = `cluster:${fam.family}:${root || "."}`;
    keyOf.set(e.id, { id, root, fam });
    perKey.set(id, (perKey.get(id) ?? 0) + 1);
  }
  const base = (f: string) => f.split("/").pop()!.replace(/\.[^.]+$/, "");
  // 2026-10-07 — two process FILES with one name in one package (two
  // `src/server.ts` beside each other) are two processes: the key gains the
  // folder only then, so every other box keeps the id stored names refer to
  const procFiles = new Map<string, Set<string>>();
  for (const e of input.entryPoints) {
    const k = keyOf.get(e.id);
    if (!k || !runtimeOf.get(e.id) || (perKey.get(k.id) ?? 0) <= 1) continue;
    const key = `${k.root || "."}:${base(e.file)}`;
    (procFiles.get(key) ?? procFiles.set(key, new Set()).get(key)!).add(e.file);
  }
  const procKey = (root: string, file: string) => {
    const key = `${root || "."}:${base(file)}`;
    if ((procFiles.get(key)?.size ?? 0) <= 1) return key;
    const rel = root ? file.slice(root.length + 1) : file;
    return `${root || "."}:${rel.replace(/\.[^.]+$/, "")}`;
  };
  const boxOf = (ep: string) => { const k = keyOf.get(ep); return !k ? undefined : runtimeOf.get(ep) && (perKey.get(k.id) ?? 0) > 1 ? `cluster:process:${procKey(k.root, epById.get(ep)!.file)}` : k.id; };
  const planBox = planSplit([...keyOf.keys()], boxOf, input.planOwner ?? new Map());
  for (const e of input.entryPoints) {
    const fam = familyOf(e, input.languageOf?.(e.file) ?? null);
    if (!fam) { tests++; continue; }
    const k = keyOf.get(e.id)!;
    const runtime = runtimeOf.get(e.id);
    const own = !!runtime && (perKey.get(k.id) ?? 0) > 1;
    const root = k.root;
    // one box per process FILE, whatever family its entry points come from
    // a box the agreed plan divides: its processes' entries each in their own
    const planned = planBox.get(e.id);
    const id = planned?.id ?? (own ? `cluster:process:${procKey(root, e.file)}` : k.id);
    clusterOf.set(e.id, id);
    let c = clusters.get(id);
    if (!c) {
      const dir = e.file.split("/").slice(0, -1).join("/");
      c = {
        id, kind: "cluster", label: planned ? planned.label : own ? `${base(e.file)} (${dir || "."})` : root ? `${fam.label} · ${root}` : fam.label, sublabel: "",
        ...(planned ? { notes: [`its own box: the agreed plan names process ${planned.process}, whose entry points the code alone puts in other boxes`] } : {}),
        category: fam.category, source: "derived", family: fam.family, root,
        entryPoints: [], frameworks: [], threads: [], refs: [], _files: new Set(),
      };
      clusters.set(id, c);
    }
    if (runtime && (own || planned || perKey.get(k.id) === 1)) c.runtime = { how: runtime.how, ...(runtime.by!.length ? { by: [...runtime.by!].sort() } : {}), ...(runtime.schedule?.length ? { schedule: runtime.schedule } : {}) };
    c.entryPoints!.push(e.id);
    if (e.framework && !c.frameworks!.includes(e.framework)) c.frameworks!.push(e.framework);
    if (threadByEp.has(e.id)) c.threads.push(e.id);
    for (const f of threadByEp.get(e.id)?.filesReached ?? []) c._files.add(f);
    // one ref per file and label: a script seeded on its module and on its main is one place to open
    if (c.refs.length < MAX_REFS && !c.refs.some((r) => r.file === e.file && r.text === e.label)) c.refs.push({ file: e.file, nodeId: e.irNodeId, text: e.label });
  }

  // ── dispatchers: a scripts-family entry whose own file names ≥ N scripts
  // it runs and which ≥ M other files name. Promoted to its own node so the
  // hops that reach it land on IT, not on the whole script quiver, and its
  // allow-list becomes a browsable list (`dispatches`, grouped by
  // directory). Read from the command hops alone — nothing is inferred.
  const namedBy = new Map<string, Set<string>>();
  for (const hops of Object.values(input.crossings?.byThread ?? {})) {
    for (const h of hops) {
      if ((h.kind ?? "http") !== "command") continue;
      for (const t of h.targets) {
        if (!namedBy.has(t.entryPointId)) namedBy.set(t.entryPointId, new Set());
        namedBy.get(t.entryPointId)!.add(h.file);
      }
    }
  }
  const hubOf = new Map<string, string>(); // dispatcher entry point → hub node id
  const hubs: ArchNodeRecord[] = [];
  for (const [ep, cid] of clusterOf) {
    const c = clusters.get(cid)!;
    const e = epById.get(ep)!;
    if (c.family !== "scripts") continue;
    const targets = new Map<string, { file: string; nodeId: string }>();
    for (const h of input.crossings?.byThread[ep] ?? []) {
      if ((h.kind ?? "http") !== "command" || h.file !== e.file) continue;
      for (const t of h.targets) {
        if (t.entryPointId !== ep && clusterOf.has(t.entryPointId) && !targets.has(t.entryPointId)) {
          targets.set(t.entryPointId, { file: epById.get(t.entryPointId)?.file ?? t.route, nodeId: h.nodeId });
        }
      }
    }
    const callers = [...(namedBy.get(ep) ?? [])].filter((f) => f !== e.file).sort();
    if (targets.size < HUB_MIN_SCRIPTS || callers.length < HUB_MIN_CALLERS) continue;
    const base = e.file.includes("/") ? e.file.slice(0, e.file.lastIndexOf("/")) : "";
    const byDir = new Map<string, Array<{ entryPointId: string; file: string }>>();
    for (const [tid, t] of targets) {
      const rel = relativeTo(base, t.file);
      const dir = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : ".";
      byDir.set(dir, [...(byDir.get(dir) ?? []), { entryPointId: tid, file: t.file }]);
    }
    const id = `hub:${ep}`;
    hubOf.set(ep, id);
    const first = [...targets.values()][0];
    hubs.push({
      id, kind: "hub", label: e.file.slice(e.file.lastIndexOf("/") + 1),
      sublabel: `dispatcher · ${targets.size} scripts · named by ${callers.length} files`,
      category: "scripts", source: "derived", family: "scripts", root: c.root,
      entryPoints: [ep], threads: threadByEp.has(ep) ? [ep] : [],
      refs: [{ file: e.file, nodeId: first.nodeId, text: "allow-list" }],
      cluster: cid, callers,
      dispatches: [...byDir].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([dir, scripts]) => ({ dir, scripts: scripts.sort((a, b) => a.file.localeCompare(b.file)) })),
    });
  }

  // ── tools: boundary-role records from the stack ────────────────────────
  const toolRec = new Map((input.stack?.tools ?? []).filter((t) => t.origin !== "project").map((t) => [t.tool, t]));
  const funnelsOf = new Map<string, string[]>();
  for (const t of input.stack?.tools ?? []) {
    if (t.origin !== "project") continue;
    for (const w of t.wraps ?? []) funnelsOf.set(w, [...(funnelsOf.get(w) ?? []), t.tool]);
  }
  const tools = new Map<string, ArchNodeRecord>();
  const toolNode = (name: string, role: string): ArchNodeRecord => {
    let n = tools.get(name);
    if (n) return n;
    const rec = toolRec.get(name);
    // 2026-10-12 — a standard-library module no table gives a role is still
    // KNOWN: it is the language's own library, not an unclassified dependency
    const stdlib = rec?.origin === "stdlib" && (role === "unknown" || !ROLE_CATEGORY[role]);
    const bits = [stdlib ? "standard library" : ROLE_LABEL[role as StackRole] ?? role];
    if (rec?.version) bits.push(`v${rec.version}`);
    n = {
      id: `tool:${name}`, kind: "tool", label: name, sublabel: bits.join(" · "),
      category: stdlib ? "stdlib" : ROLE_CATEGORY[role] ?? "unknown", source: "derived",
      tool: name, role, origin: rec?.origin ?? "third-party",
      ...(rec?.version ? { version: rec.version } : {}),
      ...(rec?.roleStatedBy ? { roleStatedBy: rec.roleStatedBy } : {}),
      ...(funnelsOf.get(name)?.length ? { wrappedBy: funnelsOf.get(name) } : {}),
      threads: [], refs: [],
    };
    tools.set(name, n);
    return n;
  };

  // ── cloud SERVICES (2026-09-24): a cloud-role tool is drawn per provider
  // service — "AWS S3", not "@aws-sdk/client-s3" — so one S3 reached by a
  // client, a presigner and `aws s3 cp` is one box (cloud_services.ts).
  const cloudNodes = new Map<string, { node: ArchNodeRecord; pkgs: Set<string>; svc: CloudService }>();
  const cloudNode = (svc: CloudService, pkg: string): ArchNodeRecord => {
    const id = `tool:cloud:${svc.provider}:${svc.service}`;
    let c = cloudNodes.get(id);
    if (!c) {
      c = {
        svc, pkgs: new Set(),
        node: {
          id, kind: "tool", label: svc.label, sublabel: "",
          category: svc.kind === "database" ? "database" : svc.kind === "queue" ? "queue" : "cloud", source: "derived",
          tool: svc.label, role: "cloud", origin: "third-party", threads: [], refs: [],
          notes: [`Service read from the ${svc.from === "none" ? "provider alone — no package name, constructor argument or CLI word names it" : svc.from === "package" ? "package name" : svc.from === "constructor" ? "client constructor's literal argument" : "CLI's first argument"}.`],
        },
      };
      cloudNodes.set(id, c);
      tools.set(id, c.node);
    }
    c.pkgs.add(pkg);
    return c.node;
  };
  const toolNameOf = (lang: string, spec: string) => lang === "python" ? pythonToolName(spec) : lang === "jsts" ? jstsPackageName(spec) : spec;
  /** The service one cloud call reaches: the owning file's import specs for
   *  the tool first (they keep `google.cloud.storage` whole), then the tool
   *  with the constructor or CLI words the IR holds. */
  const serviceOf = (tool: string, file: string | null, lang: string, irNodeId: string | null, label: string): CloudService | null => {
    // `from google.cloud import storage` binds a SUBMODULE: spec + binding
    // is the full name. The binding the call's receiver names comes first.
    const head0 = label.split(".")[0];
    const specs = (input.stack?.importsByFile?.[file ?? ""] ?? [])
      .filter((b) => !b.project && toolNameOf(lang, b.spec) === tool)
      .sort((x, y) => Number(y.binding === head0) - Number(x.binding === head0))
      .flatMap((b) => [b.spec, `${b.spec}.${b.binding}`]);
    for (const s of specs) { const svc = cloudServiceOf(s); if (svc && svc.from !== "none") return svc; }
    const node = file && irNodeId && input.nodeFor ? (input.nodeFor(file, irNodeId) as { args?: string[]; callTarget?: string } | null) : null;
    const args = Array.isArray(node?.args) ? node!.args.filter((a): a is string => typeof a === "string") : [];
    // The receiver's binding: `s3 = boto3.client("s3")` then `s3.upload_file(…)`;
    // `new AWS.S3()` names the service in the constructor itself.
    let ctor: string[] = [];
    const head = label.split(".")[0];
    const bound = file && head !== label ? (input.fileNodes?.(file) ?? []).find((n) => n.type === "assignment" && n.name === head) as { callTarget?: string; args?: string[]; preview?: string } | undefined : undefined;
    const ctorTarget = bound?.callTarget ?? node?.callTarget ?? "";
    if (/(^|\.)(client|resource)$/.test(ctorTarget)) ctor = (bound?.args ?? args).filter((a): a is string => typeof a === "string");
    else if (/^AWS\.[A-Za-z0-9]+$/.test(ctorTarget)) ctor = [ctorTarget.slice(4)];
    return cloudServiceOf(tool, { constructorArgs: ctor.length ? ctor : args, cliArgs: args });
  };

  // The one platform client a cluster's files import, when there is exactly
  // one: the last-resort carrier for a command hop whose carrying call takes
  // the client as a VALUE (`runWaveCommandSocket(waveClient, …)` — a real
  // codebase's 128 hops). Two platforms in one cluster name neither.
  const clusterPlatform = new Map<string, { tool: string; role: string }>();
  for (const c of clusters.values()) {
    const found = new Set<string>();
    for (const f of c._files) {
      for (const name of input.stack?.byFile[f] ?? []) {
        const r = toolRec.get(name);
        if (r && r.role === "platform" && !NON_CARRIERS.has(name)) found.add(name);
      }
    }
    if (found.size === 1) {
      const name = [...found][0];
      clusterPlatform.set(c.id, { tool: name, role: "platform" });
    }
  }

  // ── edges ──────────────────────────────────────────────────────────────
  const edges = new Map<string, ArchEdgeRecord & { _threads: Set<string>; _confs: Set<string>; _details: Set<string>; _via: Set<string>; _pay: Map<string, import("../shared/protocol.ts").ArchPayloadRecord>; _sites: Map<string, { file: string; nodeId: string }> }>();
  // PLAN-M-EXPLAIN E4: every distinct call site an edge stands for (refs are capped)
  const addSite = (e: { _sites: Map<string, { file: string; nodeId: string }> }, file: string | null, nodeId: string | null | undefined) => {
    if (file && nodeId && e._sites.size < 200) e._sites.set(`${file}|${nodeId}`, { file, nodeId });
  };
  // M-ARCH.3 — one caller/observed record per distinct text, capped.
  const addPayload = (e: { _pay: Map<string, import("../shared/protocol.ts").ArchPayloadRecord> }, p: import("../shared/protocol.ts").ArchPayloadRecord | null) => {
    if (!p) return;
    const key = `${p.side}|${p.text}`;
    if (e._pay.has(key)) return;
    if ([...e._pay.values()].filter((x) => x.side === p.side).length >= MAX_PAYLOADS) return;
    e._pay.set(key, p);
  };
  const nodeAt = (file: string | null, id: string | null, line?: number): PayloadNodeLike | null => {
    // 2026-10-06 — sibling calls can share a structural id (TS): with the
    // line, the payload is THIS call's, not the first sibling's
    if (file && id && line !== undefined && input.fileNodes) {
      const hit = (input.fileNodes(file) ?? []).find((n: any) => n.id === id && n.line === line);
      if (hit) return hit as PayloadNodeLike;
    }
    return input.nodeFor && file && id ? (input.nodeFor(file, id) as PayloadNodeLike | null) : null;
  };
  const edge = (from: string, to: string, kind: ArchEdgeRecord["kind"], proto: { protocol: string; basis: string; presence?: true }) => {
    const id = `${from}->${to}:${kind}:${proto.protocol}${proto.presence ? ":presence" : ""}`;
    let e = edges.get(id);
    if (!e) {
      e = {
        id, from, to, kind, protocol: proto.protocol, protocolBasis: proto.basis,
        ...(proto.presence ? { protocolPresence: true as const } : {}), count: 0,
        threads: [], confidence: "called", refs: [], source: "derived",
        _threads: new Set(), _confs: new Set(), _details: new Set(), _via: new Set(), _pay: new Map(), _sites: new Map(),
      };
      edges.set(id, e);
    }
    return e;
  };

  const brokers = brokerSet(MAX_REFS);
  const unmatched = new Set<string>();
  const unattributedSites = new Set<string>();
  const toolsPresent = new Set<string>();
  const toolsCalled = new Set<string>();

  for (const [ep, cid] of clusterOf) {
    const c = clusters.get(cid)!;
    const contract = threadByEp.has(ep) ? input.contractFor(ep) : null;
    const epFile = epById.get(ep)!.file;
    const lang = input.languageOf?.(epFile) ?? languageForPath(epFile)?.id ?? "";

    // tools this thread CALLS, by the contract's attributions
    if (contract) {
      // DISTINCT call sites: threads overlap, and summing each thread's own
      // count read 14069 on a real codebase for what is a few hundred sites.
      for (const x of contract.externals) if (!x.tool && x.irNodeId) unattributedSites.add(`${fileOfCall(x, input.fileOfNode) ?? ""}|${x.irNodeId}`);
      for (const x of contract.externals) {
        const a = x.tool;
        if (!a || a.how === "builtin" || a.how === "local-literal" || a.projectModule || a.origin === "project") continue;
        if (!BOUNDARY_ROLES.has(a.role)) continue;
        const file = fileOfCall(x, input.fileOfNode);
        if (file && x.irNodeId && sameOriginRequest(file, x.irNodeId)) continue;
        const fileLang = file ? (input.languageOf?.(file) ?? languageForPath(file)?.id ?? lang) : lang;
        const svc = a.role === "cloud" ? serviceOf(a.tool, file, fileLang, x.irNodeId ?? null, x.label) : null;
        const t = svc ? cloudNode(svc, a.tool) : toolNode(a.tool, a.role);
        toolsCalled.add(a.tool);
        if (!t.threads.includes(ep)) t.threads.push(ep);
        const ref: ArchRef = { file: file ?? "", ...(x.irNodeId ? { nodeId: x.irNodeId } : {}), text: (x.preview ?? x.label).slice(0, 160) };
        if (file && t.refs.length < MAX_REFS) t.refs.push(ref);
        const e = edge(input.boxFor?.(cid, file, ep) ?? cid, t.id, "uses", toolProtocol(a.tool, a.role));
        e.count++;
        e._threads.add(ep);
        e._confs.add("called");
        if (a.via) e._via.add(a.via);
        if (file && e.refs.length < MAX_REFS) e.refs.push(ref);
        addSite(e, file, x.irNodeId);
        if (file && x.irNodeId) {
          addPayload(e, callerPayload(nodeAt(file, x.irNodeId), ref));
          if (input.observedFor) addPayload(e, observedPayload(input.observedFor(file, x.irNodeId), ref));
        }
      }
      for (const s of contract.stack) {
        if (s.origin !== "project" && BOUNDARY_ROLES.has(s.role)) toolsPresent.add(s.tool);
      }
    }

    // hops out of this thread. A dispatcher's hops leave from ITS node, and
    // a hop that reaches a dispatcher from another cluster lands on it.
    for (const h of input.crossings?.byThread[ep] ?? []) {
      const from = hubOf.get(ep) ?? input.boxFor?.(cid, h.file, ep) ?? cid;
      const kind = (h.kind ?? "http") as "http" | "command" | "tool";
      if (!h.targets.length) { unmatched.add(`${h.file}|${h.nodeId}|${h.path}`); continue; }
      for (const t of h.targets) {
        const targetCluster = clusterOf.get(t.entryPointId);
        if (!targetCluster) continue; // a test target: not in the picture
        const hubTarget = hubOf.get(t.entryPointId);
        const to = hubTarget && targetCluster !== cid ? hubTarget : targetCluster;
        if (to === cid && from === cid) {
          c.internalHops = c.internalHops ?? {};
          c.internalHops[kind] = (c.internalHops[kind] ?? 0) + 1;
          continue;
        }
        let proto: { protocol: string; basis: string };
        // M-BROKER: a command a platform client carries passes through that
        // platform's box (arch_brokers.ts); every other hop is one edge
        const carrier = kind === "command" && !h.worker && !h.fileOp ? carrierFor(contract, input.stack, ep, h.file, input.fileOfNode, clusterPlatform.get(cid) ?? null) : null;
        if (kind === "http") proto = { protocol: "HTTP", basis: "the caller's URL shape matches a route this project serves" };
        else if (kind === "tool") proto = { protocol: "MCP", basis: "a tool name the caller dispatches matches a registration" };
        else if (h.worker) proto = { protocol: "postMessage", basis: "the caller starts the script as a Web Worker (new Worker), and the two exchange messages" };
        else proto = h.fileOp ? fileOpProtocol(h.fileOp) : commandProtocol(carrier, lang);
        const legs: Array<Omit<BrokerLeg, "side"> & { side: BrokerLeg["side"] | "both" }> = isBrokerCarrier(carrier)
          ? brokers.legs(carrier, from, to, h, ep, handedArg(h, (contract?.externals ?? []).filter((x) => x.tool?.tool === carrier.tool && x.irNodeId)
            .map((x) => ({ file: fileOfCall(x, input.fileOfNode) ?? "", nodeId: x.irNodeId! })), (f, id, line) => nodeAt(f, id, line) as never),
            () => (input.fileIr && input.readLines ? helperReading(input.fileIr, h, input.readLines) : null))
          : [{ from, to, proto, side: "both" }];
        const hopRef = { file: h.file, nodeId: h.nodeId, text: `${h.callee} ${h.path}`.slice(0, 160) };
        for (const leg of legs) {
          const e = edge(leg.from, leg.to, kind, leg.proto);
          if (h.fileOp) e.fileOp = h.fileOp;
          e.count++;
          e._threads.add(ep);
          e._confs.add(h.confidence);
          if (kind === "http" && h.method) e._details.add(h.method);
          if (kind === "tool") e._details.add(h.path);
          if (kind === "command" && h.invokedAs && leg.side !== "caller") e._details.add(`as ${h.invokedAs}`);
          if (e.refs.length < MAX_REFS) e.refs.push(hopRef);
          if (leg.side !== "callee") addSite(e, h.file, h.nodeId);
          // an AMBIGUOUS hop's call carries keys for one of its targets, not all
          // (2026-10-07: one spawn's env keys were drawn into three boxes)
          if (leg.side !== "callee" && h.targets.length === 1) addPayload(e, callerPayload(nodeAt(h.file, h.nodeId, h.line), hopRef));
          if (leg.side === "caller" || h.fileOp) continue; // a file that is read accepts nothing
          const targetEp = epById.get(t.entryPointId);
          const targetNodes = targetEp?.irNodeId === "module" && input.nodeFor
            ? scriptNodes(input, targetEp.file) : undefined;
          addPayload(e, calleePayload(input.contractFor(t.entryPointId), { file: targetEp?.file ?? t.route, ...(targetEp?.irNodeId ? { nodeId: targetEp.irNodeId } : {}) }, targetNodes));
        }
      }
    }
  }

  // ── finalise ───────────────────────────────────────────────────────────
  const RANK: Record<string, number> = { ambiguous: 0, path: 1, "path+method": 2, called: 3 };
  const roleOfBox = new Map<string, string>();
  for (const t of tools.values()) if (t.role) roleOfBox.set(t.id, t.role);
  const boxSchedule = (boxId: string): string | null => {
    const s = clusters.get(boxId)?.runtime?.schedule;
    return s?.length ? s.join(", ") : null;
  };
  const urlCtx = {
    nodeAt: (f: string, id: string) => nodeAt(f, id) as never,
    fileNodes: (f: string) => (input.fileNodes?.(f) as never) ?? null,
    ...(input.callersOf ? { callersOf: input.callersOf } : {}),
  };
  const destBoxes = new Map<string, ArchNodeRecord>();
  const edgeList: ArchEdgeRecord[] = [...edges.values()].flatMap(({ _threads, _confs, _details, _via, _pay, _sites, ...e0 }) => {
    const threads = [..._threads].sort();
    // 2026-12-09: a client tool's line, one per destination (arch_dest_split.ts)
    const parts = destParts(e0, [..._sites.values()], roleOfBox.get(e0.to) ?? null, urlCtx);
    return parts.map((part) => {
      const split = parts.length > 1;
      const inPart = (f?: string, id?: string) => !split || part.sites.some((s) => s.file === f && s.nodeId === id);
      const e = split ? { ...e0, id: e0.id.replace(`->${e0.to}:`, `->${part.to}:`), to: part.to, refs: e0.refs.filter((r) => inPart(r.file, r.nodeId)), count: part.sites.length } : e0;
      const tool = tools.get(e0.to.replace(/^tool:/, ""));
      if (split && part.to !== e0.to && tool && part.dest) {
        const had = destBoxes.get(part.to);
        destBoxes.set(part.to, destNode(tool, part.dest, [...new Set([...(had?.threads ?? []), ...threads])], [...(had?.refs ?? []), ...e.refs]));
      }
      // PLAN-M-EXPLAIN E4: the edge grammar's four channels (edge_channels.ts)
      const channels = edgeChannels(e, part.sites, {
        ...urlCtx,
        ...(input.readLines ? { readLines: input.readLines, reached: clusters.get(e.from)?._files ?? new Set(threads.flatMap((t) => threadByEp.get(t)?.filesReached ?? [])) } : {}),
        toolRole: roleOfBox.get(e0.to) ?? null,
        scheduleOf: (file) => {
          const own = [...(input.committedSchedulesOf?.(file) ?? []), ...(input.scheduledOf?.(file) ?? []).map((x) => cronWords(x.schedule) ?? `on ${x.schedule}`)];
          return own.length ? [...new Set(own)].join("; ") : boxSchedule(e.from);
        },
        modelCalls: input.modelCalls ?? [],
        sameOrigin: (f, id) => sameOriginSites.has(`${f}|${id}`),
        ...(split && part.dests ? { dests: part.dests } : {}),
      });
      const pay = [..._pay.values()].filter((p) => inPart(p.where?.file, p.where?.nodeId));
      const files = [...new Set([...e.refs.map((r) => r.file), ...pay.map((p) => p.where?.file ?? "")])].filter(Boolean);
      // a payload rule says what the parts SEND each other: a file read or copied is not sent to
      const payloads = [...pay, ...(e.fileOp ? [] : statedPayloads(input.constraints ?? [], threads, files))];
      const summary = payloadSummary(payloads, e.kind === "uses" ? e0.to.replace(/^tool:/, "") : undefined);
      return {
      ...e,
      ...(payloads.length ? { payloads } : {}),
      ...(summary ? { payloadSummary: summary } : {}),
      threads,
      confidence: [..._confs].sort((a, b) => RANK[a] - RANK[b])[0] as ArchEdgeRecord["confidence"],
      ...(_details.size ? { details: [..._details].sort() } : {}),
      ...(_via.size ? { via: [..._via].sort() } : {}),
      ...(split && part.dest ? { destination: part.dest } : {}),
      channels,
    }; });
  }).sort((a, b) => a.id.localeCompare(b.id));

  const nodes: ArchNodeRecord[] = [];
  for (const { _files, ...c } of [...clusters.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const n = c.entryPoints!.length;
    nodes.push({
      ...c, files: _files.size,
      sublabel: c.runtime && c.id.startsWith("cluster:process:")
        // 2026-10-07 (field review: "started by server.ts" when three files are
        // called that) — every starter, by its path
        ? `process · ${c.runtime.how.map((h) => (h === "spawned" ? `started by ${(c.runtime!.by ?? []).join(", ")}` : h === "scheduled" ? `on ${(c.runtime!.schedule ?? []).join(", ")}` : "listens")).join(" · ")} · ${_files.size} file${_files.size === 1 ? "" : "s"}`
        : c.family === "ci" ? ciSublabel(c.entryPoints!.map((ep) => epById.get(ep)?.file).filter((f): f is string => !!f), input.committedSchedulesOf)
        : `${n} entry point${n === 1 ? "" : "s"} · ${_files.size} file${_files.size === 1 ? "" : "s"}${c.frameworks!.length ? ` · ${c.frameworks!.join(", ")}` : ""}${c.runtime?.schedule?.length ? ` · on ${c.runtime.schedule.join(", ")}` : ""}`,
    });
  }
  for (const c of cloudNodes.values()) {
    const kind = c.svc.kind === "object-storage" ? "object storage" : c.svc.kind;
    c.node.sublabel = `${kind} · ${[...c.pkgs].sort().join(", ")}`;
  }
  nodes.push(...hubs.sort((a, b) => a.id.localeCompare(b.id)));
  nodes.push(...brokers.nodes({ stack: input.stack as never, whereRuns: input.whereRuns }));
  // a tool every line of which went to a named destination keeps no line of its own
  const toolLines = new Set(edgeList.flatMap((e) => [e.from, e.to]));
  const splitFrom = new Set([...destBoxes.keys()].map((id) => id.split("@")[0]));
  nodes.push(...[...tools.values(), ...destBoxes.values()].filter((t) => !splitFrom.has(t.id) || toolLines.has(t.id)).sort((a, b) => a.id.localeCompare(b.id)));

  const unmatchedHops = unmatched.size;
  const unattributed = unattributedSites.size;
  const notes: string[] = [];
  if (tests) notes.push(`${tests} test entry point(s) are not architecture and are left out of the picture.`);
  if (unmatchedHops) notes.push(`${unmatchedHops} hop(s) name nothing this project parses (flows.md lists them with the reason).`);
  if (unattributed) notes.push(`${unattributed} distinct boundary call site(s) on cluster threads reach no tool an attribution rule could name — they are not drawn.`);

  return {
    version: "1",
    nodes,
    edges: edgeList,
    groups: [],
    unplaced: {
      tests, unmatchedHops,
      toolsPresentNotCalled: [...toolsPresent].filter((t) => !toolsCalled.has(t)).sort(),
      unattributedBoundaries: unattributed,
    },
    notes,
  };
}

/** `file` relative to directory `base`, with `../` where it sits outside
 *  (a dispatcher's allow-list names siblings as `../grants/x.sh`). */
export function relativeTo(base: string, file: string): string {
  const b = base ? base.split("/") : [];
  const f = file.split("/");
  let i = 0;
  while (i < b.length && i < f.length - 1 && b[i] === f[i]) i++;
  return [...b.slice(i).map(() => ".."), ...f.slice(i)].join("/");
}

/** A script file's top-level nodes, for its argv signature. */
function scriptNodes(input: ArchInputs, file: string): Array<{ type?: string; name?: string; preview?: string; parentId?: string | null }> | undefined {
  return input.fileNodes?.(file) ?? undefined;
}

/** The file an external call is written in: the contract says it; a
 *  project-wide lookup returns the first file holding the id, so it is last. */
const fileOfCall = (x: { file?: string; irNodeId: string | null }, fileOfNode: (id: string) => string | null): string | null =>
  (x.irNodeId ? x.file ?? fileOfNode(x.irNodeId) : null);

/** The platform tool that carries a command hop from this thread: one its
 *  boundaries CALL, else one its files import. */
function carrierFor(
  contract: ThreadContract | null, stack: StackIndexRecord | null, ep: string,
  hopFile: string, fileOfNode: (id: string) => string | null,
  clusterPlatform: { tool: string; role: string } | null,
): CommandCarrier | null {
  const isCarrier = (tool: string, role: string) =>
    !NON_CARRIERS.has(tool) && (role === "platform" || role === "remote" || role === "process" || EXEC_TOOLS.has(tool));
  if (contract) {
    const carriers = contract.externals.filter((x) => x.tool && x.tool.origin !== "project" && isCarrier(x.tool.tool, x.tool.role));
    // The call in the SAME file as the literal is the one that sends it; a
    // thread may touch two platforms (a ledger SDK beside the Wave client).
    const same = carriers.find((x) => fileOfCall(x, fileOfNode) === hopFile);
    const pick = same ?? carriers[0];
    if (pick?.tool) return { tool: pick.tool.tool, role: pick.tool.role, how: "called" };
  }
  const present = new Set(stack?.byThread[ep] ?? []);
  for (const t of stack?.tools ?? []) {
    if (t.origin !== "project" && (t.role === "platform" || t.role === "remote") && present.has(t.tool) && !NON_CARRIERS.has(t.tool)) {
      return { tool: t.tool, role: t.role, how: "present" };
    }
  }
  // A project funnel the thread's files import, wrapping a platform tool.
  for (const t of stack?.tools ?? []) {
    if (t.origin !== "project" || !present.has(t.tool) || t.role !== "platform") continue;
    const wrapped = (t.wraps ?? []).find((w) => !NON_CARRIERS.has(w));
    if (wrapped) return { tool: wrapped, role: "platform", how: "present", via: t.tool };
  }
  return clusterPlatform ? { ...clusterPlatform, how: "cluster" } : null;
}
