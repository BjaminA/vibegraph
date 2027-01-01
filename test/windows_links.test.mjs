// The viewer on Windows (2026-11-13, a field report): the map showed no data
// links for any process that reaches a store through a shared module, while
// the CLI showed them all. Cause: the viewer's live map is keyed by absolute
// native paths, `C:\proj\bin\batch.ts`, and the Node linkers split keys on
// "/", so no relative import resolved and every thread stopped at its entry
// file. The CLI keys by project-relative posix paths and was right. Also from
// the same report: one project, two caches, because the drive letter's case
// was part of the cache key.
//
// Everything Windows-shaped here runs on any host through path.win32.
//
//   npm run test:windows-links
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { linkFiles } from "../scripts/frontends/jsts/link_jsts.mjs";
import { cacheKeyText, cacheDirFor } from "../scripts/cache_dir.mjs";
import { linkerView } from "../src/server/link_keys.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";

const ROOT = path.join(import.meta.dirname, "fixtures/declared/zones_ts");
const env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;

/** the parsed (unlinked) state: no cross-file reference edge */
const unlinked = (ir) => ({ ...ir, edges: (ir.edges ?? []).filter((e) => !e.targetFile) });
/** a file's cross-file links, with targets spelled relative and posix */
const links = (files, toRel = (p) => p) => Object.fromEntries(Object.entries(files).map(([k, ir]) => [toRel(k),
  (ir.edges ?? []).filter((e) => e.targetFile).map((e) => `${e.source} -> ${toRel(e.targetFile)}#${e.target}`).sort()]));
const cli = links(env.files);

/** the same map keyed as the viewer keys it on Windows, under `root` */
const windowsKeyed = (root) => Object.fromEntries(Object.entries(env.files).map(([rel, ir]) => [path.win32.join(root, ...rel.split("/")), unlinked(ir)]));

test("the fixture has cross-file links to lose (the CLI's)", () => {
  const n = Object.values(cli).flat().length;
  assert.ok(n >= 3, `the CLI links ${n}`);
  assert.ok(cli["bin/batch.ts"].some((l) => l.includes("src/store.ts")), "bin/batch.ts links into src/store.ts");
});

for (const root of ["C:\\proj", "\\\\wsl.localhost\\Ubuntu\\home\\me\\proj"]) {
  test(`Windows keys under ${root}: the linker alone links nothing; through the view it links what the CLI links`, () => {
    const live = windowsKeyed(root);
    const back = (p) => path.win32.isAbsolute(p) ? path.win32.relative(root, p).split("\\").join("/") : p;
    const raw = links(linkFiles(structuredClone(live)), back);
    assert.equal(Object.values(raw).flat().length, 0, "the bug: backslash keys resolve no import");
    const view = linkerView(live, root, path.win32);
    assert.ok(Object.keys(view.files).every((k) => !k.includes("\\") && !path.isAbsolute(k)), "the linker reads relative posix keys");
    const restored = view.restore(linkFiles(structuredClone(view.files)));
    assert.deepEqual(Object.keys(restored).sort(), Object.keys(live).sort(), "keyed as the live map is");
    for (const ir of Object.values(restored)) for (const e of ir.edges ?? []) if (e.targetFile) assert.ok(e.targetFile.startsWith(root), `targetFile ${e.targetFile} is a live key`);
    assert.deepEqual(links(restored, back), cli);
  });
}

test("a posix host, or a key outside the root, is left exactly as it was", () => {
  const files = { "/proj/a.ts": unlinked(env.files["bin/batch.ts"]) };
  assert.equal(linkerView(files, "/proj", path.posix).files, files);
  const outside = { "C:\\proj\\a.ts": {}, "D:\\sandbox\\b.ts": {} };
  assert.equal(linkerView(outside, "C:\\proj", path.win32).files, outside);
});

test("one cache per Windows project: the drive letter's case, the separators and a trailing one do not split it", () => {
  const canon = "C:\\Users\\me\\proj";
  for (const s of ["c:\\Users\\me\\proj", "C:/Users/me/proj", "C:\\Users\\me\\proj\\", "c:/Users/me/proj/"]) assert.equal(cacheKeyText(s), canon, s);
  assert.equal(cacheKeyText("C:\\"), "C:\\", "a drive root keeps its separator");
  assert.equal(cacheKeyText("\\\\wsl.localhost\\Ubuntu\\p\\"), "\\\\wsl.localhost\\Ubuntu\\p");
  const sha = (t) => createHash("sha1").update(t).digest("hex").slice(0, 16);
  const env0 = { VG_CACHE_DIR: "/cache" };
  assert.equal(path.basename(cacheDirFor(canon, env0)), sha(canon), "the upper-case spelling keeps the key it always had");
  for (const p of ["/home/me/proj", "/home/me/proj/", "/Home/Me"]) assert.equal(cacheKeyText(p), p, "a posix root is used as given");
});

// The count covers operations found and credited to no process. One that is
// not found at all without the links (feed_ts's watch, through a helper) cannot
// be counted: there the linker fix above is the cure, and the count says nothing.
test("a map built from one-file threads says how many data operations it credited to no process", () => {
  const root = path.join(import.meta.dirname, "fixtures/data/databases_demo");
  const db = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  const model = (files, threads) => {
    const e = { ...db, files, threads };
    return archModelForEnvelope(e, buildStackIndex(e, root), buildCrossingIndex(e), root, undefined, { applyStore: false });
  };
  const whole = model(db.files, db.threads);
  // what the Windows viewer held: no cross-file edge, and each thread walked its entry file only
  const thin = model(Object.fromEntries(Object.entries(db.files).map(([k, ir]) => [k, unlinked(ir)])), db.threads.map((t) => {
    const nodes = t.nodes.filter((n) => !n.file || n.file === t.seed.file);
    const ids = new Set(nodes.map((n) => n.id));
    return { ...t, nodes, edges: t.edges.filter((e) => ids.has(e.source) && ids.has(e.target)), filesReached: [t.seed.file] };
  }));
  const zoneEdges = (m) => m.edges.filter((e) => String(e.to).startsWith("zone:")).length;
  assert.ok(zoneEdges(thin) < zoneEdges(whole), `zone edges ${zoneEdges(whole)} -> ${zoneEdges(thin)}`);
  assert.ok((thin.unplaced.dataOperations ?? 0) > (whole.unplaced.dataOperations ?? 0),
    `credited to no process: ${whole.unplaced.dataOperations ?? 0} -> ${thin.unplaced.dataOperations ?? 0}`);
});
