// WHERE CODE RUNS (2026-10-28, from a field review: 221 files of a Next.js app
// said "use client" and the IR recorded none of them, so the browser's calls
// to a platform were drawn as the server process's, and an agreed rule "no
// gRPC client in browser code" could not be checked at all). Each file is
// placed in the browser, on the server, or both, from evidence only:
//   - its own directive: "use client" (browser), "use server" (server actions:
//     a browser call to one crosses to the server, so it stays server);
//   - an import of `server-only` (server) or `client-only` (browser);
//   - Next.js's conventions, in a project that imports `next`: `app/**/route`,
//     `middleware`, `pages/api/**` and `app/**` page, layout and the other
//     special files are server (server components by default); other
//     `pages/**` files render on the server and run in the browser (both);
//   - a program node starts (a `#!` line, a listen, a read of argv): server;
//   - an inline script of an HTML page: browser;
//   - Python, shell, C++ and Rust: they run on a host, server;
// then along the import graph: a module a browser module imports runs in the
// browser, unless it says it is server-only or is a "use server" module; a
// module a server module imports runs on the server, unless it is a client
// component. A type-only import runs nothing and is not followed. A file
// nothing places is left unplaced, never guessed.

import { importGraph, type ImportEdge } from "./import_graph.ts";
import { languageForPath } from "../shared/languages.ts";

export type RunsIn = "browser" | "server" | "both";
export interface Placement {
  where: RunsIn;
  /** how it came to run in the browser: the file that says so first, then each import to here */
  browser?: string[];
  server?: string[];
}
export interface RunsInReport {
  byFile: Record<string, Placement>;
  /** what each seed said, by file ("says \"use client\"") */
  seeds: Record<string, string>;
  /** a module that says it is server-only, imported on a chain from browser code */
  serverOnlyInBrowser: Array<{ file: string; chain: string[] }>;
  /** JS/TS files nothing placed */
  unplaced: string[];
  limits: string[];
}

export const RUNS_IN_LIMITS = [
  "placed from \"use client\" and \"use server\", a `server-only` or `client-only` import, the Next.js file conventions, a program's own start, a discovered entry point, a package that depends on no browser framework, and the imports from there; a JS/TS file nothing places is left unplaced",
  "a client component is pre-rendered on the server too; it is placed in the browser, where its code is sent and runs",
  "a dynamic `import()` or a computed `require` is not followed, and a barrel's re-exports are all followed, used or not",
  "a page's `<script src>` is not read, so a browser app with no directive (a Vite or plain React app) is left unplaced",
  "Python, shell, C++ and Rust files are placed on the server: they run on a host",
];

interface IrLike { language?: string; directive?: string; shebang?: string; programSignals?: string[]; embedded?: { host?: string }; nodes?: Array<{ type?: string; module?: string; line?: number; typeOnly?: boolean }> }

const NEXT_SERVER = [
  /(^|\/)app\/(?:[^/]+\/)*(route|page|layout|template|default|loading|not-found|error|global-error)\.[cm]?[jt]sx?$/,
  /(^|\/)(src\/)?middleware\.[cm]?[jt]s$/,
  /(^|\/)pages\/api\//,
  /(^|\/)pages\/_document\.[jt]sx?$/,
];
const NEXT_BOTH = /(^|\/)pages\/(?!api\/)(?:[^/]+\/)*[^/]+\.[jt]sx?$/;

function importsModule(ir: IrLike, mod: string): boolean {
  return (ir.nodes ?? []).some((n) => (n.type === "import_from" || n.type === "import") && n.module === mod && !n.typeOnly);
}

/** `entryPoints`: a discovered entry point that is not a test runs on the
 *  server; `packages`: each package.json folder, `browser` when it depends on
 *  a browser framework or bundler (runs_in_project.ts). A file whose nearest
 *  package is not a browser one runs under Node. */
export interface RunsInOpts {
  entryPoints?: ReadonlyArray<{ file?: string; kind?: string; framework?: string | null }>;
  packages?: ReadonlyArray<{ dir: string; browser: boolean }>;
}

