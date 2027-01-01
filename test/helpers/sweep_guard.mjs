// WHICH TEST FILES COULD SWEEP THE PERSON'S REAL TEMPORARY FOLDER. Reaching
// scripts/temp_files.mjs means a build or a project copy may clear what killed
// runs left there. Such a test has to work in a folder of its own: it imports
// private_tmp.mjs (itself or through a helper), or it sets TMPDIR itself.
//
// A test reaches the sweep in two ways, and both are read from the files:
//   - imports, static or `import("./literal")`, followed by esbuild, which the
//     repository already builds with;
//   - a program it names as a path in quotes, whole (`"scripts/cli/main.mjs"`)
//     or in parts (`"scripts", "cli", "main.mjs"`), when the code also starts a
//     process or imports a path it computes. The built server and the built
//     package stand for the sources they are made from.
//
// What it cannot see: a path put together from variables; a program started
// through npm, a shell script or Python; a program started with an environment
// that leaves TMPDIR out, which then uses the real folder; a temporary folder
// that is set but is not private, or set too late. The browser suites are not
// read: they get their folder from playwright.config.ts. Nor are the Python
// tests. It says what CAN reach the sweep, not that a test does sweep today.
import * as esbuild from "esbuild";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const SWEEP = "scripts/temp_files.mjs";
const PRIVATE = "test/helpers/private_tmp.mjs";
/** What is built, and what it is built from (esbuild.mjs, scripts/cli/build.mjs). */
const BUILT = { "dist/server.js": "server.ts", "packages/knowledge/dist/cli.mjs": "scripts/cli/main.mjs" };
const STARTS = /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\s*\(|\bimport\(\s*[^\s"'`)]/;
const SETS_OWN = /\bTMPDIR["']?\s*[:=](?!=)|\[[^\]]*["']TMPDIR["'][^\]]*\]/;

/** The file's code with no comments and its names kept. */
const codeOf = (path) => esbuild.transformSync(readFileSync(path, "utf-8"),
  { loader: path.endsWith("ts") ? "ts" : "js", format: "esm", legalComments: "none", charset: "utf8", logLevel: "silent" }).code;

/** Repository programs a piece of code names in quotes, as source files. */
function named(code, root, from) {
  // as written, for a path with arguments after it, and with a list's parts joined
  const text = `${code}\n${code.replace(/["'`],\s*["'`]/g, "/")}`;
  const out = new Set();
  for (const m of text.matchAll(/["'`/]((?:\.{1,2}\/)*(?:scripts|src|dist|packages|test)\/[\w./-]*\.(?:mjs|cjs|js|ts))(?=["'`])/g)) {
    for (const abs of [resolve(root, m[1].replace(/^(?:\.{1,2}\/)+/, "")), resolve(dirname(join(root, from)), m[1])]) {
      const rel = relative(root, abs), source = BUILT[rel] ?? rel;
      if (!rel.startsWith("..") && existsSync(join(root, source)) && statSync(join(root, source)).isFile()) out.add(source);
    }
  }
  return [...out];
}

/** Each entry's imports, and theirs: file -> [{ path, dynamic }], from `root`. */
async function graphOf(root, entries) {
  const { metafile } = await esbuild.build({
    absWorkingDir: root, entryPoints: entries, outdir: join(root, "unwritten"), bundle: true, write: false, metafile: true,
    format: "esm", platform: "node", packages: "external", external: ["*.wasm", "*.node"], logLevel: "silent",
  });
  return new Map(Object.entries(metafile.inputs).map(([file, { imports }]) =>
    [file, imports.filter((i) => !i.external).map((i) => ({ path: i.path, dynamic: i.kind === "dynamic-import" }))]));
}

/** Every file reached from `start`, with how: file -> the file that led to it. */
function reach(graph, start, { dynamic = true } = {}) {
  const via = new Map([[start, null]]);
  for (const file of via.keys()) {
    for (const i of graph.get(file) ?? []) if ((dynamic || !i.dynamic) && !via.has(i.path)) via.set(i.path, file);
  }
  return via;
}
function chain(via, to) {
  const out = [];
  for (let f = to; f; f = via.get(f)) out.unshift(f);
  return out.join(" -> ");
}

/**
 * @param {string} root the repository
 * @param {string[]} tests test files, relative to it
 * @returns {Promise<{ file: string, how: string }[]>} those that can reach the
 *   sweep and have no private folder, with the way there
 */
export async function unguardedTests(root, tests) {
  const graph = await graphOf(root, tests);
  const programs = new Map(); // test file -> the programs it or its helpers name
  for (const file of tests) {
    const own = [...reach(graph, file).keys()].filter((f) => f.startsWith("test/"));
    const code = own.map((f) => codeOf(join(root, f)));
    programs.set(file, code.some((c) => STARTS.test(c)) ? [...new Set(own.flatMap((f, i) => named(code[i], root, f)))] : []);
  }
  const started = [...new Set([...programs.values()].flat())];
  const startedGraph = started.length ? await graphOf(root, started) : new Map();
  const out = [];
  for (const file of tests) {
    if (reach(graph, file, { dynamic: false }).has(PRIVATE) || SETS_OWN.test(codeOf(join(root, file)))) continue;
    const via = reach(graph, file);
    if (via.has(SWEEP)) { out.push({ file, how: chain(via, SWEEP) }); continue; }
    for (const p of programs.get(file)) {
      const from = reach(startedGraph, p);
      if (from.has(SWEEP)) { out.push({ file, how: `${file} names ${chain(from, SWEEP)}` }); break; }
    }
  }
  return out;
}