export function computeRunsIn(files: Record<string, IrLike>, edges?: ImportEdge[], opts: RunsInOpts = {}): RunsInReport {
  const all = edges ?? importGraph(files as never);
  const entryOf = new Map<string, string>();
  for (const e of opts.entryPoints ?? []) if (e.file && e.kind !== "test" && !entryOf.has(e.file)) entryOf.set(e.file, [e.kind, e.framework].filter(Boolean).join(" "));
  const pkgs = [...(opts.packages ?? [])].sort((a, b) => b.dir.length - a.dir.length);
  const nearestPackage = (f: string) => pkgs.find((p) => !p.dir || f.startsWith(`${p.dir}/`));
  // a type-only import runs nothing
  const typeOnly = new Set<string>();
  for (const [f, ir] of Object.entries(files)) for (const n of ir.nodes ?? []) if (n.typeOnly) typeOnly.add(`${f}|${n.line ?? 0}|${n.module ?? ""}`);
  const out = new Map<string, string[]>();
  for (const e of all) {
    if (!e.to || e.to === e.from || typeOnly.has(`${e.from}|${e.line}|${e.spec}`)) continue;
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e.to);
  }
  const usesNext = Object.values(files).some((ir) => (ir.nodes ?? []).some((n) => (n.type === "import_from" || n.type === "import") && /^next(\/|$)/.test(n.module ?? "")));
  const seeds: Record<string, string> = {};
  const browserSeeds: string[] = [], serverSeeds: string[] = [];
  const serverOnly = new Set<string>(), useServer = new Set<string>(), useClient = new Set<string>();
  const langOf = (f: string, ir: IrLike) => ir.language ?? languageForPath(f)?.id ?? null;
  for (const [f, ir] of Object.entries(files)) {
    const lang = langOf(f, ir);
    if (lang && lang !== "jsts") { serverSeeds.push(f); seeds[f] = `a ${lang} file runs on a host`; continue; }
    if (ir.embedded?.host === "html") { browserSeeds.push(f); seeds[f] = "an inline script of a page"; continue; }
    if (importsModule(ir, "server-only")) serverOnly.add(f);
    if (ir.directive === "use server") useServer.add(f);
    if (ir.directive === "use client") { useClient.add(f); browserSeeds.push(f); seeds[f] = "says \"use client\""; continue; }
    if (importsModule(ir, "client-only")) { useClient.add(f); browserSeeds.push(f); seeds[f] = "imports client-only"; continue; }
    if (serverOnly.has(f)) { serverSeeds.push(f); seeds[f] = "imports server-only"; continue; }
    if (useServer.has(f)) { serverSeeds.push(f); seeds[f] = "says \"use server\""; continue; }
    if (ir.shebang || (ir.programSignals ?? []).some((s) => s === "listen" || s === "argv")) { serverSeeds.push(f); seeds[f] = "a program node runs"; continue; }
    if (usesNext && NEXT_SERVER.some((re) => re.test(f))) { serverSeeds.push(f); seeds[f] = "a Next.js server file by convention"; continue; }
    if (usesNext && NEXT_BOTH.test(f)) { browserSeeds.push(f); serverSeeds.push(f); seeds[f] = "a Next.js pages/ page: rendered on the server, run in the browser"; continue; }
    const ep = entryOf.get(f);
    if (ep) { serverSeeds.push(f); seeds[f] = `holds a discovered entry point (${ep})`; continue; }
    const pkg = nearestPackage(f);
    if (pkg && !pkg.browser) { serverSeeds.push(f); seeds[f] = `its package (${pkg.dir ? `${pkg.dir}/` : ""}package.json) depends on no browser framework, so it runs under Node`; }
  }
  // breadth first, so each chain is the shortest
  const walk = (start: string[], stop: (f: string) => boolean, onBlocked?: (f: string, chain: string[]) => void) => {
    const via = new Map<string, string[]>();
    const queue: string[] = [];
    for (const s of start) if (!via.has(s)) { via.set(s, [s]); queue.push(s); }
    while (queue.length) {
      const f = queue.shift()!;
      for (const to of out.get(f) ?? []) {
        if (via.has(to)) continue;
        if (stop(to)) { onBlocked?.(to, [...via.get(f)!, to]); continue; }
        via.set(to, [...via.get(f)!, to]);
        queue.push(to);
      }
    }
    return via;
  };
  const serverOnlyInBrowser: RunsInReport["serverOnlyInBrowser"] = [];
  const blocked = new Set<string>();
  const inBrowser = walk(browserSeeds, (f) => useServer.has(f) || serverOnly.has(f), (f, chain) => {
    if (serverOnly.has(f) && !blocked.has(f)) { blocked.add(f); serverOnlyInBrowser.push({ file: f, chain }); }
  });
  const onServer = walk(serverSeeds, (f) => useClient.has(f));
  const byFile: Record<string, Placement> = {};
  for (const f of Object.keys(files).sort()) {
    const b = inBrowser.get(f), s = onServer.get(f);
    if (!b && !s) continue;
    byFile[f] = { where: b && s ? "both" : b ? "browser" : "server", ...(b ? { browser: b } : {}), ...(s ? { server: s } : {}) };
  }
  const unplaced = Object.entries(files).filter(([f, ir]) => langOf(f, ir) === "jsts" && !byFile[f]).map(([f]) => f).sort();
  return { byFile, seeds, serverOnlyInBrowser, unplaced, limits: RUNS_IN_LIMITS };
}

/** Where a thread runs: the places of the files it walks. */
export function threadRunsIn(t: { filesReached?: string[] }, byFile: Record<string, Placement>): RunsIn | null {
  let b = false, s = false;
  for (const f of t.filesReached ?? []) {
    const w = byFile[f]?.where;
    if (w === "browser" || w === "both") b = true;
    if (w === "server" || w === "both") s = true;
  }
  return b && s ? "both" : b ? "browser" : s ? "server" : null;
}

/** One line for why a file runs where it does: "says \"use client\"", or
 *  "imported by a.tsx, which says \"use client\"". */
export function placementWhy(r: RunsInReport, file: string, side: "browser" | "server"): string | null {
  const chain = r.byFile[file]?.[side];
  if (!chain) return null;
  const seed = chain[0];
  const said = r.seeds[seed] ?? "is placed there";
  if (chain.length === 1) return said;
  if (chain.length === 2) return `imported by \`${seed}\`, which ${said}`;
  return `reached from \`${seed}\`, which ${said}: ${chain.map((f) => `\`${f}\``).join(" → ")}`;
}
